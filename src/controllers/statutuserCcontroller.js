// controllers/user/userController.js

const pool = require("../../db");

exports.updateUserStatut = async (req, res) => {
  try {
    const { email, statut } = req.body;

    if (!email || email.toString().trim() === "") {
      return res.status(400).json({
        message: "L'email est obligatoire",
      });
    }

    if (statut === undefined || statut === null) {
      return res.status(400).json({
        message: "Le statut est obligatoire",
      });
    }

    const statutNumber = Number(statut);

    if (![0, 1].includes(statutNumber)) {
      return res.status(400).json({
        message: "Le statut doit être 0 ou 1",
      });
    }

    const emailClean = email.toString().trim().toLowerCase();

    const result = await pool.query(
      `
      UPDATE users
      SET statut = $2
      WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))
      RETURNING 
        id,
        nom,
        prenom,
        email,
        role,
        codepharm,
        code_resid,
        statut,
        is_active
      `,
      [emailClean, statutNumber]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Aucun utilisateur trouvé avec cet email",
      });
    }

    return res.status(200).json({
      message: "Statut utilisateur modifié avec succès",
      user: result.rows[0],
    });
  } catch (err) {
    console.error("ERREUR UPDATE STATUT USER :", err);

    return res.status(500).json({
      message: "Erreur serveur lors de la modification du statut",
      error: err.message,
    });
  }
};