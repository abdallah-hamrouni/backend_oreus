// routes/pharmacie/pharmacieRoutes.js

const express = require("express");
const router = express.Router();

const pharmacieController = require("../controllers/pharmacieController");

router.post("/", pharmacieController.createPharmacie);

module.exports = router;