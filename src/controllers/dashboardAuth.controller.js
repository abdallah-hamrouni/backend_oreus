const bcrypt = require("bcrypt")
const jwt = require("jsonwebtoken");
const pool = require("../../db");
const nodemailer = require("nodemailer");

function generateDashboardToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
}

function createMailTransporter() {
  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.MAIL_USER,
      pass: process.env.MAIL_PASS,
    },
  });
}

/**
 * LOGIN DASHBOARD
 * Une seule table utilisée : users
 * role = PHARMACIEN ou RESIDENCE ou ADMIN
 */
exports.loginDashboard = async (req, res) => {
  try {
    const { email, password } = req.body;

    console.log("======== DASHBOARD LOGIN START ========");
    console.log("BODY DASHBOARD LOGIN =", req.body);
    console.log("EMAIL REÇU =", email);
    console.log("PASSWORD REÇU ?", password ? "OUI" : "NON");

    if (!email || !password) {
      return res.status(400).json({
        message: "Email et mot de passe obligatoires",
      });
    }

    const userResult = await pool.query(
      `
      SELECT
        u.*,
        p.nompharm,
        o.nom AS nom_residence,
        o.adr1resid,
        o.adr2resid,
        o.cpresid,
        o.villeresid
      FROM users u
      LEFT JOIN pharmacie p
        ON TRIM(p.codepharm) = TRIM(u.codepharm)
      LEFT JOIN organisation o
        ON TRIM(o.code_resid) = TRIM(u.code_resid)
      WHERE LOWER(TRIM(u.email)) = LOWER(TRIM($1))
      LIMIT 1
      `,
      [email]
    );

    console.log("USER FOUND =", userResult.rows.length);

    if (userResult.rows.length === 0) {
      return res.status(401).json({
        message: "Email ou mot de passe incorrect",
      });
    }

    const user = userResult.rows[0];

    console.log("DASHBOARD USER =", {
      id: user.id,
      email: user.email,
      role: user.role,
      statut: user.statut,
      is_active: user.is_active,
      codepharm: user.codepharm,
      code_resid: user.code_resid,
      hasPasswordHash: !!user.password_hash,
      hashStart: user.password_hash?.substring(0, 10),
    });

    const isValid = await bcrypt.compare(password.trim(), user.password_hash);

    console.log("PASSWORD OK =", isValid);

    if (!isValid) {
      return res.status(401).json({
        message: "Email ou mot de passe incorrect",
      });
    }

    if (Number(user.statut) !== 1) {
      return res.status(403).json({
        message: "Votre compte est en attente de validation par l'administrateur.",
      });
    }

    if (user.is_active === false) {
      return res.status(403).json({
        message: "Votre compte est désactivé.",
      });
    }

    const role = String(user.role || "").toUpperCase();

    if (!["PHARMACIEN", "RESIDENCE", "ADMIN"].includes(role)) {
      return res.status(403).json({
        message: "Rôle utilisateur invalide",
      });
    }

    /**
     * CAS PHARMACIEN
     */
    if (role === "PHARMACIEN") {
      const residencesResult = await pool.query(
        `
        SELECT DISTINCT
          o.id,
          o.code_resid,
          o.nom AS nom_residence,
          o.codepharm,
          o.adr1resid,
          o.adr2resid,
          o.cpresid,
          o.villeresid
        FROM organisation o
        WHERE TRIM(o.codepharm) = TRIM($1)
        ORDER BY o.nom
        `,
        [user.codepharm]
      );

      const token = generateDashboardToken({
        id: user.id,
        email: user.email,
        codepharm: user.codepharm,
        code_resid: null,
        role: "PHARMACIEN",
        source: "users",
      });

      console.log("LOGIN PHARMACIEN OK =", user.email);
      console.log("======== DASHBOARD LOGIN END ========");

      return res.status(200).json({
        message: "Connexion pharmacien réussie",
        token,
        user: {
          id: user.id,
          nom: user.nom,
          prenom: user.prenom,
          telephone: user.telephone,
          email: user.email,
          codepharm: user.codepharm,
          code_resid: null,
          nompharm: user.nompharm,
          role: "PHARMACIEN",
        },
        residences: residencesResult.rows,
      });
    }

    /**
     * CAS RESIDENCE
     */
    if (role === "RESIDENCE") {
      const pharmaciesResult = await pool.query(
        `
        SELECT DISTINCT
          p.codepharm,
          p.nompharm,
          o.code_resid,
          o.nom AS nom_residence,
          o.adr1resid,
          o.adr2resid,
          o.cpresid,
          o.villeresid
        FROM organisation o
        JOIN pharmacie p
          ON TRIM(p.codepharm) = TRIM(o.codepharm)
        WHERE TRIM(o.code_resid) = TRIM($1)
        ORDER BY p.nompharm
        `,
        [user.code_resid]
      );

      const token = generateDashboardToken({
        id: user.id,
        email: user.email,
        codepharm: user.codepharm,
        code_resid: user.code_resid,
        role: "RESIDENCE",
        source: "users",
      });

      console.log("LOGIN RESIDENCE OK =", user.email);
      console.log("======== DASHBOARD LOGIN END ========");

      return res.status(200).json({
        message: "Connexion résidence réussie",
        token,
        user: {
          id: user.id,
          nom: user.nom,
          prenom: user.prenom,
          telephone: user.telephone,
          email: user.email,
          codepharm: user.codepharm,
          code_resid: user.code_resid,
          nom_residence:
            pharmaciesResult.rows[0]?.nom_residence ||
            user.nom_residence ||
            user.nom,
          adresse: pharmaciesResult.rows[0]?.adr1resid || user.adr1resid || "",
          adresse2: pharmaciesResult.rows[0]?.adr2resid || user.adr2resid || "",
          code_postal: pharmaciesResult.rows[0]?.cpresid || user.cpresid || "",
          ville: pharmaciesResult.rows[0]?.villeresid || user.villeresid || "",
          role: "RESIDENCE",
        },
        pharmacies: pharmaciesResult.rows,
      });
    }

    /**
     * CAS ADMIN
     */
    if (role === "ADMIN") {
      const token = generateDashboardToken({
        id: user.id,
        email: user.email,
        role: "ADMIN",
        source: "users",
      });

      console.log("LOGIN ADMIN OK =", user.email);
      console.log("======== DASHBOARD LOGIN END ========");

      return res.status(200).json({
        message: "Connexion administrateur réussie",
        token,
        user: {
          id: user.id,
          nom: user.nom,
          prenom: user.prenom,
          telephone: user.telephone,
          email: user.email,
          role: "ADMIN",
        },
      });
    }

    return res.status(403).json({
      message: "Rôle utilisateur non autorisé",
    });
  } catch (err) {
    console.error("ERREUR LOGIN DASHBOARD :", err);
    console.log("======== DASHBOARD LOGIN ERROR END ========");

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};

/**
 * SIGNUP RESIDENCE DASHBOARD
 * Maintenant : insertion dans users avec role = RESIDENCE
 */
exports.signupResidenceDashboard = async (req, res) => {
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
        message: "L'email du compte doit correspondre à l'email d'activation",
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
      AND type_compte = 'RESIDENCE'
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

    const residence = await pool.query(
      `
      SELECT DISTINCT
        o.code_resid,
        o.nom AS nom_residence,
        o.codepharm,
        o.adr1resid,
        o.adr2resid,
        o.cpresid,
        o.villeresid
      FROM organisation o
      WHERE TRIM(o.code_resid) = TRIM($1)
      LIMIT 1
      `,
      [activation.code_resid]
    );

    if (residence.rows.length === 0) {
      return res.status(404).json({
        message: "Résidence associée introuvable",
      });
    }

    const residenceData = residence.rows[0];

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
        is_active,
        created_at
      )
      VALUES ($1, $2, $3, $4, $5, 'RESIDENCE', $6, $7, 0, TRUE, NOW())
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
        telephone ? telephone.trim() : null,
        email.trim(),
        hashedPassword,
        residenceData.codepharm,
        activation.code_resid,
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
        "Compte résidence créé avec succès. Il est en attente de validation par l'administrateur.",
      user: result.rows[0],
      residence: residenceData,
    });
  } catch (err) {
    console.error("ERREUR SIGNUP RESIDENCE DASHBOARD :", err);

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};

/**
 * Récupérer les pharmacies liées à une résidence
 */
exports.getPharmaciesByResidence = async (req, res) => {
  try {
    const { code_resid } = req.params;

    if (!code_resid) {
      return res.status(400).json({
        message: "Code résidence obligatoire",
      });
    }

    const result = await pool.query(
      `
      SELECT DISTINCT
        p.codepharm,
        p.nompharm,
        o.code_resid,
        o.nom AS nom_residence,
        o.adr1resid,
        o.adr2resid,
        o.cpresid,
        o.villeresid
      FROM organisation o
      JOIN pharmacie p
        ON TRIM(p.codepharm) = TRIM(o.codepharm)
      WHERE TRIM(o.code_resid) = TRIM($1)
      ORDER BY p.nompharm
      `,
      [code_resid]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Aucune pharmacie trouvée pour cette résidence",
      });
    }

    return res.status(200).json(result.rows);
  } catch (err) {
    console.error("Erreur pharmacies liées à la résidence :", err);

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};

/**
 * MOT DE PASSE OUBLIÉ DASHBOARD
 * Une seule table utilisée : users
 */
exports.forgotPasswordDashboard = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email || !email.trim()) {
      return res.status(400).json({
        message: "Email obligatoire",
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    const accountResult = await pool.query(
      `
      SELECT id, email, nom, prenom, role
      FROM users
      WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))
      AND is_active = TRUE
      LIMIT 1
      `,
      [cleanEmail]
    );

    if (accountResult.rows.length === 0) {
      return res.status(404).json({
        message: "Aucun compte dashboard trouvé avec cet email",
      });
    }

    const account = accountResult.rows[0];

    const token = jwt.sign(
      {
        id: account.id,
        email: account.email,
        source: "users",
        role: account.role,
        type: "DASHBOARD_RESET_PASSWORD",
      },
      process.env.JWT_SECRET,
      { expiresIn: "30m" }
    );

    const baseUrl = process.env.APP_BASE_URL || "http://localhost:3000";

    const resetLink = `${baseUrl}/api/dashboard-auth/reset-password-page/${token}`;

    const transporter = createMailTransporter();

    await transporter.sendMail({
      from: `"OREUS" <${process.env.MAIL_USER}>`,
      to: account.email,
      subject: "Réinitialisation de votre mot de passe OREUS",
      html: `
        <div style="font-family: Arial, sans-serif; background:#f5fafa; padding:30px;">
          <div style="max-width:560px; margin:auto; background:white; border-radius:18px; padding:26px; border:1px solid #dce8eb;">
            <h2 style="color:#30302f; margin-top:0;">Réinitialisation du mot de passe</h2>

            <p style="color:#6f7d80; line-height:1.6;">
              Bonjour ${account.prenom || ""} ${account.nom || ""},
            </p>

            <p style="color:#6f7d80; line-height:1.6;">
              Vous avez demandé la réinitialisation du mot de passe de votre compte dashboard OREUS.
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
      message: "Un lien de réinitialisation a été envoyé à votre email.",
    });
  } catch (err) {
    console.error("ERREUR FORGOT PASSWORD DASHBOARD :", err);

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};

/**
 * PAGE HTML DE RÉINITIALISATION DASHBOARD
 */
exports.showDashboardResetPasswordPage = (req, res) => {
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
          box-shadow: 0 24px 70px rgba(48,48,47,.14);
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
          letter-spacing: .12em;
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
        <span class="badge">OREUS dashboard</span>

        <h2>Nouveau mot de passe</h2>

        <p>
          Saisissez votre nouveau mot de passe pour accéder de nouveau à votre espace dashboard.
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
            const res = await fetch("/api/dashboard-auth/reset-password", {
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
            message.innerText = data.message || data.error || "Réponse inconnue";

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

/**
 * RÉINITIALISATION MOT DE PASSE DASHBOARD
 * Une seule table utilisée : users
 */
exports.resetPasswordDashboard = async (req, res) => {
  try {
    const { token, newPassword, confirmPassword } = req.body;

    if (!token || !newPassword || !confirmPassword) {
      return res.status(400).json({
        message: "Champs manquants",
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
      decoded.type !== "DASHBOARD_RESET_PASSWORD" ||
      decoded.source !== "users"
    ) {
      return res.status(401).json({
        message: "Token invalide",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    console.log("RESET TOKEN DATA =", {
      id: decoded.id,
      email: decoded.email,
      source: decoded.source,
      role: decoded.role,
    });

    const updateResult = await pool.query(
      `
      UPDATE users
      SET password_hash = $1
      WHERE id = $2
      RETURNING id, email, role
      `,
      [hashedPassword, decoded.id]
    );

    console.log("UPDATE USERS RESULT =", updateResult.rows);

    if (updateResult.rows.length === 0) {
      return res.status(404).json({
        message: "Compte introuvable",
      });
    }

    return res.status(200).json({
      message:
        "Mot de passe réinitialisé avec succès. Vous pouvez vous connecter.",
    });
  } catch (err) {
    console.error("ERREUR RESET PASSWORD DASHBOARD :", err);

    return res.status(500).json({
      message: "Erreur serveur",
      error: err.message,
    });
  }
};