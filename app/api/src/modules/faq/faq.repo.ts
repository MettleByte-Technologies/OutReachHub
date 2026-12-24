import { getPool } from '../../config/db.js';

export interface FaqRow {
  id: string;
  category: string;
  question: string;
  answer: string;
  sort_order: number;
}

const MOCK_FAQS: FaqRow[] = [
  {
    id: 'faq-1',
    category: 'Getting Started',
    question: 'How does OutReachHub work?',
    answer: 'OutReachHub combines bulk email sending via Resend, automated email sequences, LinkedIn outreach via Unipile, and lead discovery in a single workspace.',
    sort_order: 1,
  },
  {
    id: 'faq-2',
    category: 'Email Outreach',
    question: 'How do I track email opens and clicks?',
    answer: 'Configure your Resend webhook to point to /api/webhook on your OutReachHub server to automatically record deliveries, opens, clicks, and complaints.',
    sort_order: 2,
  },
  {
    id: 'faq-3',
    category: 'LinkedIn',
    question: 'How do I connect my LinkedIn account?',
    answer: 'Use the LinkedIn page to connect via Unipile hosted onboarding or your Unipile API key and account ID.',
    sort_order: 3,
  },
];

export async function getAllFaqs(): Promise<FaqRow[]> {
  const pool = getPool();
  if (!pool) {
    return MOCK_FAQS;
  }

  const { rows } = await pool.query<FaqRow>(`SELECT * FROM fn_faq_list_active()`);
  return rows;
}
