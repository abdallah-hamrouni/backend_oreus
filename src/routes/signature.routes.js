const express = require("express");
const router = express.Router();

const authMiddleware = require("../middlewares/auth.middleware");
const signatureController = require("../controllers/signature.controller");

router.post("/", authMiddleware, signatureController.enregistrerSignature);
module.exports = router;