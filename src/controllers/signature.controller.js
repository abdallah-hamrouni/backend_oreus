const pool = require("../../db");

exports.enregistrerSignature = async (req, res) => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const codepharm = req.user?.codepharm;

    if (!codepharm) {
      await client.query("ROLLBACK");
      return res.status(401).json({
        error: "Code pharmacie introuvable dans le token",
      });
    }

    const {
      numcaisse,
      signature,
      nom_residence,
      nombre_patients,
      total_caisses,
      caisses_scannes,
      commentaires,
      commentaire_global,
      code_resid,
      nom_signataire,
      date_debut_livraison,
      date_fin_livraison,

      // Nouveau format : une ligne par caisse
      caisses,
    } = req.body;

    if (
      !signature ||
      !nom_residence ||
      total_caisses == null ||
      caisses_scannes == null ||
      !code_resid ||
      !nom_signataire
    ) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: "Champs manquants",
      });
    }

    const nomSignataireClean = nom_signataire.trim();

    const commentaireGlobalClean = commentaire_global
      ? commentaire_global.trim()
      : "";

    let caissesAInserer = [];

    if (Array.isArray(caisses) && caisses.length > 0) {
      caissesAInserer = caisses
        .map((caisse) => ({
          numcaisse: caisse.numcaisse?.toString().trim(),
          date_debut_livraison: caisse.date_debut_livraison,
          date_fin_livraison: caisse.date_fin_livraison,
        }))
        .filter(
          (caisse) =>
            caisse.numcaisse &&
            caisse.date_debut_livraison &&
            caisse.date_fin_livraison
        );
    } else {
      if (!numcaisse || !date_debut_livraison || !date_fin_livraison) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          error: "Aucune caisse valide",
        });
      }

      caissesAInserer = numcaisse
        .split(",")
        .map((caisse) => caisse.trim())
        .filter((caisse) => caisse.length > 0)
        .map((caisse) => ({
          numcaisse: caisse,
          date_debut_livraison,
          date_fin_livraison,
        }));
    }

    if (caissesAInserer.length === 0) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: "Aucune caisse valide",
      });
    }

    // 1. Vérifier si une caisse est déjà signée pour sa propre période
    for (const caisse of caissesAInserer) {
      const dejaSigne = await client.query(
        `
        SELECT id
        FROM historique_livraison
        WHERE statut = 'SIGNE'
        AND TRIM(codepharm) = TRIM($1)
        AND TRIM(code_resid) = TRIM($2)
        AND TRIM(numcaisse) = TRIM($3)
        AND date_debut_livraison::date = $4::date
        AND date_fin_livraison::date = $5::date
        LIMIT 1
        `,
        [
          codepharm,
          code_resid,
          caisse.numcaisse,
          caisse.date_debut_livraison,
          caisse.date_fin_livraison,
        ]
      );

      if (dejaSigne.rows.length > 0) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `La caisse ${caisse.numcaisse} est déjà signée pour la période ${caisse.date_debut_livraison} → ${caisse.date_fin_livraison}`,
        });
      }
    }

    // 2. Ajouter le signataire si nouveau
   await client.query(
  `
  INSERT INTO signataires 
  (
    codepharm,
    code_resid,
    nom_residence,
    nom_signataire
  )
  VALUES ($1, $2, $3, $4)
  ON CONFLICT (codepharm, code_resid, nom_signataire)
  DO UPDATE SET
    nom_residence = EXCLUDED.nom_residence
  `,
  [codepharm, code_resid, nom_residence, nomSignataireClean]
);

    // 3. Enregistrer une signature globale
    const numCaissesGlobal = caissesAInserer
      .map((caisse) => caisse.numcaisse)
      .join(", ");

    await client.query(
      `
      INSERT INTO signature_livraison 
      (
        numcaisse,
        signature_base64,
        user_id,
        nom_signataire,
        codepharm,
        code_resid,
        date_debut_livraison,
        date_fin_livraison,
        commentaire_global
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
      [
        numCaissesGlobal,
        signature,
        req.user.id,
        nomSignataireClean,
        codepharm,
        code_resid,
        caissesAInserer[0].date_debut_livraison,
        caissesAInserer[0].date_fin_livraison,
        commentaireGlobalClean,
      ]
    );

    // 4. Enregistrer une ligne historique par caisse
    for (const caisse of caissesAInserer) {
      const patientsResult = await client.query(
        `
        SELECT 
          COUNT(*) AS nombre_patients,
          COALESCE(SUM(nbpilulier), 0) AS nombre_piluliers
        FROM caisse_piluliers
        WHERE TRIM(codepharm) = TRIM($1)
        AND TRIM(coderesid) = TRIM($2)
        AND TRIM(numcaisse) = TRIM($3)
        AND datedeb::date = $4::date
        AND datefin::date = $5::date
        `,
        [
          codepharm,
          code_resid,
          caisse.numcaisse,
          caisse.date_debut_livraison,
          caisse.date_fin_livraison,
        ]
      );

      const nombrePatientsCaisse = Number(
        patientsResult.rows[0].nombre_patients || 0
      );

      const nombrePiluliersCaisse = Number(
        patientsResult.rows[0].nombre_piluliers || 0
      );

      await client.query(
        `
        INSERT INTO historique_livraison
        (
          numcaisse,
          nom_residence,
          statut,
          nombre_patients,
          nombre_piluliers,
          user_id,
          total_caisses,
          caisses_scannes,
          commentaires,
          commentaire_global,
          nom_signataire,
          codepharm,
          code_resid,
          date_debut_livraison,
          date_fin_livraison
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
        `,
        [
          caisse.numcaisse,
          nom_residence,
          "SIGNE",
          nombrePatientsCaisse,
          nombrePiluliersCaisse,
          req.user.id,
          total_caisses,
          1,
          commentaires || {},
          commentaireGlobalClean,
          nomSignataireClean,
          codepharm,
          code_resid,
          caisse.date_debut_livraison,
          caisse.date_fin_livraison,
        ]
      );
    }

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Signature enregistrée avec succès",
      caisses_signees: caissesAInserer.length,
    });
  } catch (err) {
    await client.query("ROLLBACK");

    console.error("ERREUR SIGNATURE :", err.message);

    return res.status(500).json({
      error: err.message,
    });
  } finally {
    client.release();
  }
};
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
      `
      SELECT
        h.id,
        h.code_resid,
        h.nom_residence,
        h.codepharm,
        h.numcaisse,
        h.statut,
        h.nom_signataire,
        h.commentaire_global,
        h.commentaires,
        h.total_caisses,
        h.caisses_scannes,
        h.nombre_patients,
        COALESCE(h.nombre_piluliers, 0) AS nombre_piluliers,

        TO_CHAR(h.date_debut_livraison::date, 'YYYY-MM-DD') AS date_debut_livraison,
        TO_CHAR(h.date_fin_livraison::date, 'YYYY-MM-DD') AS date_fin_livraison,
        TO_CHAR(h.date_action::date, 'YYYY-MM-DD') AS date_action,

        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'codepatient', cp.codepatient,
                'nompatient', cp.nompatient,
                'nbpilulier', cp.nbpilulier
              )
              ORDER BY cp.id
            )
            FROM caisse_piluliers cp
            WHERE TRIM(cp.codepharm) = TRIM(h.codepharm)
              AND TRIM(cp.coderesid) = TRIM(h.code_resid)
              AND TRIM(cp.numcaisse) = TRIM(h.numcaisse)
              AND cp.datedeb::date = h.date_debut_livraison::date
              AND cp.datefin::date = h.date_fin_livraison::date
          ),
          '[]'::json
        ) AS patients,

        s.signature_base64

      FROM historique_livraison h

      LEFT JOIN signature_livraison s
        ON TRIM(s.codepharm) = TRIM(h.codepharm)
        AND TRIM(s.code_resid) = TRIM(h.code_resid)
        AND s.date_debut_livraison::date = h.date_debut_livraison::date
        AND s.date_fin_livraison::date = h.date_fin_livraison::date
        AND EXISTS (
          SELECT 1
          FROM regexp_split_to_table(s.numcaisse, ',') AS caisse_signee
          WHERE TRIM(caisse_signee) = TRIM(h.numcaisse)
        )

      WHERE h.id = $1
        AND TRIM(h.codepharm) = TRIM($2)

      ORDER BY s.id DESC
      LIMIT 1
      `,
      [id, codepharm]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        error: "Livraison introuvable",
      });
    }

    res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error("Erreur détail PDF historique :", err);
    res.status(500).json({ error: err.message });
  }
};