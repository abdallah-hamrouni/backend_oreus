const express = require("express");
const router = express.Router();

const dashboardAuthController = require("../controllers/dashboardAuth.controller");

router.post("/login", dashboardAuthController.loginDashboard);

router.post(
  "/signup-residence",
  dashboardAuthController.signupResidenceDashboard
);
router.post(
  "/forgot-password",
  dashboardAuthController.forgotPasswordDashboard
);

router.get(
  "/reset-password-page/:token",
  dashboardAuthController.showDashboardResetPasswordPage
);

router.post(
  "/reset-password",
  dashboardAuthController.resetPasswordDashboard
);

module.exports = router;