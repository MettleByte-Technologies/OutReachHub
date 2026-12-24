import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load app/api/.env explicitly (works regardless of process.cwd()); skip in Jest test mode so tests stay isolated in mock mode
const apiEnvPath = path.resolve(__dirname, '../../.env');
if (process.env.NODE_ENV !== 'test' && fs.existsSync(apiEnvPath)) {
  dotenv.config({ path: apiEnvPath });
}

export type DbMode = 'mock' | 'postgres';

const defaultDbMode = process.env.NODE_ENV === 'test' ? 'mock' : 'postgres';
const rawDbMode = (process.env.DB_MODE || defaultDbMode).toLowerCase().trim();
const dbMode: DbMode = rawDbMode === 'postgres' ? 'postgres' : 'mock';

export interface AppEnv {
  NODE_ENV: string;
  PORT: number;
  DB_MODE: DbMode;
  DATABASE_URL: string;
  DB_HOST: string;
  DB_PORT: number;
  DB_NAME: string;
  DB_USER: string;
  DB_PASSWORD: string;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  FRONTEND_URL: string;
  APP_URL: string;
  API_HOST: string;
  RESEND_API_KEY: string;
  RESEND_FROM_EMAIL: string;
  UNIPILE_BASE_URL: string;
  UNIPILE_API_KEY: string;
  UNIPILE_ACCOUNT_ID: string;
  CLAY_API_KEY: string;
  INSTANTLY_API_KEY: string;
}

export const env: AppEnv = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '3000', 10) || 3000,
  DB_MODE: dbMode,
  DATABASE_URL: process.env.DATABASE_URL || '',
  DB_HOST: process.env.DB_HOST || 'localhost',
  DB_PORT: parseInt(process.env.DB_PORT || '5432', 10) || 5432,
  DB_NAME: process.env.DB_NAME || 'postgres',
  DB_USER: process.env.DB_USER || 'postgres',
  DB_PASSWORD: process.env.DB_PASSWORD ?? '',
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET || 'outreach-hub-dev-secret-change-in-production',
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL || process.env.APP_URL || 'http://localhost:3000',
  FRONTEND_URL: process.env.FRONTEND_URL || '',
  APP_URL: process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:3000',
  API_HOST: process.env.API_HOST || '',
  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL || 'noreply@yourdomain.com',
  UNIPILE_BASE_URL: process.env.UNIPILE_BASE_URL || '',
  UNIPILE_API_KEY: process.env.UNIPILE_API_KEY || '',
  UNIPILE_ACCOUNT_ID: process.env.UNIPILE_ACCOUNT_ID || '',
  CLAY_API_KEY: process.env.CLAY_API_KEY || '',
  INSTANTLY_API_KEY: process.env.INSTANTLY_API_KEY || '',
};
