const express = require("express");
const router = express.Router();

const authMiddleware = require("../middlewares/auth.middleware");
const secteurController = require("../controllers/secteur.controller");

router.get("/stats/:codeResid", authMiddleware, secteurController.getStatsSecteurs);
router.get(
  "/stats-globales/:codeResid",
  authMiddleware,
  secteurController.getStatsGlobalesResidence
);

module.exports = router;