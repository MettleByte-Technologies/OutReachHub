const { Resend } = require('resend');
const emailRepository = require('./email.repository');
const { cellToString, parseExcelOrCsv } = require('./excelParser');

const BATCH_SIZE = 10;        // Number of emails sent concurrently per batch
const BATCH_DELAY_MS = 2000;  // Pause between batches in milliseconds

/**
 * Pause execution for `ms` milliseconds.
 * Stored on an exported object so tests can swap it out without real waits.
 */
const timing = {
  delay: (ms) => new Promise(resolve => setTimeout(resolve, ms)),
};

/**
 * Split an array into chunks of `size`
 */
function chunkArray(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

/**
 * Send a single email via Resend and record send in PostgreSQL
 */
async function sendOne(resend, { from, to, subject, body, userId = 'usr_default', userEmail = null, fromEmail = null, sourceName = 'Manual' }) {
  try {
    const { data, error } = await resend.emails.send({
      from,
      to,
      subject,
      html: body,
    });
    if (error) throw new Error(error.message);

    // Persist to DB after Resend confirms — webhook may arrive very fast
    // so we insert here immediately after getting the resend_id
    if (data?.id) {
      try {
        await emailRepository.recordSend({
          resendId: data.id,
          recipient: to,
          subject,
          body,
          sourceName,
          userId,
          userEmail,
          fromEmail,
        });
      } catch (dbErr) {
        console.warn('Could not record send in DB:', dbErr.message);
      }
    }

    return { email: to, status: 'sent', id: data?.id };
  } catch (err) {
    return { email: to, status: 'failed', error: err.message };
  }
}

/**
 * Send emails in concurrent batches with timing delays
 */
async function sendBulkEmails({ apiKey, fromEmail, fromName, subject, body, recipients, sourceName = 'Manual', userId, userEmail }) {
  const resend = new Resend(apiKey);
  const from = fromName ? `${fromName} <${fromEmail}>` : fromEmail;
  const batches = chunkArray(recipients, BATCH_SIZE);
  const results = [];

  for (let i = 0; i < batches.length; i++) {
    // Send all emails in this batch concurrently
    const batchResults = await Promise.all(
      batches[i].map(to => sendOne(resend, { from, to, subject, body, userId, userEmail, fromEmail, sourceName }))
    );
    results.push(...batchResults);

    // Wait between batches (skip delay after the last batch)
    if (i < batches.length - 1) {
      await timing.delay(BATCH_DELAY_MS);
    }
  }

  const successCount = results.filter(r => r.status === 'sent').length;
  return {
    message: `${successCount} of ${recipients.length} emails sent successfully.`,
    results,
  };
}

module.exports = {
  timing,
  chunkArray,
  cellToString,
  parseExcelOrCsv,
  sendOne,
  sendBulkEmails,
};
