// controllers/typeCaisse/typeCaisseController.js

const pool = require("../../db");

function normalizeCode(value) {
  return value
    .toString()
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

function generateAbbreviation(type) {
  const value = type.toString().trim().toLowerCase();

  if (value === "grande") return "G";
  if (value === "frigo") return "F";
  if (value === "hors pilulier") return "HP";
  if (value === "stup") return "S";
  if (value === "petite") return "P";

  return type.toString().trim().substring(0, 2).toUpperCase();
}

exports.createTypeCaisse = async (req, res) => {
  const client = await pool.connect();

  try {
    const body = req.body;

    if (!body || Object.keys(body).length === 0) {
      return res.status(400).json({
        message: "Le body JSON ne doit pas être vide",
      });
    }

    const codepharm = body.codepharm?.toString().trim();

    if (!codepharm) {
      return res.status(400).json({
        message: "codepharm est obligatoire",
      });
    }

    await client.query("BEGIN");

    const results = {
      inserted: 0,
      updated: 0,
      ignored: 0,
      details: [],
    };

    let caisses = [];

    if (Array.isArray(body.tablcaisse)) {
      caisses = body.tablcaisse;
    } else {
      caisses = [body];
    }

    if (caisses.length === 0) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Aucun type de caisse à ajouter",
      });
    }

    for (const item of caisses) {
      const code = String(
        item.codecaisse ||
          item.code ||
          ""
      ).trim();

      const types = String(
        item.categoriecaisse ||
          item.types ||
          ""
      ).trim();

      const couleurs = String(
        item.couleurcategorie ||
          item.couleurs ||
          ""
      ).trim();

      const abreviation = String(
        item.Abrevationcategorie ||
          item.abreviation ||
          item.abbreviation ||
          item.abreviationCaisse ||
          ""
      ).trim();

      if (!code || !types) {
        results.ignored += 1;

        results.details.push({
          status: "ignored",
          reason: "code/codecaisse ou types/categoriecaisse manquant",
          item,
        });

        continue;
      }

      const abreviationClean =
        abreviation !== ""
          ? abreviation.toUpperCase()
          : generateAbbreviation(types);

      const existing = await client.query(
        `
        SELECT id
        FROM type_caisse
        WHERE TRIM(codepharm) = TRIM($1)
          AND regexp_replace(UPPER(TRIM(code::text)), '[[:space:]]+', '', 'g')
              =
              regexp_replace(UPPER(TRIM($2::text)), '[[:space:]]+', '', 'g')
        LIMIT 1
        `,
        [codepharm, code]
      );

      if (existing.rows.length > 0) {
        const typeCaisseId = existing.rows[0].id;

        await client.query(
          `
          UPDATE type_caisse
          SET
            code = $1,
            types = $2,
            couleurs = $3,
            abreviation = $4
          WHERE id = $5
          `,
          [
            code,
            types,
            couleurs || null,
            abreviationClean,
            typeCaisseId,
          ]
        );

        results.updated += 1;

        results.details.push({
          status: "updated",
          id: typeCaisseId,
          codepharm,
          code,
          types,
          couleurs,
          abreviation: abreviationClean,
        });
      } else {
        const inserted = await client.query(
          `
          INSERT INTO type_caisse
          (
            codepharm,
            code,
            types,
            couleurs,
            abreviation
          )
          VALUES ($1, $2, $3, $4, $5)
          RETURNING *
          `,
          [
            codepharm,
            code,
            types,
            couleurs || null,
            abreviationClean,
          ]
        );

        results.inserted += 1;

        results.details.push({
          status: "inserted",
          id: inserted.rows[0].id,
          codepharm,
          code,
          types,
          couleurs,
          abreviation: abreviationClean,
        });
      }
    }

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Traitement des types de caisse terminé avec succès",
      ...results,
    });
  } catch (err) {
    await client.query("ROLLBACK");

    console.error("ERREUR TYPE CAISSE :", err);

    return res.status(500).json({
      message: "Erreur serveur lors du traitement des types de caisse",
      error: err.message,
    });
  } finally {
    client.release();
  }
};