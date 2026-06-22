const pool = require("../../db");

exports.checkActivationEmail = async (req, res) => {
  try {
    const { email, typeCompte } = req.body;

    if (!email || !typeCompte) {
      return res.status(400).json({
        message: "Email et type de compte obligatoires",
      });
    }

    if (!["PHARMACIEN", "RESIDENCE"].includes(typeCompte)) {
      return res.status(400).json({
        message: "Type de compte invalide",
      });
    }

    const activationResult = await pool.query(
      `
      SELECT *
      FROM mails_activation
      WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))
      AND type_compte = $2
      AND is_active = TRUE
      LIMIT 1
      `,
      [email, typeCompte]
    );

    if (activationResult.rows.length === 0) {
      return res.status(404).json({
        message: "Email d'activation invalide",
      });
    }

    const activation = activationResult.rows[0];

    if (activation.is_used === true) {
      return res.status(409).json({
        message: "Cet email d'activation a déjà été utilisé",
      });
    }

    if (typeCompte === "PHARMACIEN") {
      const pharmacieResult = await pool.query(
        `
        SELECT codepharm, nompharm
        FROM pharmacie
        WHERE TRIM(codepharm) = TRIM($1)
        LIMIT 1
        `,
        [activation.codepharm]
      );

      if (pharmacieResult.rows.length === 0) {
        return res.status(404).json({
          message: "Pharmacie associée introuvable",
        });
      }

      return res.status(200).json({
        message: "Email d'activation valide",
        activation: {
          id: activation.id,
          email: activation.email,
          type_compte: activation.type_compte,
        },
        pharmacie: pharmacieResult.rows[0],
      });
    }

    if (typeCompte === "RESIDENCE") {
      const residenceResult = await pool.query(
        `
        SELECT DISTINCT
          code_resid,
          nom AS nom_residence
        FROM organisation
        WHERE TRIM(code_resid) = TRIM($1)
        LIMIT 1
        `,
        [activation.code_resid]
      );

      if (residenceResult.rows.length === 0) {
        return res.status(404).json({
          message: "Résidence associée introuvable",
        });
      }

      return res.status(200).json({
        message: "Email d'activation valide",
        activation: {
          id: activation.id,
          email: activation.email,
          type_compte: activation.type_compte,
        },
        residence: residenceResult.rows[0],
      });
    }
  } catch (err) {
    console.error("ERREUR CHECK ACTIVATION EMAIL :", err);

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};