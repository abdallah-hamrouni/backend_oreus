const express = require("express");
const router = express.Router();

const importController = require("../controllers/import.controller");

// Import sans token
router.post("/caisses", importController.importerCaisses);

module.exports = router;