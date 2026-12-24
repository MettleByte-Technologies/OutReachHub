import { apiClient } from '@/shared/api/client';

export interface TrackingStatsResponse {
  total_sent: number | string;
  total_delivered: number | string;
  total_opened: number | string;
  total_clicked: number | string;
  total_complained: number | string;
}

export interface TrackedEmailRow {
  id?: string;
  resend_id?: string;
  recipient: string;
  subject: string;
  from_email?: string | null;
  status: string;
  sent_at: string;
  last_event_at?: string | null;
  opens_count?: number;
  clicks_count?: number;
  source_name?: string | null;
}

export interface TrackingEmailsResponse {
  rows: TrackedEmailRow[];
}

export function getTrackingStats(): Promise<TrackingStatsResponse> {
  return apiClient.get<TrackingStatsResponse>('/api/tracking/stats');
}

export function getTrackingEmails(): Promise<TrackingEmailsResponse> {
  return apiClient.get<TrackingEmailsResponse>('/api/tracking/emails');
}
