export type EmailEventType = 'sent' | 'delivered' | 'delivery_delayed' | 'complained' | 'bounced' | 'opened' | 'clicked';
export interface TrackedEmail {
    id: string;
    userId: string;
    resendId?: string | null;
    recipientEmail: string;
    subject: string;
    status: EmailEventType | string;
    opensCount: number;
    clicksCount: number;
    sentAt: string;
    lastEventAt?: string | null;
}
export interface TrackingStats {
    totalSent: number;
    delivered: number;
    opened: number;
    clicked: number;
    bounced: number;
    complained: number;
    openRate: number;
    clickRate: number;
}
export interface ResendWebhookPayload {
    type: string;
    created_at: string;
    data: {
        email_id: string;
        from?: string;
        to?: string[];
        subject?: string;
        [key: string]: unknown;
    };
}
