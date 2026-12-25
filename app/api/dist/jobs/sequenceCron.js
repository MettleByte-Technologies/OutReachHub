import cron from 'node-cron';
import { campaignsService } from '../modules/campaigns/campaigns.service.js';
let started = false;
export function startSequenceCron() {
    if (started || process.env.NODE_ENV === 'test')
        return;
    started = true;
    cron.schedule('* * * * *', () => {
        void campaignsService.processDueEnrollments().catch((err) => {
            console.error('[sequenceCron] error:', err);
        });
    });
}
