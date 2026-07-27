const { Pool } = require("pg");

const pool = new Pool({
  user: "postgres",
  host: "localhost",
  database: "oreus_db",
  password: "postgres",
  port: 5433,
});

module.exports = pool;
/////////////////////////////////////////////////////

// const { Pool } = require("pg");
// require("dotenv").config();

// const isRender = Boolean(process.env.DATABASE_URL);

// const pool = new Pool(
//   isRender
//     ? {
//         connectionString: process.env.DATABASE_URL,
//         ssl: {
//           rejectUnauthorized: false,
//         },
//       }
//     : {
//         user: process.env.DB_USER || "postgres",
//         host: process.env.DB_HOST || "localhost",
//         database: process.env.DB_NAME || "oreus_db",
//         password: process.env.DB_PASSWORD || "postgres",
//         port: Number(process.env.DB_PORT) || 5433,
//       }
// );

// pool.on("connect", () => {
//   console.log(
//     isRender
//       ? "Connexion à PostgreSQL Render réussie"
//       : "Connexion à PostgreSQL local réussie"
//   );
// });

// pool.on("error", (error) => {
//   console.error("Erreur PostgreSQL :", error);
// });

// module.exports = pool;