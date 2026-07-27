// src/controllers/mailsActivation/mailsActivationController.js

const pool = require("../../db");

exports.createMailActivation = async (req, res) => {
  try {
    const {
      email,
      type_compte,
      codepharm,
      code_resid,
    } = req.body;

    if (!email || email.toString().trim() === "") {
      return res.status(400).json({
        message: "L'email est obligatoire",
      });
    }

    if (!type_compte || type_compte.toString().trim() === "") {
      return res.status(400).json({
        message: "Le type_compte est obligatoire",
      });
    }

    const emailClean = email.toString().trim().toLowerCase();
    const typeCompteClean = type_compte.toString().trim().toUpperCase();

    if (!["PHARMACIEN", "RESIDENCE"].includes(typeCompteClean)) {
      return res.status(400).json({
        message: "type_compte doit être PHARMACIEN ou RESIDENCE",
      });
    }

    const codepharmClean =
      codepharm && codepharm.toString().trim() !== ""
        ? codepharm.toString().trim()
        : null;

    const codeResidClean =
      code_resid && code_resid.toString().trim() !== ""
        ? code_resid.toString().trim()
        : null;

    const result = await pool.query(
      `
      INSERT INTO mails_activation
      (
        email,
        type_compte,
        codepharm,
        code_resid,
        is_used,
        is_active,
        created_at,
        used_at
      )
      VALUES ($1, $2, $3, $4, false, true, NOW(), NULL)
      RETURNING *
      `,
      [
        emailClean,
        typeCompteClean,
        codepharmClean,
        codeResidClean,
      ]
    );

    return res.status(201).json({
      message: "Email d'activation ajouté avec succès",
      mail_activation: result.rows[0],
    });
  } catch (err) {
    console.error("ERREUR AJOUT MAIL ACTIVATION :", err);

    return res.status(500).json({
      message: "Erreur serveur lors de l'ajout du mail d'activation",
      error: err.message,
    });
  }
};