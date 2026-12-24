import { getAllFaqs } from './faq.repo.js';

export interface FaqGroup {
  category: string;
  items: Array<{ id: string; question: string; answer: string }>;
}

export async function getFaqsGrouped(): Promise<FaqGroup[]> {
  const rows = await getAllFaqs();
  const grouped: Record<string, Array<{ id: string; question: string; answer: string }>> = {};

  for (const row of rows) {
    if (!grouped[row.category]) {
      grouped[row.category] = [];
    }
    grouped[row.category].push({
      id: row.id,
      question: row.question,
      answer: row.answer,
    });
  }

  return Object.entries(grouped).map(([category, items]) => ({ category, items }));
}
