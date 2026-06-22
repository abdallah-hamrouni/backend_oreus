const pool = require("../../db");

exports.getOrganisations = async (req, res) => {
  try {
    const codepharm = req.user?.codepharm;

    if (!codepharm) {
      return res.status(401).json({
        error: "Code pharmacie introuvable dans le token",
      });
    }

    const result = await pool.query(
      `
      SELECT 
        o.id,
        o.code_resid,
        o.nom,
        p.nompharm AS nom_pharmacie,
        p.codepharm
      FROM organisation o
      JOIN pharmacie p 
        ON TRIM(p.codepharm) = TRIM(o.codepharm)
      WHERE TRIM(o.codepharm) = TRIM($1)
      ORDER BY o.nom
      `,
      [codepharm]
    );

    res.status(200).json(result.rows);
  } catch (err) {
    console.error("Erreur organisations :", err);
    res.status(500).json({ error: err.message });
  }
};