import { Resend } from 'resend';
import { emailRepository } from './email.repo.js';
import { cellToString, parseExcelOrCsv } from './excelParser.js';

const BATCH_SIZE = 10;
const BATCH_DELAY_MS = 2000;

export const timing = {
  delay: (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms)),
};

export function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

export interface SendOneResult {
  email: string;
  status: 'sent' | 'failed';
  id?: string;
  error?: string;
}

export async function sendOne(
  resend: Resend,
  params: {
    from: string;
    to: string;
    subject: string;
    body: string;
    userId?: string;
    userEmail?: string | null;
    fromEmail?: string | null;
    sourceName?: string;
  }
): Promise<SendOneResult> {
  try {
    const { data, error } = await resend.emails.send({
      from: params.from,
      to: params.to,
      subject: params.subject,
      html: params.body,
    });
    if (error) throw new Error(error.message);

    if (data?.id) {
      try {
        await emailRepository.recordSend({
          resendId: data.id,
          recipient: params.to,
          subject: params.subject,
          body: params.body,
          sourceName: params.sourceName || 'Manual',
          userId: params.userId || 'usr_default',
          userEmail: params.userEmail || null,
          fromEmail: params.fromEmail || null,
        });
      } catch {
        // Non-fatal DB recording warning
      }
    }

    return { email: params.to, status: 'sent', id: data?.id };
  } catch (err) {
    return { email: params.to, status: 'failed', error: (err as Error).message };
  }
}

export async function sendBulkEmails(params: {
  apiKey: string;
  fromEmail: string;
  fromName?: string;
  subject: string;
  body: string;
  recipients: string[];
  sourceName?: string;
  userId?: string;
  userEmail?: string | null;
}): Promise<{ message: string; results: SendOneResult[] }> {
  const resend = new Resend(params.apiKey);
  const from = params.fromName ? `${params.fromName} <${params.fromEmail}>` : params.fromEmail;
  const batches = chunkArray(params.recipients, BATCH_SIZE);
  const results: SendOneResult[] = [];

  for (let i = 0; i < batches.length; i++) {
    const batchResults = await Promise.all(
      batches[i].map((to) =>
        sendOne(resend, {
          from,
          to,
          subject: params.subject,
          body: params.body,
          userId: params.userId,
          userEmail: params.userEmail,
          fromEmail: params.fromEmail,
          sourceName: params.sourceName,
        })
      )
    );
    results.push(...batchResults);

    if (i < batches.length - 1) {
      await timing.delay(BATCH_DELAY_MS);
    }
  }

  const successCount = results.filter((r) => r.status === 'sent').length;
  return {
    message: `${successCount} of ${params.recipients.length} emails sent successfully.`,
    results,
  };
}

export { cellToString, parseExcelOrCsv };
