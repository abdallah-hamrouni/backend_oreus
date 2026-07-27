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

      caisses,

      tachesEffectuees,
      taches_effectuees,

      mode_avance,
      modeAvance,
    } = req.body;

    const isModeAvance = mode_avance === true || modeAvance === true;

    const signatureClean =
      typeof signature === "string" && signature.trim().length > 0
        ? signature.trim()
        : "";

    const nomSignataireClean =
      typeof nom_signataire === "string" ? nom_signataire.trim() : "";

    const commentaireGlobalClean =
      typeof commentaire_global === "string"
        ? commentaire_global.trim()
        : "";

    const rawTachesEffectuees = Array.isArray(tachesEffectuees)
      ? tachesEffectuees
      : Array.isArray(taches_effectuees)
      ? taches_effectuees
      : [];

    const tachesEffectueesClean = rawTachesEffectuees
      .filter((tache) => tache && typeof tache === "object")
      .map((tache) => ({
        ...tache,
        faite: true,
      }));

    if (
      !nom_residence ||
      total_caisses == null ||
      caisses_scannes == null ||
      !code_resid
    ) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: "Champs manquants",
      });
    }

    if (!isModeAvance && !signatureClean) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: "Signature obligatoire",
      });
    }

    if (!isModeAvance && !nomSignataireClean) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: "Nom du signataire obligatoire",
      });
    }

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

    const statutHistorique =
      isModeAvance && !signatureClean ? "ENREGISTRE" : "SIGNE";

    for (const caisse of caissesAInserer) {
      const dejaSigne = await client.query(
        `
        SELECT id
        FROM historique_livraison
        WHERE statut IN ('SIGNE', 'ENREGISTRE')
          AND TRIM(codepharm) = TRIM($1)
          AND TRIM(code_resid) = TRIM($2)
          AND regexp_replace(UPPER(TRIM(numcaisse::text)), '[[:space:]]+', '', 'g')
              =
              regexp_replace(UPPER(TRIM($3::text)), '[[:space:]]+', '', 'g')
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
          error: `La caisse ${caisse.numcaisse} est déjà enregistrée pour la période ${caisse.date_debut_livraison} → ${caisse.date_fin_livraison}`,
        });
      }
    }

    if (nomSignataireClean) {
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
    }

    const numCaissesGlobal = caissesAInserer
      .map((caisse) => caisse.numcaisse)
      .join(", ");

    const signatureResult = await client.query(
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
      RETURNING id
      `,
      [
        numCaissesGlobal,
        signatureClean || null,
        req.user.id,
        nomSignataireClean || null,
        codepharm,
        code_resid,
        caissesAInserer[0].date_debut_livraison,
        caissesAInserer[0].date_fin_livraison,
        commentaireGlobalClean,
      ]
    );

    const signatureId = signatureResult.rows[0]?.id || null;

    for (const caisse of caissesAInserer) {
      const patientsResult = await client.query(
        `
        SELECT 
          COUNT(DISTINCT TRIM(codepatient)) AS nombre_patients,
          COALESCE(SUM(nbpilulier), 0) AS nombre_piluliers
        FROM caisse_piluliers
        WHERE TRIM(codepharm) = TRIM($1)
          AND TRIM(coderesid) = TRIM($2)
          AND regexp_replace(UPPER(TRIM(numcaisse::text)), '[[:space:]]+', '', 'g')
              =
              regexp_replace(UPPER(TRIM($3::text)), '[[:space:]]+', '', 'g')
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

      const patientsDetailsResult = await client.query(
        `
        SELECT
          TRIM(codepatient) AS codepatient,
          TRIM(nompatient) AS nompatient,
          COALESCE(nbpilulier, 0) AS nbpilulier
        FROM caisse_piluliers
        WHERE TRIM(codepharm) = TRIM($1)
          AND TRIM(coderesid) = TRIM($2)
          AND regexp_replace(UPPER(TRIM(numcaisse::text)), '[[:space:]]+', '', 'g')
              =
              regexp_replace(UPPER(TRIM($3::text)), '[[:space:]]+', '', 'g')
          AND datedeb::date = $4::date
          AND datefin::date = $5::date
        ORDER BY id
        `,
        [
          codepharm,
          code_resid,
          caisse.numcaisse,
          caisse.date_debut_livraison,
          caisse.date_fin_livraison,
        ]
      );

      const patientsCaisse = patientsDetailsResult.rows.map((patient) => ({
        codepatient: patient.codepatient,
        nompatient: patient.nompatient,
        nbpilulier: Number(patient.nbpilulier || 0),
        numcaisse: caisse.numcaisse,
      }));

      const nombrePatientsCaisse = Number(
        patientsResult.rows[0]?.nombre_patients || 0
      );

      const nombrePiluliersCaisse = Number(
        patientsResult.rows[0]?.nombre_piluliers || 0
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
          date_fin_livraison,
          signature_id,
          taches_effectuees,
          patients
        )
        VALUES (
          $1,$2,$3,$4,$5,
          $6,$7,$8,$9,$10,
          $11,$12,$13,$14,$15,
          $16,$17::jsonb,$18::jsonb
        )
        `,
        [
          caisse.numcaisse,
          nom_residence,
          statutHistorique,
          nombrePatientsCaisse,
          nombrePiluliersCaisse,
          req.user.id,
          total_caisses,
          1,
          commentaires || {},
          commentaireGlobalClean,
          nomSignataireClean || null,
          codepharm,
          code_resid,
          caisse.date_debut_livraison,
          caisse.date_fin_livraison,
          signatureId,
          JSON.stringify(tachesEffectueesClean),
          JSON.stringify(patientsCaisse),
        ]
      );
    }

    await client.query("COMMIT");

    return res.status(200).json({
      message:
        statutHistorique === "ENREGISTRE"
          ? "Livraison enregistrée sans signature"
          : "Signature enregistrée avec succès",
      statut: statutHistorique,
      caisses_signees: caissesAInserer.length,
      taches_effectuees: tachesEffectueesClean.length,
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