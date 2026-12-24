export type LeadSearchProvider = 'clay' | 'instantly';
export interface LeadSearchRequest {
    provider?: LeadSearchProvider;
    industry?: string;
    jobTitle?: string;
    location?: string;
    companySize?: string;
    keywords?: string;
    limit?: number;
}
export interface LeadFinderResult {
    id?: string;
    firstName?: string;
    lastName?: string;
    fullName?: string;
    email?: string;
    title?: string;
    company?: string;
    linkedinUrl?: string;
    location?: string;
    industry?: string;
}
export interface LeadSearchJob {
    searchId: string;
    provider: LeadSearchProvider;
    status: 'pending' | 'processing' | 'completed' | 'failed';
    results: LeadFinderResult[];
    total?: number;
    error?: string;
}
