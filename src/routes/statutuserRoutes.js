// routes/userRoutes.js

const express = require("express");
const router = express.Router();

const {
  updateUserStatut,
} = require("../controllers/statutuserCcontroller");

router.patch("/statut", updateUserStatut);

module.exports = router;