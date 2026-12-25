import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { INSTANTLY_DEPARTMENTS, INSTANTLY_EMPLOYEE_COUNTS, INSTANTLY_INDUSTRIES, INSTANTLY_LEVELS, } from './instantly.service.js';
const ALLOWED_INSTANTLY_INDUSTRIES = new Set(INSTANTLY_INDUSTRIES);
const ALLOWED_INSTANTLY_EMPLOYEE_COUNTS = new Set(INSTANTLY_EMPLOYEE_COUNTS);
const ALLOWED_INSTANTLY_LEVELS = new Set(INSTANTLY_LEVELS);
const ALLOWED_INSTANTLY_DEPARTMENTS = new Set(INSTANTLY_DEPARTMENTS);
const SEARCH_TTL_MS = 30 * 60 * 1000;
const MAX_SEARCHES_PER_USER = 10;
const ALLOWED_COUNTRIES = new Set(['United Kingdom', 'United States', 'India', 'Canada', 'Australia']);
const ALLOWED_COMPANY_TYPES = new Set([
    'Privately held',
    'Public company',
    'Partnership',
    'Self-employed',
    'Nonprofit',
    'Educational',
    'Self-owned',
    'Government agency',
]);
function invalid(message) {
    return Object.assign(new Error(message), { statusCode: 400 });
}
function cleanTextList(value, label) {
    if (value === undefined)
        return [];
    if (!Array.isArray(value) || value.length > 10) {
        throw invalid(`${label} must contain no more than 10 items.`);
    }
    return Array.from(new Set(value.map((item) => {
        if (typeof item !== 'string' || item.trim().length === 0 || item.trim().length > 100) {
            throw invalid(`Each ${label.toLowerCase()} value must be between 1 and 100 characters.`);
        }
        return item.trim();
    })));
}
function cleanAdvancedFilters(value) {
    if (value === undefined)
        return [];
    if (!Array.isArray(value) || value.length > 20) {
        throw invalid('Add no more than 20 advanced search filters.');
    }
    return value.map((raw) => {
        const filter = raw;
        if (!filter ||
            typeof filter !== 'object' ||
            Array.isArray(filter) ||
            !['person', 'experience', 'company', 'predicate'].includes(String(filter.scope)) ||
            typeof filter.field !== 'string' ||
            !/^[A-Za-z_][A-Za-z0-9_.]*$/.test(filter.field) ||
            typeof filter.operator !== 'string' ||
            filter.operator.length > 20 ||
            typeof filter.value !== 'string' ||
            filter.value.trim().length === 0 ||
            filter.value.length > 5000) {
            throw invalid('Each advanced filter must include a supported field, operator, and value.');
        }
        if (filter.subfield !== undefined &&
            (typeof filter.subfield !== 'string' || !/^[A-Za-z_][A-Za-z0-9_.]*$/.test(filter.subfield))) {
            throw invalid('Choose a valid nested search field.');
        }
        return {
            scope: filter.scope,
            field: filter.field,
            operator: filter.operator,
            value: filter.value.trim(),
            ...(filter.subfield ? { subfield: filter.subfield } : {}),
        };
    });
}
function parseEmployeeCount(value, label) {
    if (value === undefined || value === null || value === '')
        return null;
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 1 || number > 10000000) {
        throw invalid(`${label} must be a whole number between 1 and 10,000,000.`);
    }
    return number;
}
export function validateCriteria(rawBody = {}) {
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
        throw invalid('Search criteria must be an object.');
    }
    const body = rawBody;
    const country = body.country === undefined || body.country === '' ? '' : String(body.country).trim();
    if (country && !ALLOWED_COUNTRIES.has(country)) {
        throw invalid('Select a supported country.');
    }
    const industries = cleanTextList(body.industries, 'Industries');
    const jobTitles = cleanTextList(body.jobTitles, 'Job titles');
    const companyTypes = cleanTextList(body.companyTypes, 'Company types');
    const advancedFilters = cleanAdvancedFilters(body.advancedFilters);
    if (companyTypes.some((type) => !ALLOWED_COMPANY_TYPES.has(type))) {
        throw invalid('Select valid company types.');
    }
    const minEmployees = parseEmployeeCount(body.minEmployees, 'Minimum employees');
    const maxEmployees = parseEmployeeCount(body.maxEmployees, 'Maximum employees');
    if (minEmployees !== null && maxEmployees !== null && minEmployees > maxEmployees) {
        throw invalid('Minimum employees cannot exceed maximum employees.');
    }
    const limit = Number(body.limit);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        throw invalid('Choose between 1 and 100 leads.');
    }
    if (!country &&
        !industries.length &&
        !jobTitles.length &&
        !companyTypes.length &&
        minEmployees === null &&
        maxEmployees === null &&
        !advancedFilters.length) {
        throw invalid('Add at least one search filter before finding leads.');
    }
    return {
        country,
        industries,
        jobTitles,
        companyTypes,
        advancedFilters,
        minEmployees,
        maxEmployees,
        limit,
    };
}
export function validateInstantlyCriteria(rawBody = {}) {
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
        throw invalid('Search criteria must be an object.');
    }
    const body = rawBody;
    const country = body.country === undefined || body.country === '' ? '' : String(body.country).trim();
    if (country && !ALLOWED_COUNTRIES.has(country)) {
        throw invalid('Select a supported country.');
    }
    const industries = cleanTextList(body.industries, 'Industries');
    if (industries.some((item) => !ALLOWED_INSTANTLY_INDUSTRIES.has(item))) {
        throw invalid('Select supported Instantly industries.');
    }
    const employeeCounts = cleanTextList(body.employeeCounts, 'Employee counts');
    if (employeeCounts.some((item) => !ALLOWED_INSTANTLY_EMPLOYEE_COUNTS.has(item))) {
        throw invalid('Select valid employee count ranges.');
    }
    const levels = cleanTextList(body.levels, 'Levels');
    if (levels.some((item) => !ALLOWED_INSTANTLY_LEVELS.has(item))) {
        throw invalid('Select valid seniority levels.');
    }
    const departments = cleanTextList(body.departments, 'Departments');
    if (departments.some((item) => !ALLOWED_INSTANTLY_DEPARTMENTS.has(item))) {
        throw invalid('Select valid departments.');
    }
    const jobTitles = cleanTextList(body.jobTitles, 'Job titles');
    const companyNames = cleanTextList(body.companyNames, 'Company names');
    const domains = cleanTextList(body.domains, 'Domains');
    const oneLeadPerCompany = Boolean(body.oneLeadPerCompany);
    if (!country &&
        !industries.length &&
        !employeeCounts.length &&
        !levels.length &&
        !departments.length &&
        !jobTitles.length &&
        !companyNames.length &&
        !domains.length) {
        throw invalid('Add at least one search filter before finding leads.');
    }
    return {
        country,
        industries,
        employeeCounts,
        levels,
        departments,
        jobTitles,
        companyNames,
        domains,
        oneLeadPerCompany,
    };
}
function getUserSearches(searches, userId, now) {
    let userSearches = searches.get(userId);
    if (!userSearches) {
        userSearches = new Map();
        searches.set(userId, userSearches);
    }
    for (const [id, entry] of userSearches) {
        if (entry.expiresAt <= now)
            userSearches.delete(id);
    }
    return userSearches;
}
function makeExportWorkbook(leads) {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Clay Leads');
    const columns = [
        { header: 'Company Name', key: 'companyName', width: 28 },
        { header: 'Website', key: 'website', width: 28 },
        { header: 'Industry', key: 'industry', width: 24 },
        { header: 'Company Type', key: 'companyType', width: 22 },
        { header: 'Employee Count / Size', key: 'employeeCount', width: 22 },
        { header: 'Country', key: 'country', width: 22 },
        { header: 'Contact Name', key: 'contactName', width: 26 },
        { header: 'Job Title', key: 'jobTitle', width: 28 },
        { header: 'Business Email', key: 'businessEmail', width: 32 },
        { header: 'LinkedIn URL', key: 'linkedinUrl', width: 38 },
    ];
    sheet.columns = columns;
    sheet.addRows(leads.map((lead) => Object.fromEntries(columns.map((col) => [col.key, lead[col.key] || 'N/A']))));
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).alignment = { vertical: 'middle' };
    sheet.autoFilter = { from: 'A1', to: 'J1' };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    return workbook;
}
function makeInstantlyExportWorkbook(leads) {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Instantly Leads');
    const columns = [
        { header: 'Company Name', key: 'companyName', width: 28 },
        { header: 'Website', key: 'website', width: 28 },
        { header: 'Contact Name', key: 'contactName', width: 26 },
        { header: 'Job Title', key: 'jobTitle', width: 28 },
        { header: 'Location', key: 'location', width: 32 },
        { header: 'LinkedIn URL', key: 'linkedinUrl', width: 38 },
    ];
    sheet.columns = columns;
    sheet.addRows(leads.map((lead) => Object.fromEntries(columns.map((col) => [col.key, lead[col.key] || 'N/A']))));
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).alignment = { vertical: 'middle' };
    sheet.autoFilter = { from: 'A1', to: 'F1' };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    return workbook;
}
export function createLeadFinderController({ clayService, instantlyService, linkedinService, now = () => Date.now(), }) {
    const searches = new Map();
    const instantlySearches = new Map();
    function getSearch(req, res) {
        const userId = req.user?.id;
        if (!userId) {
            res.status(401).json({ error: 'Authentication required. Please log in.' });
            return null;
        }
        const userSearches = getUserSearches(searches, String(userId), now());
        const search = userSearches.get(String(req.params.searchId));
        if (!search) {
            res.status(404).json({ error: 'This search has expired or could not be found.' });
            return null;
        }
        return { userSearches, search };
    }
    function handleError(error, res, next) {
        const err = error;
        if (Number.isInteger(err.statusCode)) {
            if (err.retryAfterSeconds)
                res.set('Retry-After', String(err.retryAfterSeconds));
            return res.status(err.statusCode).json({
                error: err.message,
                ...(err.retryAfterSeconds ? { retryAfterSeconds: err.retryAfterSeconds } : {}),
            });
        }
        return next(error);
    }
    async function exportSearch(req, res, next, selectedIds = []) {
        const found = getSearch(req, res);
        if (!found)
            return;
        try {
            const { leads } = found.search;
            let exportLeads = leads;
            if (selectedIds.length > 0) {
                const selected = new Set(selectedIds.map(String));
                if (Array.from(selected).some((id) => !leads.some((lead) => lead.id === id))) {
                    return res.status(400).json({ error: 'Selected leads do not belong to this search.' });
                }
                exportLeads = leads.filter((lead) => selected.has(String(lead.id)));
            }
            const workbook = makeExportWorkbook(exportLeads);
            const buffer = await workbook.xlsx.writeBuffer();
            const country = found.search.country
                ? found.search.country.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '')
                : 'All_Countries';
            const fileName = `Clay_Leads_${country}_${new Date(now()).toISOString().slice(0, 10)}.xlsx`;
            res.set({
                'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': `attachment; filename="${fileName}"`,
            });
            return res.send(Buffer.from(buffer));
        }
        catch (error) {
            return next(error);
        }
    }
    async function exportInstantlySearch(req, res, next, selectedIds = []) {
        const userId = req.user?.id;
        if (!userId)
            return res.status(401).json({ error: 'Authentication required. Please log in.' });
        const userSearches = getUserSearches(instantlySearches, String(userId), now());
        const search = userSearches.get(String(req.params.searchId));
        if (!search)
            return res.status(404).json({ error: 'This search has expired or could not be found.' });
        try {
            const { leads } = search;
            let exportLeads = leads;
            if (selectedIds.length > 0) {
                const selected = new Set(selectedIds.map(String));
                if (Array.from(selected).some((id) => !leads.some((lead) => lead.id === id))) {
                    return res.status(400).json({ error: 'Selected leads do not belong to this search.' });
                }
                exportLeads = leads.filter((lead) => selected.has(String(lead.id)));
            }
            const workbook = makeInstantlyExportWorkbook(exportLeads);
            const buffer = await workbook.xlsx.writeBuffer();
            const country = search.country
                ? search.country.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '')
                : 'All_Countries';
            const fileName = `Instantly_Leads_${country}_${new Date(now()).toISOString().slice(0, 10)}.xlsx`;
            res.set({
                'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': `attachment; filename="${fileName}"`,
            });
            return res.send(Buffer.from(buffer));
        }
        catch (error) {
            return next(error);
        }
    }
    return {
        async getIndustries(req, res, next) {
            if (!req.user?.id)
                return res.status(401).json({ error: 'Authentication required. Please log in.' });
            try {
                return res.json({ industries: await clayService.getIndustryOptions() });
            }
            catch (error) {
                return handleError(error, res, next);
            }
        },
        async getFields(req, res, next) {
            if (!req.user?.id)
                return res.status(401).json({ error: 'Authentication required. Please log in.' });
            try {
                return res.json({ groups: await clayService.getSearchFieldCatalog() });
            }
            catch (error) {
                return handleError(error, res, next);
            }
        },
        async searchClay(req, res, next) {
            try {
                if (!req.user?.id)
                    return res.status(401).json({ error: 'Authentication required. Please log in.' });
                const criteria = validateCriteria(req.body);
                const result = await clayService.search(criteria);
                const searchId = crypto.randomUUID();
                const userSearches = getUserSearches(searches, String(req.user.id), now());
                userSearches.set(searchId, {
                    leads: result.leads,
                    hasMore: result.hasMore,
                    country: criteria.country,
                    expiresAt: now() + SEARCH_TTL_MS,
                });
                while (userSearches.size > MAX_SEARCHES_PER_USER) {
                    const firstKey = userSearches.keys().next().value;
                    if (firstKey)
                        userSearches.delete(firstKey);
                }
                return res.json({
                    searchId,
                    total: result.leads.length,
                    leads: result.leads,
                    hasMore: result.hasMore,
                });
            }
            catch (error) {
                return handleError(error, res, next);
            }
        },
        getClaySearch(req, res) {
            const found = getSearch(req, res);
            if (!found)
                return;
            return res.json({
                searchId: req.params.searchId,
                total: found.search.leads.length,
                leads: found.search.leads,
                hasMore: found.search.hasMore,
            });
        },
        exportClayGet(req, res, next) {
            return exportSearch(req, res, next);
        },
        exportClayPost(req, res, next) {
            const selectedIds = req.body?.selectedIds;
            const found = getSearch(req, res);
            if (!found)
                return;
            if (selectedIds !== undefined && (!Array.isArray(selectedIds) || selectedIds.length > found.search.leads.length)) {
                return res.status(400).json({ error: 'Selected leads are invalid.' });
            }
            return exportSearch(req, res, next, Array.isArray(selectedIds) ? selectedIds : []);
        },
        async searchInstantly(req, res, next) {
            try {
                if (!req.user?.id)
                    return res.status(401).json({ error: 'Authentication required. Please log in.' });
                const criteria = validateInstantlyCriteria(req.body);
                const result = await instantlyService.search(criteria);
                const searchId = crypto.randomUUID();
                const userSearches = getUserSearches(instantlySearches, String(req.user.id), now());
                userSearches.set(searchId, {
                    leads: result.leads,
                    country: criteria.country,
                    expiresAt: now() + SEARCH_TTL_MS,
                });
                while (userSearches.size > MAX_SEARCHES_PER_USER) {
                    const firstKey = userSearches.keys().next().value;
                    if (firstKey)
                        userSearches.delete(firstKey);
                }
                return res.json({
                    searchId,
                    total: result.leads.length,
                    totalAvailable: result.totalAvailable,
                    leads: result.leads,
                });
            }
            catch (error) {
                return handleError(error, res, next);
            }
        },
        exportInstantlyGet(req, res, next) {
            return exportInstantlySearch(req, res, next);
        },
        exportInstantlyPost(req, res, next) {
            const userId = req.user?.id;
            if (!userId)
                return res.status(401).json({ error: 'Authentication required. Please log in.' });
            const userSearches = getUserSearches(instantlySearches, String(userId), now());
            const search = userSearches.get(String(req.params.searchId));
            if (!search)
                return res.status(404).json({ error: 'This search has expired or could not be found.' });
            const selectedIds = req.body?.selectedIds;
            if (selectedIds !== undefined && (!Array.isArray(selectedIds) || selectedIds.length > search.leads.length)) {
                return res.status(400).json({ error: 'Selected leads are invalid.' });
            }
            return exportInstantlySearch(req, res, next, Array.isArray(selectedIds) ? selectedIds : []);
        },
        async searchUnified(req, res, next) {
            try {
                if (!req.user?.id)
                    return res.status(401).json({ error: 'Authentication required. Please log in.' });
                const userId = String(req.user.id);
                const criteria = validateCriteria(req.body);
                const rawBody = (req.body || {});
                const explicitLinkedinUrl = typeof rawBody.linkedinUrl === 'string' ? rawBody.linkedinUrl.trim() : '';
                const targetLimit = criteria.limit;
                const steps = [];
                const collected = [];
                const seenKeys = new Set();
                const addUniqueLeads = (items, source) => {
                    let added = 0;
                    for (const item of items) {
                        if (collected.length >= targetLimit)
                            break;
                        const li = String(item.linkedinUrl || '').trim().toLowerCase().replace(/\/+$/, '');
                        const nameCo = [item.contactName, item.companyName]
                            .map((v) => String(v || '').trim().toLowerCase())
                            .filter(Boolean)
                            .join('|');
                        const dedupeKey = li || nameCo;
                        if (dedupeKey && seenKeys.has(dedupeKey))
                            continue;
                        if (dedupeKey)
                            seenKeys.add(dedupeKey);
                        collected.push({ ...item, source });
                        added++;
                    }
                    return added;
                };
                // Step 1: LinkedIn
                if (!linkedinService) {
                    steps.push({
                        provider: 'linkedin',
                        status: 'skipped',
                        count: 0,
                        message: 'LinkedIn search service is not configured.',
                    });
                }
                else {
                    const liParams = new URLSearchParams();
                    if (criteria.jobTitles.length > 0) {
                        liParams.set('titleFreeText', criteria.jobTitles.join(' OR '));
                    }
                    const kw = [...criteria.industries, criteria.country].filter(Boolean).join(' ');
                    if (kw) {
                        liParams.set('keywords', kw);
                    }
                    const searchUrl = explicitLinkedinUrl ||
                        (liParams.toString()
                            ? `https://www.linkedin.com/search/results/people/?${liParams.toString()}`
                            : '');
                    if (!searchUrl) {
                        steps.push({
                            provider: 'linkedin',
                            status: 'skipped',
                            count: 0,
                            message: 'No keywords or LinkedIn URL available for LinkedIn search.',
                        });
                    }
                    else {
                        try {
                            const liRes = await linkedinService.searchLeadsFromUrl({
                                url: searchUrl,
                                category: 'people',
                                maxResults: targetLimit,
                                userId,
                            });
                            const titleFilters = criteria.jobTitles.map((t) => t.trim().toLowerCase()).filter(Boolean);
                            const normalizedLi = (liRes.leads || [])
                                .map((l, idx) => ({
                                id: String(l.publicIdentifier || l.profileUrl || `li-${idx}`),
                                companyName: null,
                                website: null,
                                industry: null,
                                companyType: null,
                                employeeCount: null,
                                country: criteria.country || null,
                                location: l.location || null,
                                contactName: l.name || l.publicIdentifier || null,
                                jobTitle: l.headline || null,
                                businessEmail: null,
                                linkedinUrl: l.profileUrl || null,
                            }))
                                .filter((item) => {
                                if (titleFilters.length === 0)
                                    return true;
                                const title = String(item.jobTitle || '').toLowerCase();
                                return titleFilters.some((t) => title.includes(t));
                            });
                            const added = addUniqueLeads(normalizedLi, 'linkedin');
                            steps.push({ provider: 'linkedin', status: 'completed', count: added });
                        }
                        catch (err) {
                            steps.push({
                                provider: 'linkedin',
                                status: 'failed',
                                count: 0,
                                message: err instanceof Error ? err.message : 'LinkedIn search failed.',
                            });
                        }
                    }
                }
                // Step 2: Clay (only if LinkedIn returned fewer than targetLimit)
                if (collected.length >= targetLimit) {
                    steps.push({
                        provider: 'clay',
                        status: 'skipped',
                        count: 0,
                        message: 'Limit already reached by LinkedIn.',
                    });
                }
                else {
                    try {
                        const clayRes = await clayService.search(criteria);
                        const added = addUniqueLeads(clayRes.leads, 'clay');
                        steps.push({ provider: 'clay', status: 'completed', count: added });
                    }
                    catch (err) {
                        steps.push({
                            provider: 'clay',
                            status: 'failed',
                            count: 0,
                            message: err instanceof Error ? err.message : 'Clay search failed.',
                        });
                    }
                }
                // Step 3: Instantly (only if still below targetLimit)
                if (collected.length >= targetLimit) {
                    steps.push({
                        provider: 'instantly',
                        status: 'skipped',
                        count: 0,
                        message: 'Limit already reached by previous providers.',
                    });
                }
                else {
                    const compatibleIndustries = criteria.industries.filter((i) => ALLOWED_INSTANTLY_INDUSTRIES.has(i));
                    const hasInstantlyFilter = Boolean(criteria.country || compatibleIndustries.length || criteria.jobTitles.length);
                    if (!hasInstantlyFilter) {
                        steps.push({
                            provider: 'instantly',
                            status: 'skipped',
                            count: 0,
                            message: 'No Instantly-compatible filters provided.',
                        });
                    }
                    else {
                        try {
                            const instRes = await instantlyService.search({
                                country: criteria.country,
                                industries: compatibleIndustries,
                                employeeCounts: [],
                                levels: [],
                                departments: [],
                                jobTitles: criteria.jobTitles,
                                companyNames: [],
                                domains: [],
                                oneLeadPerCompany: false,
                            });
                            const added = addUniqueLeads(instRes.leads, 'instantly');
                            steps.push({ provider: 'instantly', status: 'completed', count: added });
                        }
                        catch (err) {
                            steps.push({
                                provider: 'instantly',
                                status: 'failed',
                                count: 0,
                                message: err instanceof Error ? err.message : 'Instantly search failed.',
                            });
                        }
                    }
                }
                const searchId = crypto.randomUUID();
                const userSearches = getUserSearches(searches, userId, now());
                userSearches.set(searchId, {
                    leads: collected,
                    hasMore: false,
                    country: criteria.country,
                    expiresAt: now() + SEARCH_TTL_MS,
                });
                while (userSearches.size > MAX_SEARCHES_PER_USER) {
                    const firstKey = userSearches.keys().next().value;
                    if (firstKey)
                        userSearches.delete(firstKey);
                }
                return res.json({
                    searchId,
                    total: collected.length,
                    leads: collected,
                    steps,
                });
            }
            catch (error) {
                return handleError(error, res, next);
            }
        },
    };
}
