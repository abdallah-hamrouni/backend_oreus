const pool = require("../../db");

exports.saveFcmToken = async (req, res) => {
   try {
    console.log("SAVE FCM TOKEN APPELÉ");
    console.log("BODY =", req.body);
    console.log("USER =", req.user);

    const { token, notifications_enabled } = req.body;

    if (!token) {
      return res.status(400).json({
        error: "Token FCM manquant",
      });
    }

    const enabled =
      typeof notifications_enabled === "boolean"
        ? notifications_enabled
        : true;

    await pool.query(
      `
      INSERT INTO user_fcm_tokens (
        user_id,
        token,
        notifications_enabled,
        created_at,
        updated_at
      )
      VALUES ($1, $2, $3, NOW(), NOW())
      ON CONFLICT (user_id)
      DO UPDATE SET
        token = EXCLUDED.token,
        notifications_enabled = EXCLUDED.notifications_enabled,
        updated_at = NOW()
      `,
      [req.user.id, token, enabled]
    );

    res.status(200).json({
      message: "Token FCM enregistré avec succès",
    });
  } catch (err) {
    console.error("Erreur token FCM :", err);
    res.status(500).json({ error: err.message });
  }
};

exports.updateNotificationPreference = async (req, res) => {
  try {
    const { enabled } = req.body;

    if (typeof enabled !== "boolean") {
      return res.status(400).json({
        error: "Le champ enabled doit être un booléen",
      });
    }

    await pool.query(
      `
      UPDATE user_fcm_tokens
      SET notifications_enabled = $1,
          updated_at = CURRENT_TIMESTAMP
      WHERE user_id = $2
      `,
      [enabled, req.user.id]
    );

    res.status(200).json({
      message: enabled
        ? "Notifications activées"
        : "Notifications désactivées",
    });
  } catch (err) {
    console.error("Erreur préférence notification :", err);
    res.status(500).json({ error: err.message });
  }
};