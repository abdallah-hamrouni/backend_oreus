const express = require("express");
const router = express.Router();

const {
  importOrganisations,
} = require("../controllers/AdresseOrganisationController");

router.post("/import", importOrganisations);

module.exports = router;