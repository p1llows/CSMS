const { Pool } = require('pg');
require('dotenv').config();

const isLocalDbUrl = (url = '') =>
  url.includes('localhost') || url.includes('127.0.0.1') || url.includes('sslmode=disable');

const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ...(isLocalDbUrl(process.env.DATABASE_URL) ? {} : { ssl: { rejectUnauthorized: false } }),
    }
  : {
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME || 'csms_db',
    };

const pool = new Pool(poolConfig);

pool.on('error', (err) => {
  console.error('Unexpected error on idle PostgreSQL client:', err);
});

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
  getClient: () => pool.connect(),
};

