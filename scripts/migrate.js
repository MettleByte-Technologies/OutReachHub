/**
 * PostgreSQL Migration & Functions Runner
 * Applies database/migrations/*.sql and database/functions/*.sql
 * when DB_MODE=postgres.
 */

const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const rootDir = path.join(__dirname, '..');
const apiPkgRequire = createRequire(path.join(rootDir, 'app', 'api', 'package.json'));

const dotenv = apiPkgRequire('dotenv');
const { Pool } = apiPkgRequire('pg');

const envPath = path.join(rootDir, 'app', 'api', '.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

const dbMode = String(process.env.DB_MODE || 'mock').toLowerCase().trim();

async function ensureLocalDatabaseExists(dbName) {
  if (!dbName || dbName === 'postgres') return;

  const adminPool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10) || 5432,
    database: 'postgres',
    user: process.env.DB_USER || 'postgres',
    password: String(process.env.DB_PASSWORD || ''),
  });

  try {
    const res = await adminPool.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName]
    );
    if (res.rowCount === 0) {
      const safeIdent = `"${String(dbName).replace(/"/g, '""')}"`;
      console.log(`Database "${dbName}" not found. Creating it...`);
      await adminPool.query(`CREATE DATABASE ${safeIdent}`);
    }
  } finally {
    await adminPool.end();
  }
}

async function runMigrations() {
  if (dbMode !== 'postgres') {
    console.log(
      'DB_MODE=mock is active. Set DB_MODE=postgres and DATABASE_URL (or DB_*) in .env to apply database/migrations/ and database/functions/.'
    );
    return;
  }

  const dbName = process.env.DB_NAME || 'postgres';
  if (!process.env.DATABASE_URL) {
    await ensureLocalDatabaseExists(dbName);
  }

  const pool = process.env.DATABASE_URL
    ? new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
      })
    : new Pool({
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432', 10) || 5432,
        database: dbName,
        user: process.env.DB_USER || 'postgres',
        password: String(process.env.DB_PASSWORD || ''),
      });

  const dirs = [
    path.join(rootDir, 'database', 'migrations'),
    path.join(rootDir, 'database', 'functions'),
  ];

  const client = await pool.connect();
  try {
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) continue;
      const files = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.sql'))
        .sort();

      for (const file of files) {
        const fullPath = path.join(dir, file);
        const sql = fs.readFileSync(fullPath, 'utf8');
        console.log(`Applying ${path.relative(rootDir, fullPath)}...`);
        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        }
      }
    }
    console.log('PostgreSQL migrations and functions applied successfully.');
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
