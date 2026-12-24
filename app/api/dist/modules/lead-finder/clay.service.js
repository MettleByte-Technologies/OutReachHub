import { env } from '../../config/env.js';
const CLAY_API_URL = 'https://api.clay.com/public/v0';
const PAGE_SIZE = 50;
const QUERY_REFERENCE_CACHE_MS = 60 * 60 * 1000;
const CLAY_COMPANY_TYPES = {
    'Privately held': 'Privately Held',
    'Public company': 'Public Company',
    Partnership: 'Partnership',
    'Self-employed': 'Self Employed',
    Nonprofit: 'Non Profit',
    Educational: 'Educational',
    'Self-owned': 'Self Owned',
    'Government agency': 'Government Agency',
};
export class ClayApiError extends Error {
    statusCode;
    retryAfterSeconds;
    constructor(message, statusCode = 502, retryAfterSeconds = null) {
        super(message);
        this.name = 'ClayApiError';
        this.statusCode = statusCode;
        this.retryAfterSeconds = retryAfterSeconds;
    }
}
function quote(value) {
    return JSON.stringify(value);
}
function clayCompanyType(type) {
    return CLAY_COMPANY_TYPES[type] || type;
}
function operatorsForField(name, type) {
    if (type.includes('tuple array'))
        return [];
    if (name === 'products_and_services')
        return ['is_similar_to'];
    if (type.includes('enum'))
        return ['=', '!=', 'in', 'not_in'];
    if (type.includes('boolean'))
        return ['=', '!='];
    if (type.includes('number') || type.includes('year') || type.includes('month')) {
        return ['=', '!=', '<', '<=', '>', '>='];
    }
    if (type.includes('array'))
        return ['=', '!=', 'in', 'not_in'];
    return ['=', '!=', 'contains', 'starts_with', 'ends_with', 'in', 'not_in', 'is_similar_to'];
}
function parseQuotedValues(valueText) {
    return Array.from(valueText.matchAll(/"((?:\\.|[^"\\])*)"/g), (match) => JSON.parse(`"${match[1]}"`));
}
function parseIndustryOptions(reference) {
    const industryField = String(reference)
        .split(/\r?\n/)
        .find((line) => /^- industry \(string, enum\):/.test(line));
    if (!industryField)
        return [];
    const valuesMarker = industryField.indexOf('Values:');
    if (valuesMarker < 0)
        return [];
    return parseQuotedValues(industryField.slice(valuesMarker + 'Values:'.length));
}
function parseSearchFieldCatalog(reference) {
    const lines = String(reference).split(/\r?\n/);
    const valueLists = new Map();
    let currentValueList = null;
    let inValueLists = false;
    for (const line of lines) {
        if (line.startsWith('## Value lists')) {
            inValueLists = true;
            continue;
        }
        if (!inValueLists)
            continue;
        const heading = line.match(/^### (.+)$/);
        if (heading) {
            currentValueList = heading[1];
        }
        else if (currentValueList && line.trim().startsWith('"')) {
            valueLists.set(currentValueList, parseQuotedValues(line));
        }
    }
    const groups = [];
    let currentGroup = null;
    let currentField = null;
    for (const line of lines) {
        if (line.startsWith('## Value lists'))
            break;
        const heading = line.match(/^### (.+)$/);
        if (heading) {
            const title = heading[1];
            const scope = title.startsWith('People fields')
                ? 'person'
                : title.startsWith('Experience fields')
                    ? 'experience'
                    : title.startsWith('Companies fields')
                        ? 'company'
                        : title.startsWith('People predicate fields')
                            ? 'predicate'
                            : null;
            currentGroup = { title, scope, fields: [] };
            groups.push(currentGroup);
            currentField = null;
            continue;
        }
        const field = line.match(/^- ([A-Za-z_][A-Za-z0-9_.]*) \(([^)]+)\):\s*(.*)$/);
        if (field && currentGroup) {
            const description = field[3].replace(/\s+(Values|Common):.*$/, '').trim();
            const currentFieldValues = field[3].match(/Values:\s*(.*)$/);
            const valueListReference = currentFieldValues && currentFieldValues[1].match(/^see "([^"]+)"/i);
            let enumValues = currentFieldValues
                ? valueListReference
                    ? valueLists.get(valueListReference[1]) || []
                    : parseQuotedValues(currentFieldValues[1])
                : [];
            if (enumValues.length > 500)
                enumValues = [];
            currentField = {
                name: field[1],
                type: field[2],
                description,
                operators: operatorsForField(field[1], field[2]),
                subfields: [],
                ...(enumValues.length ? { enumValues } : {}),
            };
            currentGroup.fields.push(currentField);
            continue;
        }
        const subfield = line.match(/^  - ([A-Za-z_][A-Za-z0-9_.]*) \(([^)]+)\):\s*(.*)$/);
        if (subfield && currentField && currentField.type.includes('tuple array')) {
            const description = subfield[3].replace(/\s+(Values|Common):.*$/, '').trim();
            const currentFieldValues = subfield[3].match(/Values:\s*(.*)$/);
            const valueListReference = currentFieldValues && currentFieldValues[1].match(/^see "([^"]+)"/i);
            let enumValues = currentFieldValues
                ? valueListReference
                    ? valueLists.get(valueListReference[1]) || []
                    : parseQuotedValues(currentFieldValues[1])
                : [];
            if (enumValues.length > 500)
                enumValues = [];
            currentField.subfields.push({
                name: subfield[1],
                type: subfield[2],
                description,
                operators: operatorsForField(subfield[1], subfield[2]),
                ...(enumValues.length ? { enumValues } : {}),
            });
        }
    }
    return groups.filter((group) => group.fields.length > 0);
}
function sanitizeClayMessage(message, apiKey) {
    if (typeof message !== 'string')
        return '';
    const normalized = message
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return (apiKey ? normalized.split(apiKey).join('[redacted]') : normalized).slice(0, 240);
}
function formatAdvancedValue(value, operator, field) {
    const multiple = ['in', 'not_in', 'is_similar_to'].includes(operator);
    const values = multiple
        ? String(value)
            .split(/\r?\n/)
            .map((item) => item.trim())
            .filter(Boolean)
        : [String(value).trim()];
    if (!values.length || values.some((item) => item.length > 500)) {
        throw new ClayApiError('Enter a search value of 1–500 characters.', 400);
    }
    if (!multiple && !values[0])
        throw new ClayApiError('Enter a value for each added search filter.', 400);
    if (field.enumValues && values.some((item) => !field.enumValues.includes(item))) {
        throw new ClayApiError(`Choose an exact supported value for "${field.name}".`, 400);
    }
    const literals = values.map((item) => {
        if (field.type.includes('boolean')) {
            if (item !== 'true' && item !== 'false') {
                throw new ClayApiError(`Choose true or false for "${field.name}".`, 400);
            }
            return item;
        }
        if (field.type.includes('number') || field.type.includes('year')) {
            const number = Number(item);
            if (!Number.isFinite(number) || (field.type.includes('year') && !Number.isInteger(number))) {
                throw new ClayApiError(`Enter a valid number for "${field.name}".`, 400);
            }
            return String(number);
        }
        if (field.type.includes('month') && !/^\d{4}-\d{2}$/.test(item)) {
            throw new ClayApiError(`Enter a month as YYYY-MM for "${field.name}".`, 400);
        }
        return quote(item);
    });
    return multiple ? `(${literals.join(', ')})` : literals[0];
}
function advancedFilterExpression(filter, fieldGroups) {
    const group = fieldGroups.find((item) => item.scope === filter.scope);
    const field = group && group.fields.find((item) => item.name === filter.field);
    if (!field)
        throw new ClayApiError('Choose a search field supported for lead searches.', 400);
    if (field.type.includes('tuple array')) {
        const subfield = field.subfields.find((item) => item.name === filter.subfield);
        if (!subfield || !subfield.operators.includes(filter.operator)) {
            throw new ClayApiError(`Choose a supported filter for "${field.name}".`, 400);
        }
        const value = formatAdvancedValue(filter.value, filter.operator, subfield);
        return `${field.name}.any(${subfield.name} ${filter.operator} ${value})`;
    }
    if (!field.operators.includes(filter.operator)) {
        throw new ClayApiError(`Operator "${filter.operator}" is not supported for "${field.name}".`, 400);
    }
    const value = formatAdvancedValue(filter.value, filter.operator, field);
    return `${field.name} ${filter.operator} ${value}`;
}
function buildCompanyFilters(criteria, advancedExpressions = []) {
    const companyFilters = [];
    if (criteria.companyTypes.length) {
        companyFilters.push(`(${criteria.companyTypes.map((type) => `company_type = ${quote(clayCompanyType(type))}`).join(' or ')})`);
    }
    if (criteria.industries.length) {
        companyFilters.push(`(${criteria.industries.map((industry) => `industry = ${quote(industry)}`).join(' or ')})`);
    }
    if (criteria.minEmployees !== null) {
        companyFilters.push(`estimated_employee_count >= ${criteria.minEmployees}`);
    }
    if (criteria.maxEmployees !== null) {
        companyFilters.push(`estimated_employee_count <= ${criteria.maxEmployees}`);
    }
    const companyAdvancedFilters = advancedExpressions.filter((filter) => filter.scope === 'company');
    companyFilters.push(...companyAdvancedFilters.map((filter) => filter.expression));
    if (criteria.country) {
        companyFilters.push(`locations.any(is_headquarters = true and country_name = ${quote(criteria.country)})`);
    }
    return companyFilters;
}
export function buildClayQuery(criteria, sourceType = 'people', fieldGroups = []) {
    const advancedFilters = criteria.advancedFilters || [];
    const advancedExpressions = advancedFilters.map((filter) => ({
        ...filter,
        expression: advancedFilterExpression(filter, fieldGroups),
    }));
    const companyFilters = buildCompanyFilters(criteria, advancedExpressions);
    const jobTitleFilter = criteria.jobTitles.length
        ? `job_title in (${criteria.jobTitles.map(quote).join(', ')})`
        : null;
    const experienceAdvancedFilters = advancedExpressions.filter((filter) => filter.scope === 'experience');
    const predicateAdvancedFilters = advancedExpressions.filter((filter) => filter.scope === 'predicate');
    const currentRoleFilter = experienceAdvancedFilters.find((filter) => filter.field === 'is_current');
    const experienceFilters = currentRoleFilter ? [] : ['is_current = true'];
    if (jobTitleFilter) {
        experienceFilters.push(jobTitleFilter);
    }
    experienceFilters.push(...experienceAdvancedFilters.map((filter) => filter.expression));
    const companyExperienceFilters = advancedExpressions
        .filter((filter) => filter.scope === 'company')
        .map((filter) => `company.${filter.expression}`);
    if (criteria.industries.length) {
        companyExperienceFilters.push(`(${criteria.industries.map((industry) => `company.industry = ${quote(industry)}`).join(' or ')})`);
    }
    if (criteria.companyTypes.length) {
        companyExperienceFilters.push(`(${criteria.companyTypes.map((type) => `company.company_type = ${quote(clayCompanyType(type))}`).join(' or ')})`);
    }
    if (criteria.minEmployees !== null) {
        companyExperienceFilters.push(`company.estimated_employee_count >= ${criteria.minEmployees}`);
    }
    if (criteria.maxEmployees !== null) {
        companyExperienceFilters.push(`company.estimated_employee_count <= ${criteria.maxEmployees}`);
    }
    if (criteria.country) {
        companyExperienceFilters.push(`company.locations.any(is_headquarters = true and country_name = ${quote(criteria.country)})`);
    }
    experienceFilters.push(...companyExperienceFilters);
    const personAdvancedFilters = advancedExpressions.filter((filter) => filter.scope === 'person');
    if (sourceType === 'companies') {
        const filters = companyFilters.slice();
        const peoplePredicateFilters = currentRoleFilter ? [] : ['is_current = true'];
        if (jobTitleFilter)
            peoplePredicateFilters.push(jobTitleFilter);
        peoplePredicateFilters.push(...experienceAdvancedFilters.map((filter) => filter.expression));
        peoplePredicateFilters.push(...predicateAdvancedFilters.map((filter) => filter.expression));
        peoplePredicateFilters.push(...personAdvancedFilters.map((filter) => `person.${filter.expression}`));
        if (peoplePredicateFilters.length)
            filters.push(`people.exists(${peoplePredicateFilters.join(' and ')})`);
        return `select from companies${filters.length ? ` where ${filters.join(' and ')}` : ''}`;
    }
    const personFilters = personAdvancedFilters.map((filter) => filter.expression);
    personFilters.push(...predicateAdvancedFilters.map((filter) => filter.expression.replace(/^person\./, '')));
    if (experienceFilters.length)
        personFilters.push(`experiences.any(${experienceFilters.join(' and ')})`);
    return `select from people where ${personFilters.join(' and ')}`;
}
function primaryExperience(person) {
    const experiences = Array.isArray(person.matched_experiences)
        ? person.matched_experiences
        : [];
    return experiences.find((item) => item.is_current) || experiences[0] || {};
}
function normalizePerson(person, companiesByDomain, companiesByName) {
    const experience = primaryExperience(person);
    const domain = String(experience.company_domain || '').toLowerCase();
    const companyName = String(experience.company || '').toLowerCase();
    const company = (domain && companiesByDomain.get(domain)) ||
        (companyName && companiesByName.get(companyName)) ||
        {};
    return {
        id: String(person.clay_profile_id),
        companyName: company.name || experience.company || null,
        website: company.domain || experience.company_domain || null,
        industry: company.industry || null,
        companyType: company.type || null,
        employeeCount: company.size || null,
        country: company.country || null,
        contactName: person.name ||
            [person.first_name, person.last_name].filter(Boolean).join(' ') ||
            null,
        jobTitle: experience.title || null,
        businessEmail: null,
        linkedinUrl: person.linkedin_url || company.linkedin_url || null,
    };
}
export function createClayService(config = {}) {
    const apiKey = config.apiKey ?? env.CLAY_API_KEY;
    const fetchImpl = config.fetchImpl ?? global.fetch;
    const timeoutMs = config.timeoutMs ?? 15000;
    const logger = config.logger ?? console;
    let queryReferenceCache = null;
    let queryReferenceCacheExpiresAt = 0;
    let queryReferenceRequest = null;
    async function request(endpoint, options = {}) {
        if (!apiKey) {
            throw new ClayApiError('Clay is not configured. Add CLAY_API_KEY to the server environment.', 503);
        }
        if (typeof fetchImpl !== 'function') {
            throw new ClayApiError('This server does not support outbound Clay API requests.', 503);
        }
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await fetchImpl(`${CLAY_API_URL}${endpoint}`, {
                ...options,
                signal: controller.signal,
                headers: {
                    'clay-api-key': apiKey,
                    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
                    ...options.headers,
                },
            });
            let payload = {};
            try {
                payload = (await response.json());
            }
            catch {
                if (response.ok) {
                    throw new ClayApiError('Clay returned an unreadable response. Please try again.', 502);
                }
            }
            if (!response.ok) {
                if (response.status === 401 || response.status === 403) {
                    throw new ClayApiError('Clay rejected the API key. Check that it is valid and has Public API access.', 502);
                }
                if (response.status === 402) {
                    throw new ClayApiError('The Clay search quota or plan limit has been reached.', 429);
                }
                if (response.status === 429) {
                    const retryAfter = Number(response.headers.get('retry-after'));
                    throw new ClayApiError('Clay is rate limiting searches. Wait briefly, then try again.', 429, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null);
                }
                if (response.status === 400 || response.status === 422) {
                    const detail = sanitizeClayMessage(payload.message, apiKey);
                    throw new ClayApiError(detail
                        ? `Clay rejected the search query: ${detail}`
                        : 'Clay rejected the search query. Review the filters and try again.', response.status);
                }
                if (response.status >= 500) {
                    throw new ClayApiError('Clay is temporarily unavailable. Please try again shortly.', 502);
                }
                throw new ClayApiError('Clay could not complete this search.', 502);
            }
            return payload;
        }
        catch (error) {
            if (error instanceof ClayApiError)
                throw error;
            if (error.name === 'AbortError') {
                throw new ClayApiError('Clay search timed out. Please try again.', 504);
            }
            throw new ClayApiError('Could not connect to Clay. Check the server connection and try again.', 502);
        }
        finally {
            clearTimeout(timeout);
        }
    }
    function getQueryReference() {
        if (queryReferenceCache && Date.now() < queryReferenceCacheExpiresAt) {
            return Promise.resolve(queryReferenceCache);
        }
        if (!queryReferenceRequest) {
            queryReferenceRequest = request('/search/query-mode/reference?sections=people-fields,company-fields,company-people-fields')
                .then((payload) => {
                if (typeof payload.reference !== 'string' || !payload.reference) {
                    throw new ClayApiError('Clay returned an invalid query reference.', 502);
                }
                queryReferenceCache = payload.reference;
                queryReferenceCacheExpiresAt = Date.now() + QUERY_REFERENCE_CACHE_MS;
                return queryReferenceCache;
            })
                .finally(() => {
                queryReferenceRequest = null;
            });
        }
        return queryReferenceRequest;
    }
    async function getIndustryOptions() {
        const industries = parseIndustryOptions(await getQueryReference());
        if (!industries.length) {
            throw new ClayApiError('Clay did not return its supported industry list.', 502);
        }
        return industries;
    }
    async function getSearchFieldCatalog() {
        const groups = parseSearchFieldCatalog(await getQueryReference());
        if (!groups.length) {
            throw new ClayApiError('Clay did not return its search field catalog.', 502);
        }
        return groups;
    }
    return {
        getIndustryOptions,
        getSearchFieldCatalog,
        async search(criteria) {
            const advancedFilters = criteria.advancedFilters || [];
            let fieldGroups = [];
            if (advancedFilters.length) {
                fieldGroups = await getSearchFieldCatalog();
                for (const filter of advancedFilters) {
                    const group = fieldGroups.find((item) => item.scope === filter.scope);
                    const field = group && group.fields.find((item) => item.name === filter.field);
                    if (!field)
                        throw new ClayApiError('Choose a search field supported for lead searches.', 400);
                    if (field.type.includes('tuple array')) {
                        if (!field.subfields.some((item) => item.name === filter.subfield)) {
                            throw new ClayApiError(`Choose a supported subfield for "${field.name}".`, 400);
                        }
                    }
                }
            }
            if (criteria.industries.length) {
                const supportedIndustries = new Set(await getIndustryOptions());
                const unsupportedIndustry = criteria.industries.find((industry) => !supportedIndustries.has(industry));
                if (unsupportedIndustry) {
                    throw new ClayApiError(`Industry "${unsupportedIndustry}" is not in Clay's supported industry list. Choose an exact value from the industry suggestions.`, 400);
                }
            }
            async function runSearch(sourceType, limit, query = buildClayQuery(criteria, sourceType, fieldGroups)) {
                const created = await request('/search/query-mode', {
                    method: 'POST',
                    body: JSON.stringify({ query }),
                });
                if (!created.search_id || created.source_type !== sourceType) {
                    throw new ClayApiError('Clay returned an invalid search response.', 502);
                }
                const results = new Map();
                let hasMore = true;
                while (hasMore && results.size < limit) {
                    const page = await request(`/search/query-mode/${encodeURIComponent(String(created.search_id))}/run`, {
                        method: 'POST',
                        body: JSON.stringify({ limit: Math.min(PAGE_SIZE, limit - results.size) }),
                    });
                    if (!Array.isArray(page.data) || page.source_type !== sourceType) {
                        throw new ClayApiError('Clay returned an invalid results page.', 502);
                    }
                    const previousSize = results.size;
                    for (const record of page.data) {
                        const id = record && (record.clay_profile_id ?? record.clay_company_id);
                        if (id !== undefined && id !== null)
                            results.set(String(id), record);
                        if (results.size >= limit)
                            break;
                    }
                    hasMore = page.has_more === true && page.data.length > 0 && results.size > previousSize;
                }
                return { records: Array.from(results.values()).slice(0, limit), hasMore };
            }
            const peopleResults = await runSearch('people', criteria.limit);
            const domains = Array.from(new Set(peopleResults.records
                .map((person) => String(primaryExperience(person).company_domain || '').trim().toLowerCase())
                .filter(Boolean)));
            const companiesByDomain = new Map();
            const companiesByName = new Map();
            const companyCriteriaFilters = buildCompanyFilters(criteria, advancedFilters.map((filter) => ({
                ...filter,
                expression: advancedFilterExpression(filter, fieldGroups),
            })));
            for (let i = 0; i < domains.length; i += PAGE_SIZE) {
                const domainBatch = domains.slice(i, i + PAGE_SIZE);
                const filters = [...companyCriteriaFilters, `domain in (${domainBatch.map(quote).join(', ')})`];
                const companyQuery = `select from companies where ${filters.join(' and ')}`;
                const companyResults = await runSearch('companies', PAGE_SIZE, companyQuery);
                for (const company of companyResults.records) {
                    const domainKey = company.domain ? String(company.domain).toLowerCase() : '';
                    const nameKey = company.name ? String(company.name).toLowerCase() : '';
                    if (domainKey && !companiesByDomain.has(domainKey))
                        companiesByDomain.set(domainKey, company);
                    if (nameKey && !companiesByName.has(nameKey))
                        companiesByName.set(nameKey, company);
                }
            }
            const leads = peopleResults.records.map((person) => normalizePerson(person, companiesByDomain, companiesByName));
            const hasMore = peopleResults.hasMore;
            logger.info('[Clay] Lead search completed', { resultCount: leads.length, hasMore });
            return { leads, hasMore };
        },
    };
}
