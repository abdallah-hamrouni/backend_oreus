const pool = require("../../db");

/**
 * Historique pharmacien
 */
exports.getHistorique = async (req, res) => {
  try {
    const codepharm = req.user?.codepharm;

    if (!codepharm) {
      return res.status(401).json({
        error: "Code pharmacie introuvable dans le token",
      });
    }

    const result = await pool.query(
      buildHistoriqueGroupedQuery("codepharm"),
      [codepharm]
    );

    return res.status(200).json(result.rows);
  } catch (err) {
    console.error("Erreur historique :", err);
    return res.status(500).json({ error: err.message });
  }
};

/**
 * Détails PDF pharmacien
 */
exports.getHistoriquePdfDetails = async (req, res) => {
  try {
    const codepharm = req.user?.codepharm;
    const { id } = req.params;

    if (!codepharm) {
      return res.status(401).json({
        error: "Code pharmacie introuvable dans le token",
      });
    }

    const result = await pool.query(
      buildHistoriquePdfDetailsQuery("codepharm"),
      [id, codepharm]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "Livraison introuvable",
      });
    }

    return res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error("Erreur détail PDF historique :", err);
    return res.status(500).json({
      error: err.message,
    });
  }
};

/**
 * Historique résidence
 */
exports.getHistoriqueResidence = async (req, res) => {
  try {
    const codeResid = req.user?.code_resid || req.user?.codeResid;

    if (!codeResid) {
      return res.status(401).json({
        error: "Code résidence introuvable dans le token",
      });
    }

    const result = await pool.query(
      buildHistoriqueGroupedQuery("code_resid"),
      [codeResid]
    );

    return res.status(200).json(result.rows);
  } catch (err) {
    console.error("Erreur historique résidence :", err);
    return res.status(500).json({ error: err.message });
  }
};

/**
 * Détails PDF résidence
 */
exports.getHistoriquePdfDetailsResidence = async (req, res) => {
  try {
    const codeResid = req.user?.code_resid || req.user?.codeResid;
    const { id } = req.params;

    if (!codeResid) {
      return res.status(401).json({
        error: "Code résidence introuvable dans le token",
      });
    }

    const result = await pool.query(
      buildHistoriquePdfDetailsQuery("code_resid"),
      [id, codeResid]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "Livraison introuvable pour cette résidence",
      });
    }

    return res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error("Erreur détail PDF historique résidence :", err);
    return res.status(500).json({
      error: err.message,
    });
  }
};

function buildHistoriqueGroupedQuery(filterType) {
  const whereClause =
    filterType === "code_resid"
      ? "TRIM(h.code_resid) = TRIM($1)"
      : "TRIM(h.codepharm) = TRIM($1)";

  return `
    WITH historique_base AS (
      SELECT
        h.id,
        h.organisation_id,
        h.signature_id,
        h.code_resid,
        h.nom_residence,
        h.codepharm,
        h.numcaisse,
        h.statut,
        h.nom_signataire,
        h.commentaire_global,
        h.commentaires,

        COALESCE(h.taches_effectuees, '[]'::jsonb) AS taches_effectuees,
        COALESCE(h.patients, '[]'::jsonb) AS patients,

        h.total_caisses,
        h.caisses_scannes,
        h.nombre_patients,
        COALESCE(h.nombre_piluliers, 0) AS nombre_piluliers,
        h.date_debut_livraison,
        h.date_fin_livraison,
        h.date_action,

        COALESCE(h.signature_id, s.id) AS signature_livraison_id,

        COALESCE(
          'SIGN-' || COALESCE(h.signature_id, s.id)::text,
          'HIST-' || h.id::text
        ) AS group_key

      FROM historique_livraison h

      LEFT JOIN LATERAL (
        SELECT
          sl.id,
          sl.numcaisse
        FROM signature_livraison sl
        WHERE TRIM(sl.codepharm) = TRIM(h.codepharm)
          AND TRIM(sl.code_resid) = TRIM(h.code_resid)
          AND EXISTS (
            SELECT 1
            FROM regexp_split_to_table(sl.numcaisse, ',') AS caisse_signee
            WHERE regexp_replace(UPPER(TRIM(caisse_signee)), '[[:space:]]+', '', 'g')
                =
                regexp_replace(UPPER(TRIM(h.numcaisse::text)), '[[:space:]]+', '', 'g')
          )
        ORDER BY sl.id DESC
        LIMIT 1
      ) s ON true

      WHERE ${whereClause}
    ),

    historique_groupe AS (
      SELECT
        hb.group_key AS group_id,

        MIN(hb.id) AS id,
        MIN(hb.code_resid) AS code_resid,
        MIN(hb.nom_residence) AS nom_residence,
        MIN(hb.codepharm) AS codepharm,

        STRING_AGG(
          DISTINCT TRIM(hb.numcaisse),
          ', '
          ORDER BY TRIM(hb.numcaisse)
        ) AS numcaisse,

        MIN(hb.statut) AS statut,
        MIN(hb.nom_signataire) AS nom_signataire,
        MIN(hb.commentaire_global) AS commentaire_global,
        MIN(hb.commentaires::text) AS commentaires,

        COALESCE(
          (
            SELECT x.taches_effectuees
            FROM historique_base x
            WHERE x.group_key = hb.group_key
              AND x.taches_effectuees <> '[]'::jsonb
            ORDER BY x.id DESC
            LIMIT 1
          ),
          '[]'::jsonb
        ) AS taches_effectuees,

        MAX(hb.total_caisses) AS total_caisses,
        COUNT(DISTINCT TRIM(hb.numcaisse)) AS caisses_scannes,

        SUM(COALESCE(hb.nombre_patients, 0)) AS nombre_patients,
        SUM(COALESCE(hb.nombre_piluliers, 0)) AS nombre_piluliers,

        COUNT(DISTINCT TRIM(hb.numcaisse)) AS caisses_livrees_globales,

        GREATEST(
          MAX(hb.total_caisses) - COUNT(DISTINCT TRIM(hb.numcaisse)),
          0
        ) AS caisses_restantes_globales,

        MIN(hb.date_debut_livraison::date) AS date_debut_livraison,
        MAX(hb.date_fin_livraison::date) AS date_fin_livraison,

        MAX(hb.date_action) AS date_action,

        JSON_AGG(
          JSON_BUILD_OBJECT(
            'numcaisse', TRIM(hb.numcaisse),
            'date_debut_livraison', TO_CHAR(hb.date_debut_livraison::date, 'YYYY-MM-DD'),
            'date_fin_livraison', TO_CHAR(hb.date_fin_livraison::date, 'YYYY-MM-DD'),
            'nombre_patients', COALESCE(hb.nombre_patients, 0),
            'nombre_piluliers', COALESCE(hb.nombre_piluliers, 0),
            'patients', COALESCE(hb.patients, '[]'::jsonb)
          )
          ORDER BY TRIM(hb.numcaisse)
        ) AS caisses

      FROM historique_base hb

      GROUP BY
        hb.group_key
    )

    SELECT
      hg.group_id,
      hg.id,
      hg.code_resid,
      hg.nom_residence,
      hg.codepharm,
      hg.numcaisse,
      hg.statut,
      hg.nom_signataire,
      hg.commentaire_global,

      CASE
        WHEN hg.commentaires IS NULL OR hg.commentaires = '' THEN NULL
        ELSE hg.commentaires::json
      END AS commentaires,

      hg.total_caisses,
      hg.caisses_scannes,
      hg.nombre_patients,
      hg.nombre_piluliers,

      TO_CHAR(hg.date_debut_livraison::date, 'YYYY-MM-DD') AS date_debut_livraison,
      TO_CHAR(hg.date_fin_livraison::date, 'YYYY-MM-DD') AS date_fin_livraison,
      TO_CHAR(hg.date_action::date, 'YYYY-MM-DD') AS date_action,

      COALESCE(
        (
          SELECT json_agg(patient_item)
          FROM (
            SELECT
              json_build_object(
                'codepatient', patient_data->>'codepatient',
                'nompatient', patient_data->>'nompatient',
                'nbpilulier', patient_data->>'nbpilulier',
                'numcaisse', caisse_data->>'numcaisse'
              ) AS patient_item
            FROM json_array_elements(hg.caisses) AS caisse_data
            CROSS JOIN LATERAL json_array_elements(
              COALESCE(caisse_data->'patients', '[]'::json)
            ) AS patient_data
          ) all_patients
        ),
        '[]'::json
      ) AS patients,

      COALESCE(hg.taches_effectuees, '[]'::jsonb) AS taches_effectuees,

      hg.caisses,
      hg.caisses_livrees_globales,
      hg.caisses_restantes_globales

    FROM historique_groupe hg
    ORDER BY hg.date_action DESC
  `;
}

function buildHistoriquePdfDetailsQuery(filterType) {
  const whereSelected =
    filterType === "code_resid"
      ? "TRIM(h.code_resid) = TRIM($2)"
      : "TRIM(h.codepharm) = TRIM($2)";

  const whereBase =
    filterType === "code_resid"
      ? "TRIM(h.code_resid) = TRIM($2)"
      : "TRIM(h.codepharm) = TRIM($2)";

  return `
    WITH selected_row AS (
      SELECT
        h.id,

        COALESCE(h.signature_id, s.id) AS signature_livraison_id,

        CASE
          WHEN COALESCE(h.signature_id, s.id) IS NOT NULL
            THEN 'SIGN-' || COALESCE(h.signature_id, s.id)::text
          ELSE 'HIST-' || h.id::text
        END AS group_key

      FROM historique_livraison h

      LEFT JOIN LATERAL (
        SELECT
          sl.id,
          sl.numcaisse
        FROM signature_livraison sl
        WHERE TRIM(sl.codepharm) = TRIM(h.codepharm)
          AND TRIM(sl.code_resid) = TRIM(h.code_resid)
          AND EXISTS (
            SELECT 1
            FROM regexp_split_to_table(sl.numcaisse, ',') AS caisse_signee
            WHERE regexp_replace(UPPER(TRIM(caisse_signee)), '[[:space:]]+', '', 'g')
                =
                regexp_replace(UPPER(TRIM(h.numcaisse::text)), '[[:space:]]+', '', 'g')
          )
        ORDER BY sl.id DESC
        LIMIT 1
      ) s ON true

      WHERE h.id = $1
        AND ${whereSelected}
    ),

    historique_base AS (
      SELECT
        h.id,
        h.organisation_id,
        h.signature_id,
        h.code_resid,
        h.nom_residence,
        h.codepharm,
        h.numcaisse,
        h.statut,
        h.nom_signataire,
        h.commentaire_global,
        h.commentaires,

        COALESCE(h.taches_effectuees, '[]'::jsonb) AS taches_effectuees,
        COALESCE(h.patients, '[]'::jsonb) AS patients,

        h.total_caisses,
        h.caisses_scannes,
        h.nombre_patients,
        COALESCE(h.nombre_piluliers, 0) AS nombre_piluliers,
        h.date_debut_livraison,
        h.date_fin_livraison,
        h.date_action,

        o.adr1resid,
        o.adr2resid,
        o.cpresid,
        o.villeresid,

        COALESCE(h.signature_id, s.id) AS signature_livraison_id,

        CASE
          WHEN COALESCE(h.signature_id, s.id) IS NOT NULL
            THEN 'SIGN-' || COALESCE(h.signature_id, s.id)::text
          ELSE 'HIST-' || h.id::text
        END AS group_key

      FROM historique_livraison h

      LEFT JOIN LATERAL (
        SELECT
          sl.id,
          sl.numcaisse
        FROM signature_livraison sl
        WHERE TRIM(sl.codepharm) = TRIM(h.codepharm)
          AND TRIM(sl.code_resid) = TRIM(h.code_resid)
          AND EXISTS (
            SELECT 1
            FROM regexp_split_to_table(sl.numcaisse, ',') AS caisse_signee
            WHERE regexp_replace(UPPER(TRIM(caisse_signee)), '[[:space:]]+', '', 'g')
                =
                regexp_replace(UPPER(TRIM(h.numcaisse::text)), '[[:space:]]+', '', 'g')
          )
        ORDER BY sl.id DESC
        LIMIT 1
      ) s ON true

      LEFT JOIN organisation o
        ON TRIM(o.code_resid) = TRIM(h.code_resid)
       AND TRIM(o.codepharm) = TRIM(h.codepharm)

      WHERE ${whereBase}
        AND (
          CASE
            WHEN COALESCE(h.signature_id, s.id) IS NOT NULL
              THEN 'SIGN-' || COALESCE(h.signature_id, s.id)::text
            ELSE 'HIST-' || h.id::text
          END
        ) = (SELECT group_key FROM selected_row LIMIT 1)
    ),

    historique_groupe AS (
      SELECT
        hb.group_key AS group_id,

        MIN(hb.id) AS id,
        MAX(hb.signature_livraison_id) AS signature_livraison_id,

        MIN(hb.code_resid) AS code_resid,
        MIN(hb.nom_residence) AS nom_residence,
        MIN(hb.codepharm) AS codepharm,

        MIN(hb.adr1resid) AS adr1resid,
        MIN(hb.adr2resid) AS adr2resid,
        MIN(hb.cpresid) AS cpresid,
        MIN(hb.villeresid) AS villeresid,

        STRING_AGG(
          DISTINCT TRIM(hb.numcaisse),
          ', '
          ORDER BY TRIM(hb.numcaisse)
        ) AS numcaisse,

        MIN(hb.statut) AS statut,
        MIN(hb.nom_signataire) AS nom_signataire,
        MIN(hb.commentaire_global) AS commentaire_global,
        MIN(hb.commentaires::text) AS commentaires,

        COALESCE(
          (
            SELECT x.taches_effectuees
            FROM historique_base x
            WHERE x.group_key = hb.group_key
              AND x.taches_effectuees <> '[]'::jsonb
            ORDER BY x.id DESC
            LIMIT 1
          ),
          '[]'::jsonb
        ) AS taches_effectuees,

        MAX(hb.total_caisses) AS total_caisses,
        COUNT(DISTINCT TRIM(hb.numcaisse)) AS caisses_scannes,

        SUM(COALESCE(hb.nombre_patients, 0)) AS nombre_patients,
        SUM(COALESCE(hb.nombre_piluliers, 0)) AS nombre_piluliers,

        COUNT(DISTINCT TRIM(hb.numcaisse)) AS caisses_livrees_globales,

        GREATEST(
          MAX(hb.total_caisses) - COUNT(DISTINCT TRIM(hb.numcaisse)),
          0
        ) AS caisses_restantes_globales,

        MIN(hb.date_debut_livraison::date) AS date_debut_livraison,
        MAX(hb.date_fin_livraison::date) AS date_fin_livraison,
        MAX(hb.date_action) AS date_action,

        JSON_AGG(
          JSON_BUILD_OBJECT(
            'numcaisse', TRIM(hb.numcaisse),
            'date_debut_livraison', TO_CHAR(hb.date_debut_livraison::date, 'YYYY-MM-DD'),
            'date_fin_livraison', TO_CHAR(hb.date_fin_livraison::date, 'YYYY-MM-DD'),
            'nombre_patients', COALESCE(hb.nombre_patients, 0),
            'nombre_piluliers', COALESCE(hb.nombre_piluliers, 0),
            'patients', COALESCE(hb.patients, '[]'::jsonb)
          )
          ORDER BY TRIM(hb.numcaisse)
        ) AS caisses

      FROM historique_base hb
      GROUP BY hb.group_key
    )

    SELECT
      hg.group_id,
      hg.id,
      hg.signature_livraison_id,
      hg.code_resid,
      hg.nom_residence,
      hg.codepharm,

      hg.adr1resid,
      hg.adr2resid,
      hg.cpresid,
      hg.villeresid,

      p.nompharm AS nompharma,
      p.nompharm AS nom_pharmacie,

      hg.numcaisse,
      hg.statut,
      hg.nom_signataire,
      hg.commentaire_global,

      CASE
        WHEN hg.commentaires IS NULL OR hg.commentaires = '' THEN NULL
        ELSE hg.commentaires::json
      END AS commentaires,

      hg.total_caisses,
      hg.caisses_scannes,
      hg.nombre_patients,
      hg.nombre_piluliers,

      TO_CHAR(hg.date_debut_livraison::date, 'YYYY-MM-DD') AS date_debut_livraison,
      TO_CHAR(hg.date_fin_livraison::date, 'YYYY-MM-DD') AS date_fin_livraison,
      TO_CHAR(hg.date_action::date, 'YYYY-MM-DD') AS date_action,

      COALESCE(
        (
          SELECT json_agg(patient_item)
          FROM (
            SELECT
              json_build_object(
                'codepatient', patient_data->>'codepatient',
                'nompatient', patient_data->>'nompatient',
                'nbpilulier', patient_data->>'nbpilulier',
                'numcaisse', caisse_data->>'numcaisse'
              ) AS patient_item
            FROM json_array_elements(hg.caisses) AS caisse_data
            CROSS JOIN LATERAL json_array_elements(
              COALESCE(caisse_data->'patients', '[]'::json)
            ) AS patient_data
          ) all_patients
        ),
        '[]'::json
      ) AS patients,

      COALESCE(hg.taches_effectuees, '[]'::jsonb) AS taches_effectuees,

      hg.caisses,
      hg.caisses_livrees_globales,
      hg.caisses_restantes_globales,

      s.signature_base64

    FROM historique_groupe hg

    LEFT JOIN pharmacie p
      ON TRIM(p.codepharm) = TRIM(hg.codepharm)

    LEFT JOIN signature_livraison s
      ON s.id = hg.signature_livraison_id

    LIMIT 1
  `;
}