const bcrypt = require("bcrypt")
const jwt = require("jsonwebtoken");
const pool = require("../../db");
const transporter = require("../config/mailer");
const { generateJwtToken } = require("../utils/token");
/**
 * Vérifier l'email d'activation pharmacien.
 * Cet email est fourni par téléphone et existe dans la table pharmacie.
 */
exports.checkEmailActivation = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email || email.trim().isEmpty) {
      return res.status(400).json({
        message: "Email d'activation obligatoire",
      });
    }

    const result = await pool.query(
      `
      SELECT
        codepharm,
        nompharm,
        email_activation
      FROM pharmacie
      WHERE LOWER(TRIM(email_activation)) = LOWER(TRIM($1))
      LIMIT 1
      `,
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Email d'activation invalide",
      });
    }

    return res.status(200).json({
      message: "Email d'activation valide",
      pharmacie: result.rows[0],
    });
  } catch (err) {
    console.error("ERREUR CHECK EMAIL ACTIVATION :", err.message);

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};

/**
 * Signup pharmacien avec email d'activation.
 * Le compte est créé avec statut = 0.
 * Il ne peut pas se connecter tant que l'admin ne valide pas statut = 1.
 */
exports.signup = async (req, res) => {
  try {
    const {
      nom,
      prenom,
      telephone,
      email,
      emailActivation,
      password,
      confirmPassword,
    } = req.body;

    if (
      !nom ||
      !prenom ||
      !telephone ||
      !email ||
      !emailActivation ||
      !password ||
      !confirmPassword
    ) {
      return res.status(400).json({
        message: "Champs manquants",
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        message: "Mots de passe non identiques",
      });
    }

    if (email.trim().toLowerCase() !== emailActivation.trim().toLowerCase()) {
      return res.status(400).json({
        message:
          "L'email du compte doit correspondre à l'email d'activation",
      });
    }

    const existingUser = await pool.query(
      `
      SELECT id
      FROM users
      WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))
      LIMIT 1
      `,
      [email]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        message: "Email déjà utilisé",
      });
    }

    const activationResult = await pool.query(
      `
      SELECT *
      FROM mails_activation
      WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))
      AND type_compte = 'PHARMACIEN'
      AND is_active = TRUE
      LIMIT 1
      `,
      [emailActivation]
    );

    if (activationResult.rows.length === 0) {
      return res.status(400).json({
        message: "Email d'activation invalide",
      });
    }

    const activation = activationResult.rows[0];

    if (activation.is_used === true) {
      return res.status(409).json({
        message: "Cet email d'activation a déjà été utilisé",
      });
    }

    const pharmacie = await pool.query(
      `
      SELECT codepharm, nompharm
      FROM pharmacie
      WHERE TRIM(codepharm) = TRIM($1)
      LIMIT 1
      `,
      [activation.codepharm]
    );

    if (pharmacie.rows.length === 0) {
      return res.status(404).json({
        message: "Pharmacie associée introuvable",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

   const result = await pool.query(
  `
  INSERT INTO users (
    nom,
    prenom,
    telephone,
    email,
    password_hash,
    role,
    codepharm,
    code_resid,
    statut,
    is_active
  )
  VALUES ($1, $2, $3, $4, $5, 'PHARMACIEN', $6, NULL, 0, TRUE)
  RETURNING
    id,
    nom,
    prenom,
    telephone,
    email,
    role,
    codepharm,
    code_resid,
    statut,
    is_active
  `,
  [
    nom.trim(),
    prenom.trim(),
    telephone.trim(),
    email.trim(),
    hashedPassword,
    activation.codepharm,
  ]
);

    await pool.query(
      `
      UPDATE mails_activation
      SET is_used = TRUE,
          used_at = NOW()
      WHERE id = $1
      `,
      [activation.id]
    );

    return res.status(201).json({
      message:
        "Compte pharmacien créé avec succès. Il est en attente de validation par l'administrateur.",
      user: result.rows[0],
      pharmacie: pharmacie.rows[0],
    });
  } catch (err) {
    console.error("ERREUR SIGNUP PHARMACIEN :", err);

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};

/**
 * Login mobile pharmacien.
 * Si statut = 0, connexion refusée.
 */
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    console.log("BODY LOGIN =", req.body);

    if (!email || !password) {
      return res.status(400).json({
        message: "Email et mot de passe obligatoires",
      });
    }

    const result = await pool.query(
      `
      SELECT 
        u.*,
        COALESCE(p.mode_avance, false) AS mode_avance
      FROM users u
      LEFT JOIN pharmacie p
        ON TRIM(u.codepharm) = TRIM(p.codepharm)
      WHERE LOWER(TRIM(u.email)) = LOWER(TRIM($1))
      LIMIT 1
      `,
      [email]
    );

    console.log("USER FOUND =", {
      found: result.rows.length > 0,
      email: email.trim(),
    });

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: "Email ou mot de passe incorrect",
      });
    }

    const user = result.rows[0];

    if (user.role !== "PHARMACIEN") {
      return res.status(403).json({
        message: "Accès réservé aux pharmaciens",
      });
    }

    const isValid = await bcrypt.compare(password.trim(), user.password_hash);

    console.log("LOGIN BACKEND TEST =", {
      email: email.trim(),
      userId: user.id,
      role: user.role,
      statut: user.statut,
      mode_avance: user.mode_avance,
      passwordOk: isValid,
      hashStart: user.password_hash?.substring(0, 10),
    });

    if (!isValid) {
      return res.status(401).json({
        message: "Email ou mot de passe incorrect",
      });
    }

    if (Number(user.statut) !== 1) {
      return res.status(403).json({
        message:
          "Votre compte est en attente de validation par l'administrateur.",
      });
    }

    const token = generateJwtToken(user);

    return res.status(200).json({
      message: "Connexion réussie",
      token,
      user: {
        id: user.id,
        nom: user.nom,
        prenom: user.prenom,
        telephone: user.telephone,
        email: user.email,
        role: user.role,
        codepharm: user.codepharm,
        code_resid: user.code_resid,
        statut: user.statut,
        mode_avance: user.mode_avance,
      },
    });
  } catch (err) {
    console.error("ERREUR LOGIN :", err.message);

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};

exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email || !email.trim()) {
      return res.status(400).json({
        message: "Email obligatoire",
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    const userResult = await pool.query(
      `
     SELECT id, nom, prenom, email, role
FROM users
WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))
AND role = 'PHARMACIEN'
LIMIT 1
      `,
      [cleanEmail]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        message: "Aucun compte pharmacien trouvé avec cet email",
      });
    }

    const user = userResult.rows[0];

    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        source: "users",
        role: "PHARMACIEN",
        type: "MOBILE_RESET_PASSWORD",
      },
      process.env.JWT_SECRET,
      { expiresIn: "30m" }
    );

    const baseUrl = process.env.APP_BASE_URL || "http://192.168.31.41:3000";
    const resetLink = `${baseUrl}/reset-password/${token}`;

    await transporter.sendMail({
      from: `"OREUS" <${process.env.MAIL_USER}>`,
      to: user.email,
      subject: "Réinitialisation de votre mot de passe OREUS",
      html: `
        <div style="font-family: Arial, sans-serif; background:#f5fafa; padding:30px;">
          <div style="max-width:560px; margin:auto; background:white; border-radius:18px; padding:26px; border:1px solid #dce8eb;">
            <h2 style="color:#30302f; margin-top:0;">Réinitialisation du mot de passe</h2>

            <p style="color:#6f7d80; line-height:1.6;">
              Bonjour ${user.prenom || ""} ${user.nom || ""},
            </p>

            <p style="color:#6f7d80; line-height:1.6;">
              Vous avez demandé la réinitialisation du mot de passe de votre compte pharmacien OREUS.
            </p>

            <p style="margin:28px 0;">
              <a href="${resetLink}" style="background:#30302f; color:white; padding:13px 20px; border-radius:12px; text-decoration:none; font-weight:bold;">
                Réinitialiser mon mot de passe
              </a>
            </p>

            <p style="color:#6f7d80; font-size:13px;">
              Ce lien expire dans 30 minutes.
            </p>
          </div>
        </div>
      `,
    });

    return res.status(200).json({
      message: "Email de réinitialisation envoyé",
    });
  } catch (err) {
    console.error("ERREUR FORGOT PASSWORD MOBILE :", err);

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};
exports.showResetPasswordPage = (req, res) => {
  const { token } = req.params;

  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <title>Réinitialisation OREUS</title>
      <style>
        * {
          box-sizing: border-box;
        }

        body {
          margin: 0;
          font-family: Arial, sans-serif;
          background: linear-gradient(135deg, #f5fafa, #e8f7fa);
          min-height: 100vh;
          display: flex;
          justify-content: center;
          align-items: center;
          padding: 20px;
        }

        .card {
          width: 100%;
          max-width: 420px;
          background: white;
          padding: 32px;
          border-radius: 24px;
          box-shadow: 0 24px 70px rgba(48, 48, 47, 0.14);
          border: 1px solid #dce8eb;
        }

        .badge {
          display: inline-block;
          background: #ebf8fb;
          color: #4a9caf;
          padding: 7px 12px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          margin-bottom: 14px;
        }

        h2 {
          margin: 0 0 8px;
          color: #30302f;
          font-size: 26px;
        }

        p {
          color: #6f7d80;
          font-size: 14px;
          line-height: 1.6;
        }

        input {
          width: 100%;
          padding: 14px;
          margin-top: 12px;
          border-radius: 14px;
          border: 1px solid #dce8eb;
          background: #f7fbfb;
          outline: none;
          font-size: 14px;
        }

        input:focus {
          border-color: #7cbccc;
        }

        button {
          width: 100%;
          padding: 14px;
          margin-top: 18px;
          border-radius: 14px;
          border: none;
          background: #30302f;
          color: white;
          font-weight: 800;
          cursor: pointer;
        }

        button:hover {
          background: #4a9caf;
        }

        #message {
          margin-top: 16px;
          font-weight: 700;
          color: #30302f;
        }
      </style>
    </head>

    <body>
      <div class="card">
        <span class="badge">OREUS PHARMACIEN</span>

        <h2>Nouveau mot de passe</h2>

        <p>
          Saisissez votre nouveau mot de passe pour accéder de nouveau à votre compte pharmacien.
        </p>

        <input id="password" type="password" placeholder="Nouveau mot de passe" />
        <input id="confirmPassword" type="password" placeholder="Confirmer le mot de passe" />

        <button onclick="resetPassword()">Réinitialiser</button>

        <p id="message"></p>
      </div>

      <script>
        async function resetPassword() {
          const newPassword = document.getElementById("password").value;
          const confirmPassword = document.getElementById("confirmPassword").value;
          const message = document.getElementById("message");

          message.innerText = "Traitement en cours...";

          try {
            const res = await fetch("/api/auth/reset-password", {
              method: "POST",
              headers: {
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                token: "${token}",
                newPassword,
                confirmPassword
              })
            });

            const data = await res.json();

            message.innerText =
              data.message || data.error || "Réponse inconnue";

            if (res.ok) {
              message.style.color = "#12915f";
            } else {
              message.style.color = "#c62828";
            }
          } catch (e) {
            message.innerText = "Erreur réseau";
            message.style.color = "#c62828";
          }
        }
      </script>
    </body>
    </html>
  `);
};
exports.resetPassword = async (req, res) => {
  try {
    const { token, newPassword, confirmPassword } = req.body;

    if (!token || !newPassword || !confirmPassword) {
      return res.status(400).json({
        message: "Tous les champs sont obligatoires",
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        message: "Les mots de passe ne correspondent pas",
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        message: "Le mot de passe doit contenir au moins 6 caractères",
      });
    }

    let decoded;

    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return res.status(401).json({
        message: "Lien invalide ou expiré",
      });
    }

    if (
      decoded.type !== "MOBILE_RESET_PASSWORD" ||
      decoded.source !== "users" ||
      decoded.role !== "PHARMACIEN"
    ) {
      return res.status(401).json({
        message: "Token invalide",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    const updateResult = await pool.query(
      `
     UPDATE users
SET password_hash = $1
WHERE id = $2
AND role = 'PHARMACIEN'
RETURNING id, email
      `,
      [hashedPassword, decoded.id]
    );

    if (updateResult.rows.length === 0) {
      return res.status(404).json({
        message: "Compte pharmacien introuvable",
      });
    }

    return res.status(200).json({
      message: "Mot de passe réinitialisé avec succès",
    });
  } catch (err) {
    console.error("ERREUR RESET PASSWORD MOBILE :", err);

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};

/**
 * Ancienne vérification par code pharmacie.
 * Tu peux la garder pour compatibilité mobile ancienne version.
 */
exports.checkCodeSociete = async (req, res) => {
  try {
    const { code } = req.params;

    const result = await pool.query(
      `
      SELECT codepharm, nompharm
      FROM pharmacie
      WHERE TRIM(codepharm) = TRIM($1)
      LIMIT 1
      `,
      [code]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Code pharmacie invalide",
      });
    }

    return res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error("Erreur check code pharmacie :", err.message);

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};