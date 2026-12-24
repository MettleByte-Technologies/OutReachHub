import { Pool } from 'pg';
import { env } from './env.js';
export const DEFAULT_UUID = '00000000-0000-0000-0000-000000000000';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function toUuid(id) {
    if (!id)
        return DEFAULT_UUID;
    const str = String(id).trim();
    if (UUID_REGEX.test(str))
        return str;
    if (/^[0-9a-f]{32}$/i.test(str)) {
        return `${str.slice(0, 8)}-${str.slice(8, 12)}-${str.slice(12, 16)}-${str.slice(16, 20)}-${str.slice(20)}`;
    }
    return DEFAULT_UUID;
}
let poolInstance = null;
/**
 * Returns a PostgreSQL Pool ONLY when DB_MODE=postgres.
 * In DB_MODE=mock, returns null so no PostgreSQL connection is created.
 */
export function getPool() {
    if (env.DB_MODE !== 'postgres') {
        return null;
    }
    if (!poolInstance) {
        poolInstance = env.DATABASE_URL
            ? new Pool({
                connectionString: env.DATABASE_URL,
                ssl: { rejectUnauthorized: false },
            })
            : new Pool({
                host: env.DB_HOST,
                port: env.DB_PORT,
                database: env.DB_NAME,
                user: env.DB_USER,
                password: String(env.DB_PASSWORD || ''),
            });
    }
    return poolInstance;
}
export async function closePool() {
    if (poolInstance) {
        await poolInstance.end();
        poolInstance = null;
    }
}
