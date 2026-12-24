import { apiClient } from '@/shared/api/client';

export interface LinkedInAccountStatusResponse {
  connected: boolean;
  accountId?: string | null;
  accountName?: string | null;
  status?: string;
}

export interface LinkedInRequestRecord {
  id: string;
  profileUrl?: string;
  linkedinUrl?: string;
  name?: string;
  company?: string;
  message?: string;
  status: string;
  type?: string;
  createdAt?: string;
}

export interface LinkedInAutomationStatusResponse {
  isRunning: boolean;
  statusText?: string;
  sentTodayCount?: number;
  dailyLimit?: number;
  remainingCount?: number;
  nextSendAt?: string | null;
}

export interface LinkedInHistoryRecord {
  id?: string;
  profileUrl?: string;
  linkedinSlug?: string;
  name?: string;
  action?: string;
  type?: string;
  status: string;
  sentAt?: string;
  updatedAt?: string;
}

export interface LinkedInImportResponse {
  message: string;
  added?: unknown[];
  skipped?: number;
  alreadySentSkippedCount?: number;
  companyDisabledCount?: number;
  downloadUrl?: string | null;
}

export function getLinkedInAccountStatus(): Promise<LinkedInAccountStatusResponse> {
  return apiClient.get<LinkedInAccountStatusResponse>('/api/linkedin/account/status');
}

export function connectLinkedInWithApiKey(payload: {
  apiKey: string;
  baseUrl?: string;
}): Promise<{ connected: boolean; url?: string; accountId?: string; accountName?: string; message?: string }> {
  return apiClient.post('/api/linkedin/account/connect', payload);
}

export function getLinkedInConnectLink(): Promise<{ url?: string }> {
  return apiClient.get<{ url?: string }>('/api/linkedin/account/connect-link');
}

export function disconnectLinkedInAccount(): Promise<{ message?: string }> {
  return apiClient.post('/api/linkedin/account/disconnect');
}

export function importLinkedInProfiles(file: File): Promise<LinkedInImportResponse> {
  const formData = new FormData();
  formData.append('file', file);
  return apiClient.post<LinkedInImportResponse>('/api/linkedin/import', formData);
}

export function downloadUpdatedLinkedInSheet(): Promise<{ blob: Blob; filename: string | null }> {
  return apiClient.download('/api/linkedin/download-updated-sheet');
}

export function listLinkedInRequests(): Promise<{
  requests: LinkedInRequestRecord[];
  nextAvailableAt?: string | null;
}> {
  return apiClient.get('/api/linkedin/requests');
}

export function clearLinkedInQueue(): Promise<{ message: string }> {
  return apiClient.post('/api/linkedin/requests/clear');
}

export function sendLinkedInRequest(
  id: string,
  messageText?: string
): Promise<{ requests: LinkedInRequestRecord[] }> {
  return apiClient.post(`/api/linkedin/requests/${encodeURIComponent(id)}/send`, {
    messageText,
  });
}

export function getLinkedInAutomationStatus(): Promise<LinkedInAutomationStatusResponse> {
  return apiClient.get('/api/linkedin/automation/status');
}

export function startLinkedInAutomation(
  companyMessageText?: string
): Promise<LinkedInAutomationStatusResponse> {
  return apiClient.post('/api/linkedin/automation/start', { companyMessageText });
}

export function stopLinkedInAutomation(): Promise<LinkedInAutomationStatusResponse> {
  return apiClient.post('/api/linkedin/automation/stop');
}

export function listLinkedInHistory(filters?: {
  search?: string;
  type?: string;
  status?: string;
}): Promise<{ records: LinkedInHistoryRecord[]; stats?: Record<string, number> }> {
  const params = new URLSearchParams();
  if (filters?.search) params.set('search', filters.search);
  if (filters?.type && filters.type !== 'all') params.set('type', filters.type);
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  const qs = params.toString();
  return apiClient.get(`/api/linkedin/history${qs ? `?${qs}` : ''}`);
}

export function syncLinkedInHistory(): Promise<{ message: string }> {
  return apiClient.post('/api/linkedin/history/sync');
}

export function cleanupOldLinkedInRequests(maxAgeDays = 21): Promise<{ message?: string }> {
  return apiClient.post('/api/linkedin/cleanup-old-requests', { maxAgeDays });
}

export interface LinkedInLeadSearchItem {
  type?: string;
  publicIdentifier?: string;
  profileUrl?: string;
  name?: string;
  headline?: string;
  location?: string;
  alreadyQueued?: boolean;
  alreadySent?: boolean;
}

export interface LinkedInLeadSearchResponse {
  leads: LinkedInLeadSearchItem[];
  cursor?: string | null;
  hasMore?: boolean;
}

export function searchLinkedInLeads(payload: {
  url: string;
  category?: string;
  maxResults?: number;
  cursor?: string | null;
}): Promise<LinkedInLeadSearchResponse> {
  return apiClient.post<LinkedInLeadSearchResponse>('/api/linkedin/leads/search', payload);
}

export function queueLinkedInLeads(
  leads: Array<{ type?: string; publicIdentifier?: string; profileUrl?: string; name?: string }>
): Promise<{ message: string; addedCount: number; alreadySentSkippedCount: number; skipped: number }> {
  return apiClient.post('/api/linkedin/leads/queue', { leads });
}
