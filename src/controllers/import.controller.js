const pool = require("../../db");

function convertirDate(dateString) {
  if (!dateString) return null;

  const value = dateString.toString().trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  if (/^\d{8}$/.test(value)) {
    const year = value.substring(0, 4);
    const month = value.substring(4, 6);
    const day = value.substring(6, 8);

    return `${year}-${month}-${day}`;
  }

  return null;
}

function getText(value) {
  if (value === null || value === undefined) return "";
  return value.toString().trim();
}
function normalizeCaisse(value) {
  return getText(value)
    .toUpperCase()
    .replace(/\s+/g, "");
}
function getPlanningKey(codepharm, coderesid, dateLivraison) {
  return `${codepharm}__${coderesid}__${dateLivraison}`;
}

exports.importerCaisses = async (req, res) => {
  const client = await pool.connect();

  try {
    const body = req.body;

    let codepharm = null;
    let nompharm = null;
    let caisses = [];
    let taches = [];

    if (Array.isArray(body)) {
      caisses = body;
      taches = [];
      codepharm = body[0]?.codepharm?.toString().trim() || null;
      nompharm = body[0]?.nompharm?.toString().trim() || null;
    } else if (body && Array.isArray(body.tablistecaisse)) {
      codepharm = getText(body.codepharm);
      nompharm = getText(body.nompharm);
      caisses = body.tablistecaisse;
      taches = Array.isArray(body.tablistetache) ? body.tablistetache : [];
    } else {
      return res.status(400).json({
        error:
          "Format JSON invalide. Le body doit être un objet avec tablistecaisse ou un tableau.",
      });
    }

    if (!codepharm || !nompharm) {
      return res.status(400).json({
        error: "codepharm et nompharm sont obligatoires",
      });
    }

    if (!Array.isArray(caisses) || caisses.length === 0) {
      return res.status(400).json({
        error: "Aucune caisse à importer",
      });
    }

    await client.query("BEGIN");

    let pharmaciesInserted = 0;
    let pharmaciesUpdated = 0;

    let organisationsInserted = 0;
    let organisationsUpdated = 0;

    let secteursInserted = 0;
    let secteursUpdated = 0;

    let caissesInserted = 0;
    let caissesUpdated = 0;
    let caissesDeleted = 0;
    let skipped = 0;

    let planningInserted = 0;
    let planningUpdated = 0;
    let tachesImported = 0;
    let tachesSkipped = 0;

    const planningMap = new Map();

    function ensurePlanning({
      codepharm,
      coderesid,
      nomresid,
      dateLivraison,
    }) {
      const key = getPlanningKey(codepharm, coderesid, dateLivraison);

      if (!planningMap.has(key)) {
        planningMap.set(key, {
          codepharm,
          coderesid,
          nomresid,
          dateLivraison,
          caissesMap: new Map(),
          tachesMap: new Map(),
        });
      }

      const planning = planningMap.get(key);

      if (!planning.nomresid && nomresid) {
        planning.nomresid = nomresid;
      }

      return planning;
    }
// Vérification + nettoyage automatique avant import
// Clé métier utilisée : codepharm + coderesid + datelivr + numcaisse
// Si une caisse est déjà SIGNEE ou ENREGISTREE dans historique_livraison,
// on bloque l'import pour cette caisse.

const scopesImport = new Map();

for (const item of caisses) {
  const coderesid = getText(item.coderesid);

  const dateLivraison = convertirDate(
    item.datelivr || item.date_livraison || item.dateLivraison
  );

  const numcaisse = getText(item.numcaisse);
  const numcaisseNorm = normalizeCaisse(numcaisse);

  if (!coderesid || !dateLivraison || !numcaisseNorm) {
    continue;
  }

  const scopeKey = `${codepharm}__${coderesid}__${dateLivraison}__${numcaisseNorm}`;

  if (!scopesImport.has(scopeKey)) {
    scopesImport.set(scopeKey, {
      codepharm,
      coderesid,
      dateLivraison,
      numcaisse,
      numcaisseNorm,
    });
  }
}

// 1. Vérifier si une caisse est déjà signée/enregistrée
const livraisonsVerrouillees = [];

for (const scope of scopesImport.values()) {
  const historique = await client.query(
    `
    SELECT 
      id,
      numcaisse,
      statut,
      code_resid,
      codepharm,
      date_debut_livraison,
      date_fin_livraison
    FROM historique_livraison
    WHERE statut IN ('SIGNE', 'ENREGISTRE')
      AND TRIM(codepharm) = TRIM($1)
      AND TRIM(code_resid) = TRIM($2)
      AND regexp_replace(UPPER(TRIM(numcaisse::text)), '[[:space:]]+', '', 'g') = $3
    ORDER BY id DESC
    `,
    [
      scope.codepharm,
      scope.coderesid,
      scope.numcaisseNorm,
    ]
  );

  if (historique.rows.length > 0) {
    livraisonsVerrouillees.push({
      codepharm: scope.codepharm,
      coderesid: scope.coderesid,
      date_livraison: scope.dateLivraison,
      numcaisse: scope.numcaisse,
      historique: historique.rows,
    });
  }
}

if (livraisonsVerrouillees.length > 0) {
  await client.query("ROLLBACK");

  return res.status(409).json({
    message:
      "Import refusé : une ou plusieurs caisses sont déjà signées ou enregistrées.",
    detail:
      "Les caisses déjà signées/enregistrées dans l'historique ne peuvent pas être modifiées par un nouvel import.",
    livraisons_verrouillees: livraisonsVerrouillees,
  });
}

// 2. Si aucune caisse reçue n'est signée/enregistrée,
// on supprime uniquement ces caisses pour la même date de livraison,
// puis on les réimporte.
for (const scope of scopesImport.values()) {
  const deleteCaisses = await client.query(
    `
    DELETE FROM caisse_piluliers
    WHERE TRIM(codepharm) = TRIM($1)
      AND TRIM(coderesid) = TRIM($2)
      AND date_livraison::date = $3::date
      AND regexp_replace(UPPER(TRIM(numcaisse::text)), '[[:space:]]+', '', 'g') = $4
    `,
    [
      scope.codepharm,
      scope.coderesid,
      scope.dateLivraison,
      scope.numcaisseNorm,
    ]
  );

  caissesDeleted += deleteCaisses.rowCount;
}
    // 1. Insertion ou mise à jour pharmacie
    const pharmacieExistante = await client.query(
      `
      SELECT codepharm
      FROM pharmacie
      WHERE TRIM(codepharm) = TRIM($1)
      LIMIT 1
      `,
      [codepharm]
    );

    if (pharmacieExistante.rows.length > 0) {
      await client.query(
        `
        UPDATE pharmacie
        SET nompharm = $1
        WHERE TRIM(codepharm) = TRIM($2)
        `,
        [nompharm, codepharm]
      );

      pharmaciesUpdated++;
    } else {
      await client.query(
        `
        INSERT INTO pharmacie (codepharm, nompharm)
        VALUES ($1, $2)
        `,
        [codepharm, nompharm]
      );

      pharmaciesInserted++;
    }

    // 2. Import des caisses dans caisse_piluliers
    for (const item of caisses) {
      const coderesid = getText(item.coderesid);
      const nomresid = getText(item.nomresid);

      const codesecteur = getText(item.codesecteur);
      const nomsecteur = getText(item.nomsecteur);

      const numcaisse = getText(item.numcaisse);

      const codepatient =
        getText(item.Codepatient) || getText(item.codepatient);

      const nompatient = getText(item.nompatient);

      const datedeb = convertirDate(item.datedeb);
      const datefin = convertirDate(item.datefin);

      // Nouvelle date de livraison venant du JSON : datelivr
      const dateLivraison = convertirDate(
        item.datelivr || item.date_livraison || item.dateLivraison
      );

      const nbpilulier = Number(item.nbpilulier || 0);

      const statut = getText(item.statut).toUpperCase();

      if (
        !coderesid ||
        !codesecteur ||
        !numcaisse ||
        !codepatient ||
        !datedeb ||
        !datefin
      ) {
        skipped++;
        continue;
      }

      /*
        Si statut = "S", on supprime la ligne correspondante.
      */
      if (statut === "S") {
        const deleteResult = await client.query(
          `
          DELETE FROM caisse_piluliers
          WHERE TRIM(codepharm) = TRIM($1)
          AND TRIM(coderesid) = TRIM($2)
          AND TRIM(codesecteur) = TRIM($3)
          AND TRIM(numcaisse) = TRIM($4)
          AND TRIM(codepatient) = TRIM($5)
          AND datedeb::date = $6::date
          AND datefin::date = $7::date
          `,
          [
            codepharm,
            coderesid,
            codesecteur,
            numcaisse,
            codepatient,
            datedeb,
            datefin,
          ]
        );

        caissesDeleted += deleteResult.rowCount;
        continue;
      }

      if (!nomresid || !nomsecteur || !nompatient) {
        skipped++;
        continue;
      }

      // Ajouter la caisse dans le planning mémoire si datelivr existe
      if (dateLivraison) {
        const planning = ensurePlanning({
          codepharm,
          coderesid,
          nomresid,
          dateLivraison,
        });

        const caisseKey = numcaisse
  .toString()
  .trim()
  .toUpperCase()
  .replace(/\s+/g, "");

        if (!planning.caissesMap.has(caisseKey)) {
          planning.caissesMap.set(caisseKey, {
            numcaisse,
            codesecteur,
            nomsecteur,
          });
        }
      }

      // 2.1. Insertion ou mise à jour organisation
      let organisationId;

      const organisationExistante = await client.query(
        `
        SELECT id
        FROM organisation
        WHERE TRIM(codepharm) = TRIM($1)
        AND TRIM(code_resid) = TRIM($2)
        LIMIT 1
        `,
        [codepharm, coderesid]
      );

      if (organisationExistante.rows.length > 0) {
        organisationId = organisationExistante.rows[0].id;

        await client.query(
          `
          UPDATE organisation
          SET nom = $1
          WHERE id = $2
          `,
          [nomresid, organisationId]
        );

        organisationsUpdated++;
      } else {
        const organisationInsert = await client.query(
          `
          INSERT INTO organisation (code_resid, nom, codepharm)
          VALUES ($1, $2, $3)
          RETURNING id
          `,
          [coderesid, nomresid, codepharm]
        );

        organisationId = organisationInsert.rows[0].id;
        organisationsInserted++;
      }

      // 2.2. Insertion ou mise à jour secteur
      const secteurExistant = await client.query(
        `
        SELECT id
        FROM secteur
        WHERE organisation_id = $1
        AND TRIM(code_secteur) = TRIM($2)
        LIMIT 1
        `,
        [organisationId, codesecteur]
      );

      if (secteurExistant.rows.length > 0) {
        await client.query(
          `
          UPDATE secteur
          SET nom = $1
          WHERE id = $2
          `,
          [nomsecteur, secteurExistant.rows[0].id]
        );

        secteursUpdated++;
      } else {
        await client.query(
          `
          INSERT INTO secteur (code_secteur, nom, organisation_id)
          VALUES ($1, $2, $3)
          `,
          [codesecteur, nomsecteur, organisationId]
        );

        secteursInserted++;
      }

      // 2.3. Insertion ou mise à jour caisse_piluliers
      const caisseExistante = await client.query(
        `
        SELECT id
        FROM caisse_piluliers
        WHERE TRIM(codepharm) = TRIM($1)
        AND TRIM(coderesid) = TRIM($2)
        AND TRIM(codesecteur) = TRIM($3)
        AND TRIM(numcaisse) = TRIM($4)
        AND TRIM(codepatient) = TRIM($5)
        AND datedeb::date = $6::date
        AND datefin::date = $7::date
        LIMIT 1
        `,
        [
          codepharm,
          coderesid,
          codesecteur,
          numcaisse,
          codepatient,
          datedeb,
          datefin,
        ]
      );

      if (caisseExistante.rows.length > 0) {
        await client.query(
          `
          UPDATE caisse_piluliers
          SET
            nomresid = $1,
            nomsecteur = $2,
            nompatient = $3,
            nbpilulier = $4,
            date_livraison = $5
          WHERE id = $6
          `,
          [
            nomresid,
            nomsecteur,
            nompatient,
            nbpilulier,
            dateLivraison,
            caisseExistante.rows[0].id,
          ]
        );

        caissesUpdated++;
      } else {
        await client.query(
          `
          INSERT INTO caisse_piluliers
          (
            codepharm,
            coderesid,
            nomresid,
            codesecteur,
            nomsecteur,
            numcaisse,
            codepatient,
            nompatient,
            datedeb,
            datefin,
            nbpilulier,
            date_livraison
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
          `,
          [
            codepharm,
            coderesid,
            nomresid,
            codesecteur,
            nomsecteur,
            numcaisse,
            codepatient,
            nompatient,
            datedeb,
            datefin,
            nbpilulier,
            dateLivraison,
          ]
        );

        caissesInserted++;
      }
    }

    // 3. Import des tâches dans le planning mémoire
    for (const item of taches) {
      const coderesid = getText(item.coderesid);
      const nomresid = getText(item.nomresid);
      const dateLivraison = convertirDate(
        item.datelivr || item.date_livraison || item.dateLivraison
      );
      const libtache = getText(item.libtache);

      /*
        Certains fichiers contiennent une ligne vide :
        {
          "coderesid": "",
          "nomresid": "",
          "datelivr": "",
          "libtache": ""
        }
        On l'ignore.
      */
      if (!coderesid || !dateLivraison || !libtache) {
        tachesSkipped++;
        continue;
      }

      const planning = ensurePlanning({
        codepharm,
        coderesid,
        nomresid,
        dateLivraison,
      });

      const tacheKey = libtache.toLowerCase();

      if (!planning.tachesMap.has(tacheKey)) {
        planning.tachesMap.set(tacheKey, {
          titre: libtache,
          obligatoire: true,
          faite: false,
        });

        tachesImported++;
      }
    }

    // 4. Insertion ou mise à jour de planning_tache
    for (const planning of planningMap.values()) {
      const caissesJson = Array.from(planning.caissesMap.values());
      const tachesJson = Array.from(planning.tachesMap.values());

      const planningExistant = await client.query(
        `
        SELECT id
        FROM planning_tache
        WHERE date_livraison::date = $1::date
        AND TRIM(codepharm) = TRIM($2)
        AND TRIM(coderesid) = TRIM($3)
        LIMIT 1
        `,
        [planning.dateLivraison, planning.codepharm, planning.coderesid]
      );

      if (planningExistant.rows.length > 0) {
        await client.query(
          `
          UPDATE planning_tache
          SET
            nomresid = $1,
            caisses = $2::jsonb,
            taches_a_faire = $3::jsonb
          WHERE id = $4
          `,
          [
            planning.nomresid,
            JSON.stringify(caissesJson),
            JSON.stringify(tachesJson),
            planningExistant.rows[0].id,
          ]
        );

        planningUpdated++;
      } else {
        await client.query(
          `
          INSERT INTO planning_tache
          (
            date_livraison,
            codepharm,
            coderesid,
            nomresid,
            caisses,
            taches_a_faire
          )
          VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb)
          `,
          [
            planning.dateLivraison,
            planning.codepharm,
            planning.coderesid,
            planning.nomresid,
            JSON.stringify(caissesJson),
            JSON.stringify(tachesJson),
          ]
        );

        planningInserted++;
      }
    }

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Import terminé avec succès",
      pharmacie: {
        codepharm,
        nompharm,
        inserted: pharmaciesInserted,
        updated: pharmaciesUpdated,
      },
      organisations: {
        inserted: organisationsInserted,
        updated: organisationsUpdated,
      },
      secteurs: {
        inserted: secteursInserted,
        updated: secteursUpdated,
      },
      caisses: {
        total_recu: caisses.length,
        inserted: caissesInserted,
        updated: caissesUpdated,
        deleted: caissesDeleted,
        skipped,
      },
      planning: {
        inserted: planningInserted,
        updated: planningUpdated,
      },
      taches: {
        total_recu: taches.length,
        imported: tachesImported,
        skipped: tachesSkipped,
      },
    });
  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Erreur import caisses :", error);

    return res.status(500).json({
      error: error.message,
    });
  } finally {
    client.release();
  }
};