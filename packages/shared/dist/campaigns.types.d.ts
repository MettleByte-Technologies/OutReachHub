export type CampaignStatus = 'draft' | 'active' | 'paused' | 'stopped' | 'completed';
export interface CampaignStep {
    id?: string;
    campaignId?: string;
    stepNumber: number;
    subject: string;
    body: string;
    delayDays: number;
}
export interface CampaignEnrollment {
    id?: string;
    campaignId: string;
    email: string;
    name?: string | null;
    status: 'active' | 'paused' | 'completed' | 'bounced' | 'unsubscribed' | 'stopped';
    currentStep: number;
    nextSendAt?: string | null;
}
export interface Campaign {
    id: string;
    userId: string;
    name: string;
    status: CampaignStatus;
    fromEmail?: string;
    fromName?: string;
    steps?: CampaignStep[];
    enrolledCount?: number;
    createdAt: string;
    updatedAt: string;
}
export interface CreateCampaignRequest {
    name: string;
    fromEmail?: string;
    fromName?: string;
    steps: CampaignStep[];
    recipients: Array<{
        email: string;
        name?: string;
        variables?: Record<string, string>;
    }>;
}
export interface UpdateStepRequest {
    subject?: string;
    body?: string;
    delayDays?: number;
}
export interface TestEmailRequest {
    to: string;
    subject: string;
    body: string;
    fromEmail?: string;
    fromName?: string;
}
