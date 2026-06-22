const express = require("express");
const router = express.Router();

const activationController = require("../controllers/activation.controller");

router.post("/check-email", (req, res, next) => {
  console.log("ROUTE POST /api/activation/check-email appelée");
  console.log("BODY =", req.body);
  next();
}, activationController.checkActivationEmail);

module.exports = router;