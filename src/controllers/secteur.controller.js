const pool = require("../../db");

exports.getStatsSecteurs = async (req, res) => {
  try {
    const { codeResid } = req.params;
    const codepharm = req.user?.codepharm;

    if (!codepharm) {
      return res.status(401).json({
        error: "Code pharmacie introuvable dans le token",
      });
    }

    const result = await pool.query(
      `
      WITH tous_les_secteurs AS (
        SELECT DISTINCT
          TRIM(o.code_resid) AS coderesid,
          TRIM(s.code_secteur) AS codesecteur,
          s.nom AS nomsecteur
        FROM secteur s
        JOIN organisation o
          ON o.id = s.organisation_id
        WHERE TRIM(o.code_resid) = TRIM($1)
        AND TRIM(o.codepharm) = TRIM($2)
      ),

      caisses_actives AS (
        SELECT DISTINCT
          TRIM(codepharm) AS codepharm,
          TRIM(coderesid) AS coderesid,
          TRIM(codesecteur) AS codesecteur,
          TRIM(numcaisse) AS numcaisse,
          datedeb::date AS datedeb,
          datefin::date AS datefin
        FROM caisse_piluliers
        WHERE TRIM(codepharm) = TRIM($2)
        AND TRIM(coderesid) = TRIM($1)
        AND datefin::date >= CURRENT_DATE
      ),

      caisses_livrees AS (
        SELECT DISTINCT
          TRIM(h.codepharm) AS codepharm,
          TRIM(caisse) AS numcaisse,
          TRIM(h.code_resid) AS code_resid,
          h.date_debut_livraison::date AS datedeb,
          h.date_fin_livraison::date AS datefin
        FROM historique_livraison h,
        regexp_split_to_table(h.numcaisse, ',') AS caisse
        WHERE h.statut = 'SIGNE'
        AND TRIM(h.codepharm) = TRIM($2)
        AND TRIM(h.code_resid) = TRIM($1)
        AND h.code_resid IS NOT NULL
        AND h.date_debut_livraison IS NOT NULL
        AND h.date_fin_livraison IS NOT NULL
      )

      SELECT
        ts.codesecteur,
        ts.nomsecteur,

        COUNT(
          DISTINCT ca.numcaisse || '-' || ca.datedeb || '-' || ca.datefin
        ) AS total_caisses,

        COUNT(
          DISTINCT cl.numcaisse || '-' || cl.datedeb || '-' || cl.datefin
        ) AS caisses_livrees,

        COUNT(
          DISTINCT ca.numcaisse || '-' || ca.datedeb || '-' || ca.datefin
        )
        -
        COUNT(
          DISTINCT cl.numcaisse || '-' || cl.datedeb || '-' || cl.datefin
        ) AS caisses_en_cours

      FROM tous_les_secteurs ts

      LEFT JOIN caisses_actives ca
        ON TRIM(ca.codepharm) = TRIM($2)
        AND TRIM(ca.coderesid) = TRIM(ts.coderesid)
        AND TRIM(ca.codesecteur) = TRIM(ts.codesecteur)

      LEFT JOIN caisses_livrees cl
        ON TRIM(cl.codepharm) = TRIM(ca.codepharm)
        AND TRIM(cl.code_resid) = TRIM(ca.coderesid)
        AND TRIM(cl.numcaisse) = TRIM(ca.numcaisse)
        AND cl.datedeb = ca.datedeb
        AND cl.datefin = ca.datefin

      GROUP BY ts.codesecteur, ts.nomsecteur
      ORDER BY ts.nomsecteur
      `,
      [codeResid, codepharm]
    );

    res.status(200).json(result.rows);
  } catch (err) {
    console.error("Erreur stats secteurs :", err);
    res.status(500).json({ error: err.message });
  }
};
exports.getStatsGlobalesResidence = async (req, res) => {
  try {
    const { codeResid } = req.params;
    const codepharm = req.user?.codepharm;

    if (!codepharm) {
      return res.status(401).json({
        error: "Code pharmacie introuvable dans le token",
      });
    }

    const result = await pool.query(
      `
      WITH caisses_actives AS (
        SELECT DISTINCT
          TRIM(codepharm) AS codepharm,
          TRIM(coderesid) AS coderesid,
          TRIM(numcaisse) AS numcaisse,
          datedeb::date AS datedeb,
          datefin::date AS datefin
        FROM caisse_piluliers
        WHERE TRIM(codepharm) = TRIM($2)
        AND TRIM(coderesid) = TRIM($1)
        AND datefin::date >= CURRENT_DATE
      ),

      caisses_livrees AS (
        SELECT DISTINCT
          TRIM(h.codepharm) AS codepharm,
          TRIM(caisse) AS numcaisse,
          TRIM(h.code_resid) AS coderesid,
          h.date_debut_livraison::date AS datedeb,
          h.date_fin_livraison::date AS datefin
        FROM historique_livraison h,
        regexp_split_to_table(h.numcaisse, ',') AS caisse
        WHERE h.statut = 'SIGNE'
        AND TRIM(h.codepharm) = TRIM($2)
        AND TRIM(h.code_resid) = TRIM($1)
        AND h.code_resid IS NOT NULL
        AND h.date_debut_livraison IS NOT NULL
        AND h.date_fin_livraison IS NOT NULL
      )

      SELECT
        COUNT(
          DISTINCT ca.numcaisse || '-' || ca.datedeb || '-' || ca.datefin
        ) AS total_caisses,

        COUNT(
          DISTINCT cl.numcaisse || '-' || cl.datedeb || '-' || cl.datefin
        ) AS caisses_livrees,

        COUNT(
          DISTINCT ca.numcaisse || '-' || ca.datedeb || '-' || ca.datefin
        )
        -
        COUNT(
          DISTINCT cl.numcaisse || '-' || cl.datedeb || '-' || cl.datefin
        ) AS caisses_en_cours

      FROM caisses_actives ca

      LEFT JOIN caisses_livrees cl
        ON TRIM(cl.codepharm) = TRIM(ca.codepharm)
        AND TRIM(cl.coderesid) = TRIM(ca.coderesid)
        AND TRIM(cl.numcaisse) = TRIM(ca.numcaisse)
        AND cl.datedeb = ca.datedeb
        AND cl.datefin = ca.datefin
      `,
      [codeResid, codepharm]
    );

    return res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error("Erreur stats globales résidence :", err);
    res.status(500).json({ error: err.message });
  }
};