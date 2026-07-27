const pool = require("../../db");

function getCodePharm(req) {
  return req.user?.codepharm;
}

// Normalisation côté JavaScript
// PC 4263 / PC4263 / pc 4263 => PC4263
function normalizeCaisseCode(value) {
  return (value || "")
    .toString()
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

// Normalisation côté PostgreSQL
// Supprime tous les espaces et met en majuscules
const normalizeSql = (field) =>
  `regexp_replace(UPPER(TRIM(${field}::text)), '[[:space:]]+', '', 'g')`;

// Total des caisses actives/futures pour une résidence
exports.getTotalCaissesResidence = async (req, res) => {
  try {
    const { codeResid } = req.params;
    const codepharm = getCodePharm(req);

    if (!codepharm) {
      return res.status(401).json({
        error: "Code pharmacie introuvable dans le token",
      });
    }

    const result = await pool.query(
      `
      SELECT COUNT(
        DISTINCT ${normalizeSql("numcaisse")} || '-' || datedeb::date || '-' || datefin::date
      ) AS total
      FROM caisse_piluliers
      WHERE TRIM(codepharm) = TRIM($1)
        AND TRIM(coderesid) = TRIM($2)
        AND datefin::date >= CURRENT_DATE
      `,
      [codepharm, codeResid]
    );

    res.status(200).json({
      total: Number(result.rows[0].total),
    });
  } catch (error) {
    console.error("Erreur total caisses :", error);
    res.status(500).json({ error: error.message });
  }
};

// Liste des caisses actives/futures d'une résidence
exports.getCaissesResidence = async (req, res) => {
  try {
    const { codeResid } = req.params;
    const codepharm = getCodePharm(req);

    if (!codepharm) {
      return res.status(401).json({
        error: "Code pharmacie introuvable dans le token",
      });
    }

    const result = await pool.query(
      `
      SELECT 
        codepharm,
        coderesid,
        nomresid,
        codesecteur,
        nomsecteur,
        numcaisse,
        codepatient,
        nompatient,
        TO_CHAR(datedeb::date, 'YYYY-MM-DD') AS datedeb,
        TO_CHAR(datefin::date, 'YYYY-MM-DD') AS datefin,
        nbpilulier
      FROM caisse_piluliers
      WHERE TRIM(codepharm) = TRIM($1)
        AND TRIM(coderesid) = TRIM($2)
        AND datefin::date >= CURRENT_DATE
      ORDER BY numcaisse, datedeb::date, nompatient
      `,
      [codepharm, codeResid]
    );

    res.status(200).json(result.rows);
  } catch (error) {
    console.error("Erreur caisses résidence :", error);
    res.status(500).json({ error: error.message });
  }
};

// Ancienne route : chercher une caisse seulement par numcaisse
exports.getCaisseByNum = async (req, res) => {
  try {
    const { numcaisse } = req.params;
    const codepharm = getCodePharm(req);

    const cleanNumCaisse = normalizeCaisseCode(numcaisse);

    if (!codepharm) {
      return res.status(401).json({
        error: "Code pharmacie introuvable dans le token",
      });
    }

    const result = await pool.query(
      `
      SELECT 
        cp.codepharm,
        cp.coderesid,
        cp.nomresid,
        cp.codesecteur,
        cp.nomsecteur,
        cp.numcaisse,
        cp.codepatient,
        cp.nompatient,
        TO_CHAR(cp.datedeb::date, 'YYYY-MM-DD') AS datedeb,
        TO_CHAR(cp.datefin::date, 'YYYY-MM-DD') AS datefin,
        cp.nbpilulier,

        EXISTS (
          SELECT 1
          FROM historique_livraison h,
          regexp_split_to_table(h.numcaisse, ',') AS caisse
          WHERE h.statut = 'SIGNE'
            AND TRIM(h.code_resid) = TRIM(cp.coderesid)
            AND TRIM(h.codepharm) = TRIM(cp.codepharm)
            AND ${normalizeSql("caisse")} = ${normalizeSql("cp.numcaisse")}
            AND h.date_debut_livraison::date = cp.datedeb::date
            AND h.date_fin_livraison::date = cp.datefin::date
        ) AS deja_signee

      FROM caisse_piluliers cp
      WHERE TRIM(cp.codepharm) = TRIM($1)
        AND ${normalizeSql("cp.numcaisse")} = $2
        AND cp.datefin::date >= CURRENT_DATE
      ORDER BY cp.id ASC
      `,
      [codepharm, cleanNumCaisse]
    );

    res.status(200).json(result.rows);
  } catch (error) {
    console.error("Erreur caisse :", error);
    res.status(500).json({ error: error.message });
  }
};

// Route correcte : chercher une caisse par résidence + numéro caisse
exports.getCaisseByResidence = async (req, res) => {
  try {
    const { codeResid, numcaisse } = req.params;
    const codepharm = getCodePharm(req);

    const cleanNumCaisse = normalizeCaisseCode(numcaisse);

    if (!codepharm) {
      return res.status(401).json({
        error: "Code pharmacie introuvable dans le token",
      });
    }

    const result = await pool.query(
      `
      SELECT 
        cp.codepharm,
        cp.coderesid,
        cp.nomresid,
        cp.codesecteur,
        cp.nomsecteur,
        cp.numcaisse,
        cp.codepatient,
        cp.nompatient,
        TO_CHAR(cp.datedeb::date, 'YYYY-MM-DD') AS datedeb,
        TO_CHAR(cp.datefin::date, 'YYYY-MM-DD') AS datefin,
        cp.nbpilulier,

        EXISTS (
          SELECT 1
          FROM historique_livraison h,
          regexp_split_to_table(h.numcaisse, ',') AS caisse
          WHERE h.statut = 'SIGNE'
            AND TRIM(h.codepharm) = TRIM(cp.codepharm)
            AND TRIM(h.code_resid) = TRIM(cp.coderesid)
            AND ${normalizeSql("caisse")} = ${normalizeSql("cp.numcaisse")}
            AND h.date_debut_livraison::date = cp.datedeb::date
            AND h.date_fin_livraison::date = cp.datefin::date
        ) AS deja_signee

      FROM caisse_piluliers cp
      WHERE TRIM(cp.codepharm) = TRIM($1)
        AND ${normalizeSql("cp.numcaisse")} = $2
        AND TRIM(cp.coderesid) = TRIM($3)
        AND cp.datefin::date >= CURRENT_DATE
      ORDER BY cp.id ASC
      `,
      [codepharm, cleanNumCaisse, codeResid]
    );

    res.status(200).json(result.rows);
  } catch (error) {
    console.error("Erreur caisse résidence :", error);
    res.status(500).json({ error: error.message });
  }
};