require("dotenv").config();
 const express = require("express");
  const cors = require("cors"); 
  const cron = require("node-cron"); 
  const pool = require("./db");


const authRoutes = require("./src/routes/auth.routes");
 const authMiddleware = require("./src/middlewares/auth.middleware");
  const caisseRoutes = require("./src/routes/caisse.routes"); 
 const signatureRoutes = require("./src/routes/signature.routes"); 
 const historiqueRoutes = require("./src/routes/historique.routes");
 const organisationRoutes = require("./src/routes/organisation.routes");
const secteurRoutes = require("./src/routes/secteur.routes"); 
 const signataireRoutes = require("./src/routes/signataire.routes"); 
const resetPasswordPageRoutes = require("./src/routes/resetPasswordPage.routes"); 
const importRoutes = require("./src/routes/import.routes"); 
const fcmRoutes = require("./src/routes/fcm.routes"); 
 const synchronisationRoutes = require("./src/routes/synchronisation.routes"); 
const dashboardAuthRoutes = require("./src/routes/dashboardAuth.routes"); 
 const activationRoutes = require("./src/routes/activation.route") ;
const AdresseOrganisationRoutes = require("./src/routes/AdresseOrganisationRoutes");
const planningRoutes = require("./src/routes/planningRoutes");
const pharmacieRoutes = require("./src/routes/pharmacieRoutes");
const typeCaisseRoutes = require("./src/routes/typeCaisseRoutes");
const userRoutes = require("./src/routes/statutuserRoutes");
const mailsActivationRoutes = require("./src/routes/mailsActivationRoutes");


const app = express();

const { 
    envoyerNotificationsLivraisonsDuJour,
 } = require("./src/services/livraisonNotification.service");

 app.use(cors()); 
 app.use(express.json({ limit: "10mb" }));

 app.get("/", (req, res) => {
     res.send("API Oreus OK");
 });

app.use("/api/auth", authRoutes);
app.use("/api/caisses", caisseRoutes); 
app.use("/api/signature", signatureRoutes); 
app.use("/api/historique", historiqueRoutes);
app.use("/api/organisations", organisationRoutes);
app.use("/api/secteurs", secteurRoutes); 
app.use("/api/signataires", signataireRoutes); 
app.use("/", resetPasswordPageRoutes); 
app.use("/api/fcm", fcmRoutes); 
app.use("/api/synchronisation", synchronisationRoutes);
app.use("/api/activation", activationRoutes); 
app.use("/api/import", importRoutes); 
app.use("/api/dashboard-auth", dashboardAuthRoutes); 
app.use("/api/AdresseOrganisations", AdresseOrganisationRoutes);
app.use("/api/planning", planningRoutes);
app.use("/api/pharmacies", pharmacieRoutes);
app.use("/api/type-caisses", typeCaisseRoutes);
app.use("/api/users", userRoutes);
app.use("/api/mails-activation", mailsActivationRoutes);

cron.schedule("0 */3 * * *", async () => { 
    console.log("TEST notifications livraisons du jour..."); 
     await envoyerNotificationsLivraisonsDuJour();
    });

app.listen(3000, "0.0.0.0", () => {
    console.log("Serveur lancé sur http://0.0.0.0:3000");
    });