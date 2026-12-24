export type LeadStatus = 'new' | 'contacted' | 'opened' | 'clicked' | 'replied' | 'connected' | 'bounced' | 'suppressed';
export interface LeadTrackerItem {
    id: string;
    userId: string;
    email?: string | null;
    linkedinUrl?: string | null;
    name?: string | null;
    company?: string | null;
    status: LeadStatus;
    emailEventsCount?: number;
    linkedinStatus?: string | null;
    suppressed?: boolean;
    updatedAt: string;
}
export interface SuppressLeadRequest {
    email: string;
    reason?: string;
}
export interface LinkLeadRequest {
    email?: string;
    linkedinUrl?: string;
    name?: string;
    company?: string;
}
