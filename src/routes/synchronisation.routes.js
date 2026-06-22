const express = require("express");
const router = express.Router();

const authMiddleware = require("../middlewares/auth.middleware");
const synchronisationController = require("../controllers/synchronisation.controller");

router.get("/", authMiddleware, synchronisationController.synchroniserMobile);

module.exports = router;