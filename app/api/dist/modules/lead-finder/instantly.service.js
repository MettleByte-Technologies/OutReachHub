import { env } from '../../config/env.js';
const INSTANTLY_API_URL = 'https://api.instantly.ai/api/v2/supersearch-enrichment/preview-leads-from-supersearch';
export const INSTANTLY_INDUSTRIES = [
    'Software & Internet',
    'Business Services',
    'Financial Services',
    'Retail',
    'Manufacturing',
    'Media & Entertainment',
    'Real Estate & Construction',
    'Education',
    'Consumer Services',
    'Telecommunications',
    'Energy & Utilities',
    'Government',
    'Non-Profit',
];
export const INSTANTLY_EMPLOYEE_COUNTS = [
    '0 - 25',
    '25 - 100',
    '100 - 250',
    '250 - 1000',
    '1K - 10K',
];
export const INSTANTLY_LEVELS = [
    'C-Level',
    'VP-Level',
    'Director-Level',
    'Manager-Level',
    'Owner',
    'Partner',
    'Staff',
];
export const INSTANTLY_DEPARTMENTS = [
    'Sales',
    'Marketing',
    'Engineering',
    'Operations',
    'Human Resources',
    'Support',
];
export class InstantlyApiError extends Error {
    statusCode;
    retryAfterSeconds;
    constructor(message, statusCode = 502, retryAfterSeconds = null) {
        super(message);
        this.name = 'InstantlyApiError';
        this.statusCode = statusCode;
        this.retryAfterSeconds = retryAfterSeconds;
    }
}
function sanitizeMessage(message, apiKey) {
    if (typeof message !== 'string')
        return '';
    const normalized = message
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return (apiKey ? normalized.split(apiKey).join('[redacted]') : normalized).slice(0, 240);
}
function normalizeLinkedInUrl(raw) {
    const value = String(raw || '').trim();
    if (!value)
        return null;
    if (/^https?:\/\//i.test(value))
        return value;
    return `https://${value.replace(/^\/+/, '')}`;
}
export function buildInstantlyPayload(criteria) {
    const searchFilters = {};
    if (criteria.jobTitles?.length) {
        searchFilters.title = { include: criteria.jobTitles, exclude: [] };
    }
    if (criteria.country) {
        searchFilters.company_locations = { include: [{ country: criteria.country }], exclude: [] };
    }
    if (criteria.industries?.length) {
        searchFilters.industry = { include: criteria.industries, exclude: [] };
    }
    if (criteria.employeeCounts?.length) {
        searchFilters.employeeCount = criteria.employeeCounts;
    }
    if (criteria.levels?.length) {
        searchFilters.level = criteria.levels;
    }
    if (criteria.departments?.length) {
        searchFilters.department = criteria.departments;
    }
    if (criteria.companyNames?.length) {
        searchFilters.company_name = { include: criteria.companyNames, exclude: [] };
    }
    if (criteria.domains?.length) {
        searchFilters.domains = criteria.domains;
    }
    return {
        search_filters: searchFilters,
        skip_owned_leads: false,
        show_one_lead_per_company: Boolean(criteria.oneLeadPerCompany),
    };
}
function normalizeInstantlyLead(lead, index) {
    const fullName = lead.fullName ||
        [lead.firstName, lead.lastName].filter(Boolean).join(' ').trim() ||
        null;
    const linkedinUrl = normalizeLinkedInUrl(lead.linkedIn);
    const idSource = [
        lead.companyId || '',
        lead.companyDomain || '',
        linkedinUrl || '',
        fullName || '',
        String(index),
    ].join('|');
    return {
        id: idSource,
        companyName: lead.companyName || null,
        website: lead.companyDomain || null,
        contactName: fullName,
        jobTitle: lead.jobTitle || null,
        location: lead.location || null,
        linkedinUrl,
    };
}
export function createInstantlyService(config = {}) {
    const apiKey = config.apiKey ?? env.INSTANTLY_API_KEY;
    const fetchImpl = config.fetchImpl ?? global.fetch;
    const timeoutMs = config.timeoutMs ?? 15000;
    const logger = config.logger ?? console;
    return {
        async search(criteria) {
            if (!apiKey) {
                throw new InstantlyApiError('Instantly is not configured. Add INSTANTLY_API_KEY to the server environment.', 503);
            }
            if (typeof fetchImpl !== 'function') {
                throw new InstantlyApiError('This server does not support outbound Instantly API requests.', 503);
            }
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), timeoutMs);
            try {
                const response = await fetchImpl(INSTANTLY_API_URL, {
                    method: 'POST',
                    signal: controller.signal,
                    headers: {
                        Authorization: `Bearer ${apiKey}`,
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                    },
                    body: JSON.stringify(buildInstantlyPayload(criteria)),
                });
                let payload = {};
                try {
                    payload = (await response.json());
                }
                catch {
                    if (response.ok) {
                        throw new InstantlyApiError('Instantly returned an unreadable response. Please try again.', 502);
                    }
                }
                if (!response.ok) {
                    if (response.status === 401 || response.status === 403) {
                        throw new InstantlyApiError('Instantly rejected the API key. Check that it is valid.', 502);
                    }
                    if (response.status === 402) {
                        throw new InstantlyApiError('The Instantly search quota or plan limit has been reached.', 429);
                    }
                    if (response.status === 429) {
                        const retryAfter = Number(response.headers.get('retry-after'));
                        throw new InstantlyApiError('Instantly is rate limiting searches. Wait briefly, then try again.', 429, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null);
                    }
                    if (response.status === 400 || response.status === 422) {
                        const rawMsg = Array.isArray(payload.message)
                            ? payload.message.join('; ')
                            : payload.message;
                        const detail = sanitizeMessage(rawMsg, apiKey);
                        throw new InstantlyApiError(detail
                            ? `Instantly rejected the search query: ${detail}`
                            : 'Instantly rejected the search query. Review the filters and try again.', response.status);
                    }
                    if (response.status >= 500) {
                        throw new InstantlyApiError('Instantly is temporarily unavailable. Please try again shortly.', 502);
                    }
                    throw new InstantlyApiError('Instantly could not complete this search.', 502);
                }
                const rawLeads = Array.isArray(payload.leads) ? payload.leads : [];
                const leads = rawLeads.map((item, idx) => normalizeInstantlyLead(item, idx));
                logger.info('[Instantly] Lead search completed', {
                    resultCount: leads.length,
                    totalAvailable: payload.number_of_leads || leads.length,
                });
                return {
                    leads,
                    totalAvailable: Number(payload.number_of_leads) || leads.length,
                };
            }
            catch (error) {
                if (error instanceof InstantlyApiError)
                    throw error;
                if (error.name === 'AbortError') {
                    throw new InstantlyApiError('Instantly search timed out. Please try again.', 504);
                }
                throw new InstantlyApiError('Could not connect to Instantly. Check the server connection and try again.', 502);
            }
            finally {
                clearTimeout(timeout);
            }
        },
    };
}
