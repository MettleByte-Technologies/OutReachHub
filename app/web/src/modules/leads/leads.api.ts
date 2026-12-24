import { apiClient } from '@/shared/api/client';

export interface UnifiedLeadRecord {
  contact: string;
  email: string;
  fromEmail?: string;
  emailStatus: string;
  emailSource?: string;
  campaignName?: string;
  campaignStatus?: string;
  campaignEmailsSent?: number;
  campaignTotalSteps?: number;
  stepNumber?: number | null;
  sourceName?: string;
  linkedin?: string;
  linkedinUrl?: string;
  linkedinStatus: string;
  subject?: string;
  body?: string;
  lastActivityAt?: string;
}

export function getTrackerLeads(filters: {
  search?: string;
  emailStatus?: string;
  linkedinStatus?: string;
}): Promise<{ leads: UnifiedLeadRecord[] }> {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.emailStatus && filters.emailStatus !== 'all') {
    params.set('emailStatus', filters.emailStatus);
  }
  if (filters.linkedinStatus && filters.linkedinStatus !== 'all') {
    params.set('linkedinStatus', filters.linkedinStatus);
  }
  const qs = params.toString();
  return apiClient.get<{ leads: UnifiedLeadRecord[] }>(`/api/leads/tracker${qs ? `?${qs}` : ''}`);
}

export function suppressLead(payload: {
  email?: string;
  linkedinSlug?: string;
  reason?: string;
}): Promise<{ message: string }> {
  return apiClient.post<{ message: string }>('/api/leads/suppress', payload);
}

export function linkLead(payload: {
  email: string;
  linkedinSlug: string;
}): Promise<{ message: string }> {
  return apiClient.post<{ message: string }>('/api/leads/link', payload);
}
