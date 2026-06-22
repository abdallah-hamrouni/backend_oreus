const pool = require("../../db");
const admin = require("../config/firebase");

exports.envoyerNotificationsLivraisonsDuJour = async () => {
  try {
    const result = await pool.query(
      `
      WITH caisses_a_notifier AS (
        SELECT
          TRIM(cp.codepharm) AS codepharm,
          TRIM(cp.coderesid) AS code_resid,
          cp.nomresid,
          TRIM(cp.codesecteur) AS codesecteur,
          cp.nomsecteur,
          cp.datedeb::date AS date_livraison,
          cp.datefin::date AS date_fin_livraison,

          CASE
            WHEN CURRENT_DATE = cp.datedeb::date - INTERVAL '1 day'
              THEN 'demain'

            WHEN CURRENT_DATE = cp.datedeb::date
              THEN 'aujourdhui'

            WHEN CURRENT_DATE > cp.datedeb::date
              AND CURRENT_DATE <= cp.datefin::date
              THEN 'en_cours'
          END AS periode_notification,

          COUNT(
            DISTINCT TRIM(cp.numcaisse) || '-' || cp.datedeb::date || '-' || cp.datefin::date
          ) AS total_caisses

        FROM caisse_piluliers cp

        WHERE CURRENT_DATE BETWEEN cp.datedeb::date - INTERVAL '1 day'
        AND cp.datefin::date

        AND NOT EXISTS (
          SELECT 1
          FROM historique_livraison h,
          regexp_split_to_table(h.numcaisse, ',') AS caisse_signee
          WHERE h.statut = 'SIGNE'
          AND TRIM(h.codepharm) = TRIM(cp.codepharm)
          AND TRIM(h.code_resid) = TRIM(cp.coderesid)
          AND TRIM(caisse_signee) = TRIM(cp.numcaisse)
          AND h.date_debut_livraison::date = cp.datedeb::date
          AND h.date_fin_livraison::date = cp.datefin::date
        )

        GROUP BY
          TRIM(cp.codepharm),
          TRIM(cp.coderesid),
          cp.nomresid,
          TRIM(cp.codesecteur),
          cp.nomsecteur,
          cp.datedeb::date,
          cp.datefin::date
      ),

      destinataires AS (
        SELECT DISTINCT
          u.id AS user_id,
          uft.token,
          uft.notifications_enabled,
          can.codepharm,
          can.code_resid,
          can.nomresid,
          can.codesecteur,
          can.nomsecteur,
          can.date_livraison,
          can.date_fin_livraison,
          can.periode_notification,
          can.total_caisses
        FROM caisses_a_notifier can

        JOIN organisation o
          ON TRIM(o.code_resid) = TRIM(can.code_resid)
          AND TRIM(o.codepharm) = TRIM(can.codepharm)

        JOIN users u
          ON TRIM(u.codepharm) = TRIM(o.codepharm)

        JOIN user_fcm_tokens uft
          ON uft.user_id = u.id
          AND uft.notifications_enabled = TRUE
      )

      SELECT *
      FROM destinataires
      WHERE token IS NOT NULL
      AND notifications_enabled = TRUE
      AND total_caisses > 0
      AND periode_notification IS NOT NULL
      `
    );

    console.log("DESTINATAIRES TROUVÉS =", result.rows.length);

    if (result.rows.length === 0) {
      console.log("Aucune caisse non livrée à notifier.");
      return;
    }

    const messages = result.rows.map((row) => {
      let title = "Livraison prévue";
      let body = "";

      if (row.periode_notification === "demain") {
        title = "Livraison prévue demain";
        body = `${row.nomresid} - ${row.nomsecteur} : ${row.total_caisses} caisse(s) à livrer demain.`;
      } else if (row.periode_notification === "aujourdhui") {
        title = "Livraison prévue aujourd’hui";
        body = `${row.nomresid} - ${row.nomsecteur} : ${row.total_caisses} caisse(s) à livrer aujourd’hui.`;
      } else if (row.periode_notification === "en_cours") {
        title = "Livraison en cours";
        body = `${row.nomresid} - ${row.nomsecteur} : ${row.total_caisses} caisse(s) restent à livrer avant la fin de période.`;
      }

      return {
        token: row.token,
        notification: {
          title,
          body,
        },
        data: {
          type: "livraison_24h",
          codepharm: row.codepharm.toString(),
          code_resid: row.code_resid.toString(),
          residence: row.nomresid.toString(),
          secteur: row.nomsecteur.toString(),
          total_caisses: row.total_caisses.toString(),
          date_livraison: row.date_livraison.toString(),
          date_fin_livraison: row.date_fin_livraison.toString(),
          periode_notification: row.periode_notification.toString(),
        },
        android: {
          priority: "high",
          notification: {
            channelId: "oreus_livraison_channel",
          },
        },
      };
    });

   const response = await admin.messaging().sendEach(messages);

console.log(
  `Notifications envoyées : ${response.successCount}, échecs : ${response.failureCount}`
);

for (let index = 0; index < response.responses.length; index++) {
  const sendResult = response.responses[index];

  if (!sendResult.success) {
    const failedToken = messages[index].token;
    const errorCode = sendResult.error?.code;
    const errorMessage = sendResult.error?.message;

    console.error(
      `Erreur notification ${index + 1} :`,
      errorCode,
      errorMessage
    );

    if (
      errorCode === "messaging/registration-token-not-registered" ||
      errorCode === "messaging/invalid-registration-token" ||
      errorMessage?.includes("Requested entity was not found")
    ) {
      await pool.query(
        `
        DELETE FROM user_fcm_tokens
        WHERE token = $1
        `,
        [failedToken]
      );

      console.log("Token FCM invalide supprimé.");
    }
  }
}
  } catch (err) {
    console.error("Erreur notifications livraisons :", err);
  }
};