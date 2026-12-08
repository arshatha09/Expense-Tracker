const mysql = require('mysql2/promise');

const ssl = process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined;
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'smartspend_db',
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  decimalNumbers: false,
  dateStrings: true,
  enableKeepAlive: true,
ssl,
  allowPublicKeyRetrieval:true
});

module.exports = pool;
