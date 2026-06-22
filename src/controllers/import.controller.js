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

exports.importerCaisses = async (req, res) => {
  const client = await pool.connect();

  try {
    const body = req.body;

    let codepharm = null;
    let nompharm = null;
    let caisses = [];

    if (Array.isArray(body)) {
      caisses = body;
      codepharm = body[0]?.codepharm?.toString().trim() || null;
      nompharm = body[0]?.nompharm?.toString().trim() || null;
    } else if (body && Array.isArray(body.tablistecaisse)) {
      codepharm = body.codepharm?.toString().trim();
      nompharm = body.nompharm?.toString().trim();
      caisses = body.tablistecaisse;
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

    for (const item of caisses) {
      const coderesid = item.coderesid?.toString().trim();
      const nomresid = item.nomresid?.toString().trim();

      const codesecteur = item.codesecteur?.toString().trim();
      const nomsecteur = item.nomsecteur?.toString().trim();

      const numcaisse = item.numcaisse?.toString().trim();

      const codepatient =
        item.Codepatient?.toString().trim() ||
        item.codepatient?.toString().trim();

      const nompatient = item.nompatient?.toString().trim();

      const datedeb = convertirDate(item.datedeb);
      const datefin = convertirDate(item.datefin);

      const nbpilulier = Number(item.nbpilulier || 0);

      // Champ venant seulement du JSON, pas stocké dans la base
      const statut = item.statut?.toString().trim().toUpperCase() || "";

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
        On ne crée pas l'organisation, le secteur, ni la caisse.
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

      if (
        !nomresid ||
        !nomsecteur ||
        !nompatient
      ) {
        skipped++;
        continue;
      }

      // 2. Insertion ou mise à jour organisation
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

      // 3. Insertion ou mise à jour secteur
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

      // 4. Insertion ou mise à jour caisse_piluliers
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
            nbpilulier = $4
          WHERE id = $5
          `,
          [
            nomresid,
            nomsecteur,
            nompatient,
            nbpilulier,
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
            nbpilulier
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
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
          ]
        );

        caissesInserted++;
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