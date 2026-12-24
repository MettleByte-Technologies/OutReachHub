import { getPool, toUuid } from '../../config/db.js';

export const GUIDE_STEPS = {
  linkedin: ['connect', 'leads', 'send', 'history'] as const,
  email: ['sender', 'domain', 'webhook', 'recipients', 'compose', 'tracking'] as const,
};

export type GuideName = keyof typeof GUIDE_STEPS;

export class OnboardingRepository {
  private memoryProgress = new Map<string, Map<string, string>>();

  private memKey(userId: string, guide: GuideName): string {
    return `${toUuid(userId)}:${guide}`;
  }

  async getManualProgress(userId: string): Promise<{
    linkedin: Record<string, string>;
    email: Record<string, string>;
    latestTimestamps: { linkedin: string | null; email: string | null };
  }> {
    const uid = toUuid(userId);
    const result = {
      linkedin: {} as Record<string, string>,
      email: {} as Record<string, string>,
      latestTimestamps: { linkedin: null as string | null, email: null as string | null },
    };

    (['linkedin', 'email'] as const).forEach((guide) => {
      const mem = this.memoryProgress.get(this.memKey(uid, guide));
      if (mem) {
        for (const [k, ts] of mem.entries()) {
          result[guide][k] = ts;
          if (!result.latestTimestamps[guide] || ts > result.latestTimestamps[guide]!) {
            result.latestTimestamps[guide] = ts;
          }
        }
      }
    });

    const pool = getPool();
    if (pool) {
      try {
        const { rows } = await pool.query<{ guide: string; step_key: string; completed_at: string }>(
          'SELECT * FROM fn_onboarding_get_progress($1)',
          [uid]
        );
        for (const r of rows) {
          const g: GuideName = r.guide === 'email' ? 'email' : 'linkedin';
          const ts = r.completed_at ? new Date(r.completed_at).toISOString() : new Date().toISOString();
          result[g][r.step_key] = ts;
          if (!result.latestTimestamps[g] || ts > result.latestTimestamps[g]!) {
            result.latestTimestamps[g] = ts;
          }
        }
      } catch {
        // Ignore DB errors and fall back to in-memory progress
      }
    }

    return result;
  }

  async markStepComplete(userId: string, guide: GuideName, stepKey: string): Promise<void> {
    const uid = toUuid(userId);
    const now = new Date().toISOString();
    const key = this.memKey(uid, guide);
    if (!this.memoryProgress.has(key)) {
      this.memoryProgress.set(key, new Map());
    }
    if (!this.memoryProgress.get(key)!.has(stepKey)) {
      this.memoryProgress.get(key)!.set(stepKey, now);
    }

    const pool = getPool();
    if (pool) {
      try {
        await pool.query('SELECT fn_onboarding_mark_step($1, $2, $3, $4)', [uid, guide, stepKey, now]);
      } catch {
        // Ignore
      }
    }
  }

  async resetGuide(userId: string, guide: GuideName): Promise<void> {
    const uid = toUuid(userId);
    this.memoryProgress.delete(this.memKey(uid, guide));

    const pool = getPool();
    if (pool) {
      try {
        await pool.query('SELECT fn_onboarding_reset_guide($1, $2)', [uid, guide]);
      } catch {
        // Ignore
      }
    }
  }

  async getLinkedInDbSignals(userId: string): Promise<{ queueCount: number; sentCount: number }> {
    const uid = toUuid(userId);
    const pool = getPool();
    if (!pool) {
      return { queueCount: 0, sentCount: 0 };
    }

    try {
      const qRes = await pool.query<{ total_cnt: number; sent_cnt: number }>(
        'SELECT * FROM fn_onboarding_get_linkedin_signals($1)',
        [uid]
      );
      if (qRes.rows[0]) {
        return {
          queueCount: qRes.rows[0].total_cnt || 0,
          sentCount: qRes.rows[0].sent_cnt || 0,
        };
      }
    } catch {
      // Ignore
    }

    return { queueCount: 0, sentCount: 0 };
  }
}

export const onboardingRepository = new OnboardingRepository();
