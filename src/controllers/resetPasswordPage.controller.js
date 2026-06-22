exports.showResetPasswordPage = (req, res) => {
  const { token } = req.params;

  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <title>Réinitialisation</title>
      <style>
        body {
          font-family: Arial;
          background: #f4f6f8;
          display: flex;
          justify-content: center;
          align-items: center;
          height: 100vh;
        }

        .card {
          background: white;
          padding: 30px;
          border-radius: 12px;
          width: 360px;
          box-shadow: 0 8px 25px rgba(0,0,0,.1);
        }

        input, button {
          width: 100%;
          padding: 12px;
          margin-top: 12px;
          border-radius: 8px;
          border: 1px solid #ccc;
          box-sizing: border-box;
        }

        button {
          background: #00796b;
          color: white;
          font-weight: bold;
          cursor: pointer;
        }

        #message {
          margin-top: 15px;
          font-weight: bold;
        }
      </style>
    </head>

    <body>
      <div class="card">
        <h2>Nouveau mot de passe</h2>

        <input id="password" type="password" placeholder="Nouveau mot de passe" />
        <input id="confirmPassword" type="password" placeholder="Confirmer le mot de passe" />

        <button onclick="resetPassword()">Réinitialiser</button>

        <p id="message"></p>
      </div>

      <script>
        async function resetPassword() {
          const newPassword = document.getElementById("password").value;
          const confirmPassword = document.getElementById("confirmPassword").value;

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
          document.getElementById("message").innerText = data.message || data.error;
        }
      </script>
    </body>
    </html>
  `);
};