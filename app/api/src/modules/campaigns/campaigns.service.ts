import { Resend } from 'resend';
import { emailRepository } from '../email/email.repo.js';
import { addDelay, campaignsRepo, type CreateCampaignInput } from './campaigns.repo.js';

function applyTemplate(
  text: string,
  contact: { email: string; first_name?: string; last_name?: string; company_name?: string }
): string {
  return text
    .replace(/\{\{first_name\}\}/gi, contact.first_name || '')
    .replace(/\{\{last_name\}\}/gi, contact.last_name || '')
    .replace(/\{\{email\}\}/gi, contact.email || '')
    .replace(/\{\{company_name\}\}/gi, contact.company_name || '');
}

export class CampaignsService {
  list(userId: string) {
    return campaignsRepo.listByUser(userId);
  }

  async create(input: CreateCampaignInput) {
    const campaign = await campaignsRepo.create(input);
    // Trigger immediate send for due step-1 enrollments without waiting for the next cron tick
    void this.processDueEnrollments().catch((err) => {
      console.error('[campaigns] immediate processDueEnrollments error:', err);
    });
    return campaign;
  }

  getById(userId: string, campaignId: string) {
    return campaignsRepo.getById(userId, campaignId);
  }

  updateStatus(userId: string, campaignId: string, status: 'active' | 'paused' | 'stopped') {
    return campaignsRepo.updateStatus(userId, campaignId, status);
  }

  delete(userId: string, campaignId: string) {
    return campaignsRepo.delete(userId, campaignId);
  }

  async sendTestEmail(params: {
    apiKey: string;
    fromEmail: string;
    displayName?: string;
    to: string;
    subject: string;
    body: string;
  }) {
    const resend = new Resend(params.apiKey);
    const from = params.displayName ? `${params.displayName} <${params.fromEmail}>` : params.fromEmail;
    const result = await resend.emails.send({
      from,
      to: params.to,
      subject: params.subject,
      html: params.body,
    });
    return result.data?.id;
  }

  async processDueEnrollments(): Promise<void> {
    const now = new Date();
    const due = await campaignsRepo.findDueEnrollments(now);

    for (const row of due) {
      const steps = await campaignsRepo.getSteps(row.campaign_id);
      const step = steps.find((s) => s.step_number === row.current_step);
      if (!step) {
        await campaignsRepo.advanceEnrollment(row.id, null, null);
        continue;
      }

      try {
        const resend = new Resend(row.api_key_enc);
        const from = row.display_name ? `${row.display_name} <${row.from_email}>` : row.from_email;
        const renderedSubject = applyTemplate(step.subject, row);
        const renderedBody = applyTemplate(step.body, row);
        const sentRes = await resend.emails.send({
          from,
          to: row.email,
          subject: renderedSubject,
          html: renderedBody,
        });

        await emailRepository.recordSend({
          userId: row.user_id,
          resendId: sentRes.data?.id || `seq_${row.id}_${step.step_number}`,
          recipient: row.email,
          subject: renderedSubject,
          body: renderedBody,
          sourceName: row.source_name || 'Manual',
          fromEmail: row.from_email,
          campaignId: row.campaign_id,
          stepNumber: step.step_number,
        });

        const nextStep = steps.find((s) => s.step_number === row.current_step + 1);
        if (nextStep) {
          const nextAt = addDelay(now, nextStep.delay_days, nextStep.delay_hours, nextStep.delay_minutes);
          await campaignsRepo.advanceEnrollment(row.id, row.current_step + 1, nextAt);
        } else {
          await campaignsRepo.advanceEnrollment(row.id, null, null);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Send failed';
        await campaignsRepo.markEnrollmentError(row.id, msg);
      }
    }
  }
}

export const campaignsService = new CampaignsService();
