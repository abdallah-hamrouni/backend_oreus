const pool = require("../../db");

exports.importOrganisations = async (req, res) => {
  const organisations = req.body;

  if (!Array.isArray(organisations)) {
    return res.status(400).json({
      message: "Le body doit être un tableau JSON.",
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const results = {
      inserted: 0,
      updated: 0,
      ignored: 0,
      details: [],
    };

    for (const item of organisations) {
      const codepharm = String(item.codepharm || "").trim();
      const codeResid = String(item.coderesid || item.code_resid || "").trim();
      const nomResid = String(item.nomresid || item.nom || "").trim();

      const matrixResid = String(
        item.MatrixResid ||
          item.matrixResid ||
          item.matrix_resid ||
          ""
      ).trim();

      const adr1resid = String(item.adr1resid || "").trim();
      const adr2resid = String(item.adr2resid || "").trim();
      const cpresid = String(item.cpresid || "").trim();
      const villeresid = String(item.villeresid || "").trim();

      if (!codepharm || !codeResid || !nomResid) {
        results.ignored += 1;

        results.details.push({
          status: "ignored",
          reason: "codepharm, coderesid ou nomresid manquant",
          item,
        });

        continue;
      }

      const existing = await client.query(
        `
        SELECT id
        FROM organisation
        WHERE TRIM(codepharm) = TRIM($1)
          AND TRIM(code_resid) = TRIM($2)
        LIMIT 1
        `,
        [codepharm, codeResid]
      );

      if (existing.rows.length > 0) {
        const organisationId = existing.rows[0].id;

        await client.query(
          `
          UPDATE organisation
          SET
            code_resid = $1,
            nom = $2,
            adr1resid = $3,
            adr2resid = $4,
            cpresid = $5,
            villeresid = $6,
            matrix_resid = $7
          WHERE id = $8
          `,
          [
            codeResid,
            nomResid,
            adr1resid,
            adr2resid,
            cpresid,
            villeresid,
            matrixResid,
            organisationId,
          ]
        );

        results.updated += 1;

        results.details.push({
          status: "updated",
          id: organisationId,
          codepharm,
          code_resid: codeResid,
          nom: nomResid,
          matrix_resid: matrixResid,
        });
      } else {
        const inserted = await client.query(
          `
          INSERT INTO organisation (
            code_resid,
            nom,
            codepharm,
            adr1resid,
            adr2resid,
            cpresid,
            villeresid,
            matrix_resid
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          RETURNING id
          `,
          [
            codeResid,
            nomResid,
            codepharm,
            adr1resid,
            adr2resid,
            cpresid,
            villeresid,
            matrixResid,
          ]
        );

        results.inserted += 1;

        results.details.push({
          status: "inserted",
          id: inserted.rows[0].id,
          codepharm,
          code_resid: codeResid,
          nom: nomResid,
          matrix_resid: matrixResid,
        });
      }
    }

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Import terminé avec succès.",
      ...results,
    });
  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Erreur import organisations :", error);

    return res.status(500).json({
      message: "Erreur serveur pendant l'import des organisations.",
      error: error.message,
    });
  } finally {
    client.release();
  }
};