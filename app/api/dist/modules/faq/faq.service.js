import { getAllFaqs } from './faq.repo.js';
export async function getFaqsGrouped() {
    const rows = await getAllFaqs();
    const grouped = {};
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
