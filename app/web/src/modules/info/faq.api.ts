import { apiClient } from '@/shared/api/client';

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface FaqGroup {
  category: string;
  items: FaqItem[];
}

export interface FaqResponse {
  categories: FaqGroup[];
}

export const faqApi = {
  getFaqs: () => apiClient.get<FaqResponse>('/api/faq', { skipAuthHandler: true }),
};
