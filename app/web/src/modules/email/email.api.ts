import { apiClient } from '@/shared/api/client';

export interface ParsedExcelEmailsResponse {
  emails: string[];
  count: number;
}

export interface SendBulkEmailPayload {
  apiKey: string;
  fromEmail: string;
  fromName?: string;
  subject: string;
  body: string;
  recipients: string[];
  sourceName?: string;
}

export interface SendBulkEmailResponse {
  message?: string;
  total?: number;
  sent?: number;
  failed?: number;
  skipped?: number;
  results?: Array<{
    email: string;
    status: string;
    resendId?: string;
    error?: string;
  }>;
  errors?: Array<{ email: string; error: string }>;
}

export function parseExcelFile(file: File): Promise<ParsedExcelEmailsResponse> {
  const formData = new FormData();
  formData.append('file', file);
  return apiClient.post<ParsedExcelEmailsResponse>('/api/parse-excel', formData);
}

export function sendBulkEmails(payload: SendBulkEmailPayload): Promise<SendBulkEmailResponse> {
  return apiClient.post<SendBulkEmailResponse>('/api/send', payload);
}
