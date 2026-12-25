import { apiClient } from '@/shared/api/client';

export interface ClaySearchCriteria {
  country?: string;
  industries?: string[];
  jobTitles?: string[];
  companyTypes?: string[];
  minEmployees?: number | null;
  maxEmployees?: number | null;
  limit: number;
}

export interface InstantlySearchCriteria {
  country?: string;
  industries?: string[];
  employeeCounts?: string[];
  levels?: string[];
  departments?: string[];
  jobTitles?: string[];
  companyNames?: string[];
  domains?: string[];
  oneLeadPerCompany?: boolean;
}

export interface LeadFinderRow {
  id: string;
  companyName?: string;
  website?: string;
  industry?: string;
  companyType?: string;
  employeeCount?: string | number;
  country?: string;
  location?: string;
  contactName?: string;
  jobTitle?: string;
  businessEmail?: string;
  linkedinUrl?: string;
  source?: 'clay' | 'instantly' | 'linkedin';
}

export interface UnifiedSearchStep {
  provider: 'clay' | 'instantly' | 'linkedin';
  status: 'completed' | 'skipped' | 'failed';
  count: number;
  message?: string;
}

export interface UnifiedSearchCriteria extends ClaySearchCriteria {
  linkedinUrl?: string;
}

export interface UnifiedSearchResponse {
  searchId: string;
  total: number;
  leads: LeadFinderRow[];
  steps: UnifiedSearchStep[];
}

export interface ClaySearchResponse {
  searchId: string;
  total: number;
  leads: LeadFinderRow[];
  hasMore?: boolean;
}

export interface InstantlySearchResponse {
  searchId: string;
  total: number;
  totalAvailable?: number;
  leads: LeadFinderRow[];
}

export function getClayIndustries(): Promise<{ industries: string[] }> {
  return apiClient.get<{ industries: string[] }>('/api/leads/industries');
}

export function searchClayLeads(criteria: ClaySearchCriteria): Promise<ClaySearchResponse> {
  return apiClient.post<ClaySearchResponse>('/api/leads/search', criteria);
}

export function exportClayLeads(
  searchId: string,
  selectedIds?: string[]
): Promise<{ blob: Blob; filename: string | null }> {
  if (selectedIds && selectedIds.length > 0) {
    return apiClient.download(`/api/leads/search/${encodeURIComponent(searchId)}/export`, {
      method: 'POST',
      body: { selectedIds },
    });
  }
  return apiClient.download(`/api/leads/search/${encodeURIComponent(searchId)}/export`);
}

export function searchInstantlyLeads(
  criteria: InstantlySearchCriteria
): Promise<InstantlySearchResponse> {
  return apiClient.post<InstantlySearchResponse>('/api/leads/instantly/search', criteria);
}

export function exportInstantlyLeads(
  searchId: string,
  selectedIds?: string[]
): Promise<{ blob: Blob; filename: string | null }> {
  if (selectedIds && selectedIds.length > 0) {
    return apiClient.download(
      `/api/leads/instantly/search/${encodeURIComponent(searchId)}/export`,
      {
        method: 'POST',
        body: { selectedIds },
      }
    );
  }
  return apiClient.download(
    `/api/leads/instantly/search/${encodeURIComponent(searchId)}/export`
  );
}

export function searchUnifiedLeads(
  criteria: UnifiedSearchCriteria
): Promise<UnifiedSearchResponse> {
  return apiClient.post<UnifiedSearchResponse>('/api/leads/unified/search', criteria);
}

export function exportUnifiedLeads(
  searchId: string,
  selectedIds?: string[]
): Promise<{ blob: Blob; filename: string | null }> {
  if (selectedIds && selectedIds.length > 0) {
    return apiClient.download(
      `/api/leads/unified/search/${encodeURIComponent(searchId)}/export`,
      {
        method: 'POST',
        body: { selectedIds },
      }
    );
  }
  return apiClient.download(
    `/api/leads/unified/search/${encodeURIComponent(searchId)}/export`
  );
}
