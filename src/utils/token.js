const jwt = require("jsonwebtoken");
require("dotenv").config();

function generateJwtToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      codepharm: user.codepharm,
    },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );
}

module.exports = { generateJwtToken };