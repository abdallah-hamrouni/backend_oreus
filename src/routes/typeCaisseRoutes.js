// routes/typeCaisse/typeCaisseRoutes.js

const express = require("express");
const router = express.Router();

const typeCaisseController = require("../controllers/typeCaisseController");

router.post("/", typeCaisseController.createTypeCaisse);

module.exports = router;