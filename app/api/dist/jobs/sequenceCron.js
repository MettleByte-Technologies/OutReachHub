import cron from 'node-cron';
import { env } from '../config/env.js';
import { processDueEnrollments } from '../modules/campaigns/campaigns.store.js';
export function startSequenceCron() {
    if (env.DB_MODE === 'mock' || env.NODE_ENV === 'test') {
        return null;
    }
    return cron.schedule('* * * * *', () => {
        processDueEnrollments().catch(() => { });
    });
}
