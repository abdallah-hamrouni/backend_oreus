const express = require("express");
const router = express.Router();

const planningController = require("../controllers/planningController");
const authMiddleware = require("../middlewares/auth.middleware");

// GET /api/planning/jour?date=2026-07-01
router.get("/jour", authMiddleware, planningController.getPlanningJour);

module.exports = router;