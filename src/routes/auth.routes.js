const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");

router.post("/signup", authController.signup);
router.post("/login", authController.login);

// router.post(
//   "/check-email-activation",
//   authController.checkEmailActivation
// );

router.post("/forgot-password", authController.forgotPassword);
router.post("/reset-password", authController.resetPassword);
router.get("/check-code/:code", authController.checkCodeSociete);

module.exports = router;    