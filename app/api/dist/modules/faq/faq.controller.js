import { getFaqsGrouped } from './faq.service.js';
export async function getFaqsHandler(_req, res, next) {
    try {
        const categories = await getFaqsGrouped();
        res.json({ categories });
    }
    catch (err) {
        next(err);
    }
}
