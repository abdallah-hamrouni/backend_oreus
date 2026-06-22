const express = require("express");
const router = express.Router();

const authMiddleware = require("../middlewares/auth.middleware");
const caisseController = require("../controllers/caisse.controller");

// 1. Route précise : chercher une caisse dans une résidence précise
router.get(
  "/residence/:codeResid/caisse/:numcaisse",
  authMiddleware,
  caisseController.getCaisseByResidence
);

// 2. Total des caisses d’une résidence
router.get(
  "/total/:codeResid",
  authMiddleware,
  caisseController.getTotalCaissesResidence
);

// 3. Liste des caisses d’une résidence
router.get(
  "/residence/:codeResid",
  authMiddleware,
  caisseController.getCaissesResidence
);

// 4. Route générale à mettre toujours à la fin
router.get(
  "/:numcaisse",
  authMiddleware,
  caisseController.getCaisseByNum
);

module.exports = router;