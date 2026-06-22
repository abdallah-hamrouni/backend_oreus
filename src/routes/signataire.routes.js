const express = require("express");
const router = express.Router();

const authMiddleware = require("../middlewares/auth.middleware");
const signataireController = require("../controllers/signataire.controller");

router.get("/:codeResid", authMiddleware, signataireController.getSignataires);
router.delete("/:id", authMiddleware, signataireController.deleteSignataire);

module.exports = router;