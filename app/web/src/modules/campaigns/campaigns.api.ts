import { apiClient } from '@/shared/api/client';

export interface CampaignRecord {
  id: string;
  user_id: string;
  name: string;
  type: string;
  from_email: string;
  display_name: string;
  status: string;
  start_at: string;
  source_name?: string;
  created_at: string;
  updated_at: string;
  contact_count?: number;
  sent_count?: number;
  scheduled_count?: number;
}

export interface CampaignStepRecord {
  id: string;
  campaign_id: string;
  step_number: number;
  subject: string;
  body: string;
  delay_days: number;
  delay_hours: number;
  delay_minutes: number;
}

export interface CampaignEnrollmentRecord {
  id: string;
  campaign_id: string;
  user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  company_name: string;
  current_step: number;
  status: string;
  next_send_at: string;
  last_sent_at?: string | null;
  created_at: string;
}

export interface CampaignAnalytics {
  totalContacts: number;
  totalSent: number;
  delivered: number;
  opened: number;
  clicked: number;
  complained: number;
  openRate: number;
  clickRate: number;
  completionRate: number;
}

export interface CampaignDetailsResponse {
  campaign: CampaignRecord;
  steps: CampaignStepRecord[];
  enrollments: CampaignEnrollmentRecord[];
  analytics: CampaignAnalytics;
}

export interface CreateCampaignPayload {
  name: string;
  type?: string;
  fromEmail: string;
  displayName?: string;
  sourceName?: string;
  startAt?: string;
  apiKey?: string;
  steps: Array<{
    subject: string;
    body: string;
    delayDays: number;
    delayHours: number;
    delayMinutes: number;
  }>;
  contacts: Array<
    | string
    | {
        email: string;
        firstName?: string;
        lastName?: string;
        companyName?: string;
      }
  >;
}

export interface TestEmailPayload {
  apiKey: string;
  fromEmail: string;
  displayName?: string;
  to: string;
  subject: string;
  body: string;
}

export function listCampaigns(): Promise<{ campaigns: CampaignRecord[] }> {
  return apiClient.get<{ campaigns: CampaignRecord[] }>('/api/campaigns');
}

export function createCampaign(
  payload: CreateCampaignPayload
): Promise<{ campaign: CampaignRecord; message?: string }> {
  return apiClient.post<{ campaign: CampaignRecord; message?: string }>('/api/campaigns', payload);
}

export function getCampaignDetails(id: string): Promise<CampaignDetailsResponse> {
  return apiClient.get<CampaignDetailsResponse>(`/api/campaigns/${encodeURIComponent(id)}`);
}

export function pauseCampaign(id: string): Promise<{ campaign: CampaignRecord }> {
  return apiClient.post<{ campaign: CampaignRecord }>(`/api/campaigns/${encodeURIComponent(id)}/pause`);
}

export function resumeCampaign(id: string): Promise<{ campaign: CampaignRecord }> {
  return apiClient.post<{ campaign: CampaignRecord }>(`/api/campaigns/${encodeURIComponent(id)}/resume`);
}

export function stopCampaign(id: string): Promise<{ campaign: CampaignRecord }> {
  return apiClient.post<{ campaign: CampaignRecord }>(`/api/campaigns/${encodeURIComponent(id)}/stop`);
}

export function duplicateCampaign(id: string): Promise<{ campaign: CampaignRecord }> {
  return apiClient.post<{ campaign: CampaignRecord }>(`/api/campaigns/${encodeURIComponent(id)}/duplicate`);
}

export function updateCampaignStep(
  id: string,
  stepNumber: number,
  payload: { subject?: string; body?: string; nextSendAt?: string }
): Promise<{ message: string }> {
  return apiClient.patch<{ message: string }>(
    `/api/campaigns/${encodeURIComponent(id)}/steps/${stepNumber}`,
    payload
  );
}

export function deleteCampaign(id: string): Promise<{ message: string }> {
  return apiClient.delete<{ message: string }>(`/api/campaigns/${encodeURIComponent(id)}`);
}

export function sendTestEmail(payload: TestEmailPayload): Promise<{ message: string; id?: string }> {
  return apiClient.post<{ message: string; id?: string }>('/api/campaigns/test-email', payload);
}
