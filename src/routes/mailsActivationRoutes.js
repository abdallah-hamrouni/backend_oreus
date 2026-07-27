// src/routes/mailsActivationRoutes.js

const express = require("express");
const router = express.Router();

const {
  createMailActivation,
} = require("../controllers/mailsActivationController");

router.post("/", createMailActivation);

module.exports = router;