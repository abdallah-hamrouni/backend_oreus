const pool = require("../../db");

exports.getPlanningJour = async (req, res) => {
  try {
    const { date } = req.query;

    if (!date) {
      return res.status(400).json({
        message: "La date de livraison est obligatoire",
      });
    }

    const codepharm = req.user.codepharm;

    if (!codepharm) {
      return res.status(400).json({
        message: "Code pharmacie introuvable dans le token",
      });
    }

    const result = await pool.query(
      `
      WITH residences AS (
        SELECT
          TRIM(cp.codepharm) AS codepharm,
          TRIM(cp.coderesid) AS coderesid,
          MAX(TRIM(cp.nomresid)) AS nomresid,

          COUNT(DISTINCT TRIM(cp.numcaisse))::int AS "totalCaisses",
          COUNT(DISTINCT TRIM(cp.codepatient))::int AS "totalPatients",
          COALESCE(SUM(COALESCE(cp.nbpilulier, 0)), 0)::int AS "totalPiluliers"

        FROM caisse_piluliers cp

        WHERE TRIM(cp.codepharm) = TRIM($1)
          AND cp.date_livraison::date = $2::date

        GROUP BY
          TRIM(cp.codepharm),
          TRIM(cp.coderesid)
      ),

      caisses_details AS (
        SELECT
          TRIM(cp.codepharm) AS codepharm,
          TRIM(cp.coderesid) AS coderesid,
          TRIM(cp.numcaisse) AS numcaisse,

          MAX(TRIM(cp.codesecteur)) AS codesecteur,
          MAX(TRIM(cp.nomsecteur)) AS nomsecteur,

          COUNT(DISTINCT TRIM(cp.codepatient))::int AS patients,
          COALESCE(SUM(COALESCE(cp.nbpilulier, 0)), 0)::int AS piluliers,

          MAX(TRIM(tc.types)) AS "typeCaisse",

          COALESCE(
            MAX(NULLIF(TRIM(tc.abreviation), '')),
            CASE
              WHEN LOWER(MAX(TRIM(tc.types))) = 'grande' THEN 'G'
              WHEN LOWER(MAX(TRIM(tc.types))) = 'frigo' THEN 'F'
              WHEN LOWER(MAX(TRIM(tc.types))) = 'hors pilulier' THEN 'HP'
              WHEN LOWER(MAX(TRIM(tc.types))) = 'stup' THEN 'S'
              WHEN LOWER(MAX(TRIM(tc.types))) = 'petite' THEN 'P'
              ELSE UPPER(LEFT(COALESCE(MAX(TRIM(tc.types)), 'T'), 2))
            END
          ) AS "abreviationCaisse",

          MAX(TRIM(tc.couleurs)) AS "couleurCaisse",

BOOL_OR(
  EXISTS (
    SELECT 1
    FROM historique_livraison h
    WHERE h.statut IN ('SIGNE', 'ENREGISTRE')
      AND TRIM(h.codepharm) = TRIM(cp.codepharm)
      AND TRIM(h.code_resid) = TRIM(cp.coderesid)
      AND regexp_replace(UPPER(TRIM(h.numcaisse::text)), '[[:space:]]+', '', 'g')
          =
          regexp_replace(UPPER(TRIM(cp.numcaisse::text)), '[[:space:]]+', '', 'g')
      AND h.date_debut_livraison::date = cp.datedeb::date
      AND h.date_fin_livraison::date = cp.datefin::date
  )
) AS "dejaEnregistree"

        FROM caisse_piluliers cp

        LEFT JOIN type_caisse tc
          ON TRIM(tc.codepharm) = TRIM(cp.codepharm)
         AND regexp_replace(UPPER(TRIM(tc.code::text)), '[[:space:]]+', '', 'g')
             =
             regexp_replace(UPPER(TRIM(cp.numcaisse::text)), '[[:space:]]+', '', 'g')

        WHERE TRIM(cp.codepharm) = TRIM($1)
          AND cp.date_livraison::date = $2::date

        GROUP BY
          TRIM(cp.codepharm),
          TRIM(cp.coderesid),
          TRIM(cp.numcaisse)
      ),

      caisses_grouped AS (
  SELECT
    codepharm,
    coderesid,

    "dejaEnregistree" AS "groupeSigne",

    CASE
      WHEN "dejaEnregistree" THEN 'DEJA_SIGNE'
      ELSE 'A_SIGNER'
    END AS "groupeLivraison",

    COUNT(*)::int AS "totalCaissesGroupe",
    COALESCE(SUM(patients), 0)::int AS "totalPatientsGroupe",
    COALESCE(SUM(piluliers), 0)::int AS "totalPiluliersGroupe",

    jsonb_agg(
      jsonb_build_object(
        'numcaisse', numcaisse,
        'codesecteur', codesecteur,
        'nomsecteur', nomsecteur,
        'secteur', nomsecteur,

        'patients', patients,
        'piluliers', piluliers,

        'typeCaisse', "typeCaisse",
        'abreviationCaisse', "abreviationCaisse",
        'couleurCaisse', "couleurCaisse",

        'types', "typeCaisse",
        'abreviation', "abreviationCaisse",
        'couleurs', "couleurCaisse",

        'dejaEnregistree', "dejaEnregistree",
        'deja_signee', "dejaEnregistree",
        'scannee', "dejaEnregistree",
        'statutScan', CASE
          WHEN "dejaEnregistree" THEN 'ENREGISTRE'
          ELSE 'A_SCANNER'
        END
      )
      ORDER BY numcaisse
    ) AS caisses

  FROM caisses_details

  GROUP BY
    codepharm,
    coderesid,
    "dejaEnregistree"
),

      historique_residences AS (
        SELECT
          TRIM(cp.codepharm) AS codepharm,
          TRIM(cp.coderesid) AS coderesid,

          COUNT(
            DISTINCT regexp_replace(
              UPPER(TRIM(cp.numcaisse::text)),
              '[[:space:]]+',
              '',
              'g'
            )
          )::int AS "caissesEnregistrees"

        FROM caisse_piluliers cp

        WHERE TRIM(cp.codepharm) = TRIM($1)
          AND cp.date_livraison::date = $2::date

          AND EXISTS (
            SELECT 1
            FROM historique_livraison h
            WHERE h.statut IN ('SIGNE', 'ENREGISTRE')
              AND TRIM(h.codepharm) = TRIM(cp.codepharm)
              AND TRIM(h.code_resid) = TRIM(cp.coderesid)

              AND regexp_replace(
                    UPPER(TRIM(h.numcaisse::text)),
                    '[[:space:]]+',
                    '',
                    'g'
                  )
                  =
                  regexp_replace(
                    UPPER(TRIM(cp.numcaisse::text)),
                    '[[:space:]]+',
                    '',
                    'g'
                  )

              AND h.date_debut_livraison::date = cp.datedeb::date
              AND h.date_fin_livraison::date = cp.datefin::date
          )

        GROUP BY
          TRIM(cp.codepharm),
          TRIM(cp.coderesid)
            ),

      historique_taches AS (
        SELECT
          codepharm,
          coderesid,
          jsonb_agg(DISTINCT tache) AS taches_faites
        FROM (
          SELECT
            TRIM(cp.codepharm) AS codepharm,
            TRIM(cp.coderesid) AS coderesid,
            t.value AS tache
          FROM caisse_piluliers cp

          JOIN historique_livraison h
            ON h.statut IN ('SIGNE', 'ENREGISTRE')
           AND TRIM(h.codepharm) = TRIM(cp.codepharm)
           AND TRIM(h.code_resid) = TRIM(cp.coderesid)
           AND h.date_debut_livraison::date = cp.datedeb::date
           AND h.date_fin_livraison::date = cp.datefin::date

          CROSS JOIN LATERAL jsonb_array_elements(
            COALESCE(h.taches_effectuees, '[]'::jsonb)
          ) AS t(value)

          WHERE TRIM(cp.codepharm) = TRIM($1)
            AND cp.date_livraison::date = $2::date
        ) x
        GROUP BY codepharm, coderesid
      )

      SELECT
  pt.id AS "planningId",

  $2::date AS "dateLivraison",

  r.codepharm,
  r.coderesid,

  COALESCE(pt.nomresid, r.nomresid) AS nomresid,

  COALESCE(o.matrix_resid, '') AS "matrixResid",
  COALESCE(o.matrix_resid, '') AS matrix_resid,

  cg."groupeLivraison",
  cg."groupeSigne",

COALESCE(cg."totalCaissesGroupe", 0) AS "totalCaisses",
COALESCE(cg."totalPatientsGroupe", 0) AS "totalPatients",
COALESCE(cg."totalPiluliersGroupe", 0) AS "totalPiluliers",

CASE
  WHEN cg."groupeSigne" = true
  THEN COALESCE(cg."totalCaissesGroupe", 0)
  ELSE 0
END AS "caissesEnregistrees",

CASE
  WHEN cg."groupeSigne" = true
  THEN true
  ELSE false
END AS "livraisonTerminee",

COALESCE(cg.caisses, '[]'::jsonb) AS caisses,

        COALESCE(
  (
    SELECT jsonb_agg(
      CASE
        WHEN EXISTS (
          SELECT 1
          FROM jsonb_array_elements(COALESCE(ht.taches_faites, '[]'::jsonb)) tf(value)
          WHERE LOWER(TRIM(tf.value->>'titre')) = LOWER(TRIM(t.value->>'titre'))
        )
        THEN jsonb_set(t.value, '{faite}', 'true'::jsonb, true)
        ELSE t.value
      END
    )
    FROM jsonb_array_elements(COALESCE(pt.taches_a_faire, '[]'::jsonb)) t(value)
  ),
  COALESCE(ht.taches_faites, '[]'::jsonb),
  '[]'::jsonb
) AS "tachesAFaire",

        CASE
          WHEN pt.id IS NOT NULL
           AND jsonb_array_length(COALESCE(pt.taches_a_faire, '[]'::jsonb)) > 0
          THEN true
          ELSE false
        END AS "aDesTaches",

       CASE
  WHEN cg."groupeSigne" = true
  THEN 'ENREGISTRE'

  WHEN cg."groupeSigne" = false
   AND COALESCE(hr."caissesEnregistrees", 0) > 0
  THEN 'A_COMPLETER'

  ELSE 'prevue'
END AS statut

      FROM residences r

      LEFT JOIN organisation o
        ON TRIM(o.codepharm) = TRIM(r.codepharm)
       AND TRIM(o.code_resid) = TRIM(r.coderesid)

      LEFT JOIN caisses_grouped cg
        ON TRIM(cg.codepharm) = TRIM(r.codepharm)
       AND TRIM(cg.coderesid) = TRIM(r.coderesid)

      LEFT JOIN planning_tache pt
        ON TRIM(pt.codepharm) = TRIM(r.codepharm)
       AND TRIM(pt.coderesid) = TRIM(r.coderesid)
       AND pt.date_livraison::date = $2::date

      LEFT JOIN historique_residences hr
        ON TRIM(hr.codepharm) = TRIM(r.codepharm)
       AND TRIM(hr.coderesid) = TRIM(r.coderesid)
      LEFT JOIN historique_taches ht
       ON TRIM(ht.codepharm) = TRIM(r.codepharm)
       AND TRIM(ht.coderesid) = TRIM(r.coderesid) 

     ORDER BY 
  COALESCE(pt.nomresid, r.nomresid),
  CASE 
    WHEN cg."groupeSigne" = true THEN 0
    ELSE 1
  END
      `,
      [codepharm, date]
    );

    return res.status(200).json(result.rows);
  } catch (err) {
    console.error("ERREUR GET PLANNING JOUR :", err);

    return res.status(500).json({
      message: "Erreur serveur planning",
      error: err.message,
    });
  }
};