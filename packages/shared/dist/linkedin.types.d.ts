export interface LinkedInAccountStatus {
    connected: boolean;
    accountId?: string | null;
    profileName?: string | null;
    status?: string;
}
export interface LinkedInProfile {
    id?: string;
    profileUrl: string;
    publicIdentifier?: string;
    name?: string;
    firstName?: string;
    lastName?: string;
    company?: string;
    title?: string;
    note?: string;
}
export interface LinkedInRequestItem {
    id: string;
    userId: string;
    profileUrl: string;
    name?: string | null;
    company?: string | null;
    note?: string | null;
    status: 'pending' | 'sent' | 'accepted' | 'failed';
    sentAt?: string | null;
    createdAt: string;
}
export interface LinkedInOutreachHistoryItem {
    id: string;
    userId: string;
    profileUrl: string;
    name?: string | null;
    action: 'invite' | 'message' | 'follow_up';
    status: string;
    timestamp: string;
}
export interface AutomationStatus {
    running: boolean;
    processedCount: number;
    remainingCount: number;
    lastRunAt?: string | null;
}
