import { getPool, toUuid } from '../../config/db.js';

interface SuppressedEntry {
  userId: string;
  email: string;
  linkedinSlug: string;
  reason: string;
  createdAt: string;
}

const mockSuppressed: SuppressedEntry[] = [];

export async function suppressLead({
  userId = 'usr_default',
  email = '',
  linkedinSlug = '',
  reason = 'Replied',
}: {
  userId?: string;
  email?: string;
  linkedinSlug?: string;
  reason?: string;
} = {}) {
  const uid = toUuid(userId);
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanSlug = String(linkedinSlug || '').trim().toLowerCase();
  const cleanReason = String(reason || 'Replied').trim();

  if (!cleanEmail && !cleanSlug) return null;

  const pool = getPool();
  if (!pool) {
    mockSuppressed.unshift({
      userId: uid,
      email: cleanEmail,
      linkedinSlug: cleanSlug,
      reason: cleanReason,
      createdAt: new Date().toISOString(),
    });
    return { email: cleanEmail, linkedinSlug: cleanSlug, reason: cleanReason };
  }

  await pool.query(
    `SELECT fn_leads_suppress($1, $2, $3, $4)`,
    [uid, cleanEmail || null, cleanSlug || null, cleanReason]
  );

  return { email: cleanEmail, linkedinSlug: cleanSlug, reason: cleanReason };
}

export async function getSuppressedMap(userId = 'usr_default') {
  const uid = toUuid(userId);
  const byEmail = new Map<string, string>();
  const byEmailInfo = new Map<string, { reason: string; at: number }>();
  const bySlug = new Map<string, string>();

  const pool = getPool();
  const rows: Array<{ email?: string; linkedin_slug?: string; reason: string; created_at?: string }> = pool
    ? (
        await pool
          .query(
            `SELECT email, linkedin_slug, suppressed_reason AS reason, updated_at AS created_at FROM fn_leads_get_suppressed($1)`,
            [uid]
          )
          .catch(() => ({ rows: [] }))
      ).rows
    : mockSuppressed
        .filter((s) => s.userId === uid)
        .map((s) => ({
          email: s.email,
          linkedin_slug: s.linkedinSlug,
          reason: s.reason,
          created_at: s.createdAt,
        }));

  for (const row of rows) {
    if (row.email && !byEmail.has(row.email)) {
      byEmail.set(row.email, row.reason);
      byEmailInfo.set(row.email, { reason: row.reason, at: new Date(row.created_at || 0).getTime() });
    }
    if (row.linkedin_slug && !bySlug.has(row.linkedin_slug)) {
      bySlug.set(row.linkedin_slug, row.reason);
    }
  }

  return { byEmail, byEmailInfo, bySlug };
}
