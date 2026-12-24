import { betterAuth } from 'better-auth';
import type { Request } from 'express';
import type { AuthUser, Session } from '@outreach-hub/shared';
import { env } from './env.js';
import { getPool } from './db.js';

export type { AuthUser };

export interface AuthSessionResult {
  user: AuthUser;
  session: Session;
}

export interface AuthProvider {
  mode: 'mock' | 'postgres';
  getSession(req: Request): Promise<AuthSessionResult | null>;
}

export function parseCookies(req: Request): Record<string, string> {
  const list: Record<string, string> = {};
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return list;
  for (const cookie of cookieHeader.split(';')) {
    const [rawName, ...rest] = cookie.split('=');
    const name = rawName?.trim();
    if (!name) continue;
    const value = rest.join('=').trim();
    if (!value) continue;
    list[name] = decodeURIComponent(value);
  }
  return list;
}

export function extractToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const customHeader = req.headers['x-auth-token'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }
  const cookies = parseCookies(req);
  if (cookies.auth_token) {
    return cookies.auth_token;
  }
  return '';
}

function createBetterAuthInstance() {
  const pool = getPool();
  if (!pool) return null;
  return betterAuth({
    database: pool,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
    },
    trustedOrigins: env.FRONTEND_URL ? [env.FRONTEND_URL] : undefined,
  });
}

type BetterAuthInstance = NonNullable<ReturnType<typeof createBetterAuthInstance>>;
let betterAuthInstance: BetterAuthInstance | null = null;

/**
 * Initializes Better Auth only when DB_MODE=postgres.
 */
export function getBetterAuth(): BetterAuthInstance | null {
  if (env.DB_MODE !== 'postgres') return null;
  if (!betterAuthInstance) {
    betterAuthInstance = createBetterAuthInstance();
  }
  return betterAuthInstance;
}
