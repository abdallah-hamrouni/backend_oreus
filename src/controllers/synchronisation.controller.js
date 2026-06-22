const pool = require("../../db");

exports.synchroniserMobile = async (req, res) => {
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
        (
          SELECT COUNT(*)
          FROM organisation o
          WHERE TRIM(o.codepharm) = TRIM($1)
        ) AS total_organisations,

        (
          SELECT COUNT(*)
          FROM secteur s
          JOIN organisation o ON o.id = s.organisation_id
          WHERE TRIM(o.codepharm) = TRIM($1)
        ) AS total_secteurs,

        (
          SELECT COUNT(
            DISTINCT TRIM(cp.coderesid) || '-' ||
                     TRIM(cp.codesecteur) || '-' ||
                     TRIM(cp.numcaisse) || '-' ||
                     cp.datedeb::date || '-' ||
                     cp.datefin::date
          )
          FROM caisse_piluliers cp
          WHERE TRIM(cp.codepharm) = TRIM($1)
          AND cp.datefin::date >= CURRENT_DATE
        ) AS total_caisses_actives,

        (
          SELECT COUNT(*)
          FROM historique_livraison h
          WHERE TRIM(h.codepharm) = TRIM($1)
        ) AS total_livraisons_signees
      `,
      [codepharm]
    );

    return res.status(200).json({
      message: "Synchronisation réussie",
      codepharm,
      date_sync: new Date(),
      stats: {
        organisations: Number(result.rows[0].total_organisations || 0),
        secteurs: Number(result.rows[0].total_secteurs || 0),
        caisses_actives: Number(result.rows[0].total_caisses_actives || 0),
        livraisons_signees: Number(result.rows[0].total_livraisons_signees || 0),
      },
    });
  } catch (err) {
    console.error("Erreur synchronisation :", err);
    return res.status(500).json({
      error: err.message,
    });
  }
};