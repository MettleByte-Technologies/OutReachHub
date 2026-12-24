import { Router } from 'express';
import { Resend } from 'resend';
import * as store from './campaigns.store.js';
export function createCampaignsRouter() {
    const router = Router();
    router.get('/', async (req, res, next) => {
        try {
            const userId = req.user?.id || 'usr_default';
            const campaigns = await store.listCampaigns(userId);
            return res.json({ campaigns });
        }
        catch (err) {
            return next(err);
        }
    });
    router.post('/', async (req, res, next) => {
        try {
            const userId = req.user?.id || 'usr_default';
            const userEmail = req.user?.email || null;
            const { name, type = 'sequence', fromEmail, displayName, startAt, steps = [], contacts = [], apiKey, } = (req.body || {});
            if (!name || !String(name).trim()) {
                return res.status(400).json({ error: 'Campaign name is required.' });
            }
            if (!fromEmail || !String(fromEmail).trim()) {
                return res.status(400).json({ error: 'Sender email is required.' });
            }
            if (!Array.isArray(steps) || steps.length === 0) {
                return res.status(400).json({ error: 'At least one email step is required.' });
            }
            if (!Array.isArray(contacts) || contacts.length === 0) {
                return res.status(400).json({ error: 'At least one recipient is required.' });
            }
            const campaign = await store.createCampaign({
                userId,
                userEmail,
                name,
                type,
                fromEmail,
                displayName,
                startAt,
                steps,
                contacts,
                apiKey,
            });
            return res.status(201).json({ campaign, message: 'Campaign created and scheduled.' });
        }
        catch (err) {
            return next(err);
        }
    });
    router.get('/:id', async (req, res, next) => {
        try {
            const userId = req.user?.id || 'usr_default';
            const details = await store.getCampaignDetails(userId, String(req.params.id));
            if (!details)
                return res.status(404).json({ error: 'Campaign not found.' });
            return res.json(details);
        }
        catch (err) {
            return next(err);
        }
    });
    router.post('/:id/pause', async (req, res, next) => {
        try {
            const campaign = await store.updateCampaignStatus(req.user?.id || 'usr_default', String(req.params.id), 'Paused');
            if (!campaign)
                return res.status(404).json({ error: 'Campaign not found.' });
            return res.json({ campaign });
        }
        catch (err) {
            return next(err);
        }
    });
    router.post('/:id/resume', async (req, res, next) => {
        try {
            const campaign = await store.updateCampaignStatus(req.user?.id || 'usr_default', String(req.params.id), 'Active');
            if (!campaign)
                return res.status(404).json({ error: 'Campaign not found.' });
            return res.json({ campaign });
        }
        catch (err) {
            return next(err);
        }
    });
    router.post('/:id/stop', async (req, res, next) => {
        try {
            const campaign = await store.updateCampaignStatus(req.user?.id || 'usr_default', String(req.params.id), 'Stopped');
            if (!campaign)
                return res.status(404).json({ error: 'Campaign not found.' });
            return res.json({ campaign });
        }
        catch (err) {
            return next(err);
        }
    });
    router.post('/:id/duplicate', async (req, res, next) => {
        try {
            const campaign = await store.duplicateCampaign(req.user?.id || 'usr_default', String(req.params.id));
            if (!campaign)
                return res.status(404).json({ error: 'Campaign not found.' });
            return res.status(201).json({ campaign });
        }
        catch (err) {
            return next(err);
        }
    });
    router.patch('/:id/steps/:stepNumber', async (req, res, next) => {
        try {
            const ok = await store.updateScheduledStep(req.user?.id || 'usr_default', String(req.params.id), String(req.params.stepNumber), (req.body || {}));
            if (!ok)
                return res.status(404).json({ error: 'Campaign not found.' });
            return res.json({ message: 'Scheduled email updated.' });
        }
        catch (err) {
            return next(err);
        }
    });
    router.delete('/:id', async (req, res, next) => {
        try {
            const deleted = await store.deleteCampaign(req.user?.id || 'usr_default', String(req.params.id));
            if (!deleted)
                return res.status(404).json({ error: 'Campaign not found.' });
            return res.json({ message: 'Campaign deleted.' });
        }
        catch (err) {
            return next(err);
        }
    });
    router.post('/test-email', async (req, res, next) => {
        try {
            const { apiKey, fromEmail, displayName, to, subject, body } = (req.body || {});
            if (!apiKey || !fromEmail || !to || !subject) {
                return res.status(400).json({ error: 'API key, sender email, recipient, and subject are required.' });
            }
            const resend = new Resend(apiKey);
            const fromHeader = displayName ? `${displayName} <${fromEmail}>` : fromEmail;
            const { data, error } = await resend.emails.send({
                from: fromHeader,
                to: [to],
                subject: store.personalizeText(subject, {
                    first_name: 'Test',
                    last_name: 'User',
                    email: to,
                    company_name: 'Acme',
                }),
                html: store.personalizeText(body || '', {
                    first_name: 'Test',
                    last_name: 'User',
                    email: to,
                    company_name: 'Acme',
                }),
            });
            if (error)
                return res.status(400).json({ error: error.message || 'Failed to send test email.' });
            return res.json({ message: 'Test email sent!', id: data?.id });
        }
        catch (err) {
            return next(err);
        }
    });
    return router;
}
