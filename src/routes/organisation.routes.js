const express = require("express");
const router = express.Router();

const authMiddleware = require("../middlewares/auth.middleware");
const organisationController = require("../controllers/organisation.controller");

router.get("/", authMiddleware, organisationController.getOrganisations);

module.exports = router;