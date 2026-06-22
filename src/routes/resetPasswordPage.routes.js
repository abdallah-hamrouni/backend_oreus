const express = require("express");
const router = express.Router();
const authController = require("../controllers/auth.controller");

const resetPasswordPageController = require("../controllers/resetPasswordPage.controller");

router.get("/reset-password/:token", authController.showResetPasswordPage);

module.exports = router;