// controllers/pharmacie/pharmacieController.js

const pool = require("../../db");

exports.createPharmacie = async (req, res) => {
  try {
    const {
      codepharm,
      nompharm,
      email_activation,
      mode_avance,
    } = req.body;

    if (!codepharm || !nompharm) {
      return res.status(400).json({
        message: "codepharm et nompharm sont obligatoires",
      });
    }

    const codepharmClean = codepharm.toString().trim();
    const nompharmClean = nompharm.toString().trim();

    const emailActivationClean =
      email_activation && email_activation.toString().trim() !== ""
        ? email_activation.toString().trim()
        : null;

    const modeAvanceClean =
      mode_avance === true ||
      mode_avance === "true" ||
      mode_avance === 1 ||
      mode_avance === "1";

    const pharmacieExiste = await pool.query(
      `
      SELECT codepharm
      FROM pharmacie
      WHERE TRIM(codepharm) = TRIM($1)
      LIMIT 1
      `,
      [codepharmClean]
    );

    if (pharmacieExiste.rows.length > 0) {
      return res.status(409).json({
        message: "Cette pharmacie existe déjà",
      });
    }

    const result = await pool.query(
      `
      INSERT INTO pharmacie
      (
        codepharm,
        nompharm,
        email_activation,
        mode_avance
      )
      VALUES ($1, $2, $3, $4)
      RETURNING *
      `,
      [
        codepharmClean,
        nompharmClean,
        emailActivationClean,
        modeAvanceClean,
      ]
    );

    return res.status(201).json({
      message: "Pharmacie ajoutée avec succès",
      pharmacie: result.rows[0],
    });
  } catch (err) {
    console.error("ERREUR AJOUT PHARMACIE :", err);

    return res.status(500).json({
      message: "Erreur serveur lors de l'ajout de la pharmacie",
      error: err.message,
    });
  }
};