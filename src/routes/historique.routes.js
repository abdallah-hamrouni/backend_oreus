const express = require("express");
const router = express.Router();

const authMiddleware = require("../middlewares/auth.middleware");
const historiqueController = require("../controllers/historique.controller");

router.get("/", authMiddleware, historiqueController.getHistorique);
router.get(
  "/residence",
  authMiddleware,
  historiqueController.getHistoriqueResidence
);

router.get(
  "/residence/:id/pdf",
  authMiddleware,
  historiqueController.getHistoriquePdfDetailsResidence
);

router.get(
  "/:id/pdf",
  authMiddleware,
  historiqueController.getHistoriquePdfDetails
);

module.exports = router;