const pool = require("../../db");

exports.getSignataires = async (req, res) => {
  try {
    const { codeResid } = req.params;

    const result = await pool.query(
      `
      SELECT id, nom_signataire
      FROM signataires
      WHERE TRIM(code_resid) = TRIM($1)
      ORDER BY nom_signataire
      `,
      [codeResid]
    );

    res.json(result.rows);
  } catch (err) {
    console.error("Erreur récupération signataires :", err);
    res.status(500).json({ error: err.message });
  }
};

exports.deleteSignataire = async (req, res) => {
  try {
    const { id } = req.params;

    await pool.query(
      `
      DELETE FROM signataires
      WHERE id = $1
      `,
      [id]
    );

    res.json({
      message: "Signataire supprimé avec succès",
    });
  } catch (err) {
    console.error("Erreur suppression signataire :", err);
    res.status(500).json({ error: err.message });
  }
};