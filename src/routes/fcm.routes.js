const express = require("express");
const router = express.Router();

const authMiddleware = require("../middlewares/auth.middleware");
const fcmController = require("../controllers/fcm.controller");

router.post("/token", authMiddleware, fcmController.saveFcmToken);

router.patch(
  "/preferences",
  authMiddleware,
  fcmController.updateNotificationPreference
);

module.exports = router;