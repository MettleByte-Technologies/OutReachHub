import express from 'express';
import request from 'supertest';
import { createLeadFinderRouter, validateCriteria, validateInstantlyCriteria, } from '../modules/lead-finder/lead-finder.routes.js';
import { buildClayQuery, createClayService } from '../modules/lead-finder/clay.service.js';
import { buildInstantlyPayload, createInstantlyService } from '../modules/lead-finder/instantly.service.js';
function validCriteria(overrides = {}) {
    return {
        country: '',
        industries: ['Retail'],
        companyTypes: ['Privately held'],
        minEmployees: 10,
        maxEmployees: 500,
        jobTitles: ['Founder', 'CEO'],
        limit: 10,
        ...overrides,
    };
}
function apiResponse(payload, status = 200) {
    return {
        ok: status >= 200 && status < 300,
        status,
        headers: { get: () => null },
        json: async () => payload,
    };
}
describe('Clay & Instantly Lead Finder', () => {
    test('requires at least one search filter for Clay', () => {
        expect(() => validateCriteria({ limit: 10 })).toThrow(/at least one search filter/i);
    });
    test('rejects invalid company-size ranges', () => {
        expect(() => validateCriteria(validCriteria({ minEmployees: 500, maxEmployees: 10 }))).toThrow(/minimum employees cannot exceed/i);
    });
    test('builds Clay query string from criteria', () => {
        const query = buildClayQuery({
            country: 'United States',
            industries: ['Retail'],
            companyTypes: ['Privately held'],
            minEmployees: 10,
            maxEmployees: 500,
            jobTitles: ['CEO'],
            advancedFilters: [],
            limit: 10,
        });
        expect(query).toContain('select from people where');
        expect(query).toContain('job_title in ("CEO")');
    });
    test('builds Instantly payload and validates criteria', () => {
        const criteria = validateInstantlyCriteria({
            country: 'United States',
            industries: ['Retail'],
            jobTitles: ['Founder'],
        });
        const payload = buildInstantlyPayload(criteria);
        expect(payload.search_filters).toHaveProperty('title');
        expect(payload.search_filters).toHaveProperty('industry');
    });
    test('routes Clay search and export through Express router', async () => {
        const app = express();
        app.use(express.json());
        app.use((req, _res, next) => {
            req.user = { id: 'usr_1', email: 'user@example.com' };
            next();
        });
        let lastSourceType = 'people';
        const clayService = createClayService({
            apiKey: 'clay_test',
            fetchImpl: async (url, init) => {
                const u = String(url);
                if (u.includes('/reference')) {
                    return apiResponse({
                        reference: '- industry (string, enum): Main industry. Values: "Retail"\n## Value lists\n',
                    });
                }
                if (u.endsWith('/search/query-mode')) {
                    const body = JSON.parse(String(init?.body || '{}'));
                    lastSourceType = body.query?.startsWith('select from companies') ? 'companies' : 'people';
                    return apiResponse({ search_id: `s_${lastSourceType}`, source_type: lastSourceType });
                }
                if (u.includes('/run')) {
                    if (lastSourceType === 'companies') {
                        return apiResponse({ source_type: 'companies', has_more: false, data: [] });
                    }
                    return apiResponse({
                        source_type: 'people',
                        has_more: false,
                        data: [
                            {
                                clay_profile_id: 1,
                                name: 'Jane Doe',
                                linkedin_url: 'https://linkedin.com/in/janedoe',
                                matched_experiences: [{ is_current: true, title: 'CEO', company: 'Acme', company_domain: 'acme.com' }],
                            },
                        ],
                    });
                }
                return apiResponse({ source_type: 'companies', has_more: false, data: [] });
            },
        });
        const instantlyService = createInstantlyService({
            apiKey: 'inst_test',
            fetchImpl: async () => apiResponse({ leads: [], number_of_leads: 0 }),
        });
        app.use('/api/leads', createLeadFinderRouter({ clayService, instantlyService }));
        const searchRes = await request(app).post('/api/leads/search').send(validCriteria());
        expect(searchRes.status).toBe(200);
        expect(searchRes.body.total).toBe(1);
        expect(searchRes.body.leads[0].contactName).toBe('Jane Doe');
    });
});
