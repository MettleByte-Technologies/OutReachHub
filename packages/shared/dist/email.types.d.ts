export interface EmailRecipient {
    email: string;
    name?: string;
    variables?: Record<string, string>;
}
export interface ParsedExcelResponse {
    columns: string[];
    rows: Record<string, string>[];
    totalRows: number;
}
export interface SendBulkEmailRequest {
    subject: string;
    body: string;
    fromEmail?: string;
    fromName?: string;
    recipients: EmailRecipient[];
    delayMs?: number;
}
export interface EmailSendRecord {
    id: string;
    userId: string;
    resendId?: string | null;
    recipientEmail: string;
    subject: string;
    status: string;
    sentAt: string;
}
export interface EmailSendResult {
    total: number;
    sent: number;
    failed: number;
    skipped: number;
    errors?: Array<{
        email: string;
        error: string;
    }>;
}
