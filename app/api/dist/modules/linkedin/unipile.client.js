import { env } from '../../config/env.js';
import { classifyLinkedInUrl } from './profileParser.js';
const ALLOWED_SEARCH_CATEGORIES = new Set(['people', 'content', 'companies']);
const DEFAULT_UNIPILE_BASE_URL = 'https://api.unipile.com/v2/';
export function sanitizeLinkedInSearchUrl(rawUrl, options = {}) {
    const trimmedUrl = String(rawUrl || '').trim();
    let parsed;
    try {
        parsed = new URL(trimmedUrl);
    }
    catch {
        throw Object.assign(new Error('Please provide a valid LinkedIn search URL'), { statusCode: 400 });
    }
    if (!['https:', 'http:'].includes(parsed.protocol) ||
        !/^(?:[a-z0-9-]+\.)*linkedin\.com$/i.test(parsed.hostname)) {
        throw Object.assign(new Error('URL must be a valid linkedin.com search URL'), { statusCode: 400 });
    }
    if (/^\/jobs\/search-results\/?$/i.test(parsed.pathname)) {
        parsed.pathname = '/jobs/search/';
    }
    if (/^\/search\/results\/(?:all\/?)?$/i.test(parsed.pathname)) {
        const requested = String(options.category || 'people').toLowerCase();
        const targetCategory = ALLOWED_SEARCH_CATEGORIES.has(requested) ? requested : 'people';
        parsed.pathname = `/search/results/${targetCategory}/`;
    }
    const rawDistance = parsed.searchParams.get('distance');
    if (rawDistance !== null && rawDistance !== '') {
        const num = Number(rawDistance);
        if (Number.isFinite(num)) {
            parsed.searchParams.set('distance', String(Math.round(num)));
        }
    }
    return parsed.toString();
}
export function normalizeSearchLead(item) {
    if (!item || typeof item !== 'object')
        return null;
    if (item.object === 'JobSearchResult' && item.company && typeof item.company === 'object') {
        const company = item.company;
        const companyUrl = company.profile_url ||
            (company.public_identifier
                ? `https://www.linkedin.com/company/${encodeURIComponent(String(company.public_identifier))}`
                : '');
        const classifiedCompany = companyUrl ? classifyLinkedInUrl(companyUrl) : null;
        const slug = company.public_identifier ||
            (classifiedCompany && classifiedCompany.type === 'company' ? classifiedCompany.slug : '') ||
            (company.id ? String(company.id) : '');
        if (!slug)
            return null;
        return {
            id: String(company.id || slug),
            type: 'company',
            publicIdentifier: slug,
            profileUrl: companyUrl || `https://www.linkedin.com/company/${encodeURIComponent(slug)}`,
            name: String(company.name || slug),
            headline: item.title ? `Hiring: ${String(item.title)}` : '',
            location: String(item.location || ''),
            networkDistance: null,
            pictureUrl: company.public_picture_url || null,
        };
    }
    if (item.object === 'PostSearchResult' && item.author && typeof item.author === 'object') {
        const author = item.author;
        const rawAuthorUrl = String(author.profile_url || '');
        const classifiedAuthor = rawAuthorUrl ? classifyLinkedInUrl(rawAuthorUrl) : null;
        const isAuthorCompany = (classifiedAuthor && classifiedAuthor.type === 'company') ||
            String(author.type || author.object || '').toLowerCase() === 'company' ||
            /linkedin\.com\/(?:company|school)\//i.test(rawAuthorUrl);
        const identifier = author.public_identifier ||
            (classifiedAuthor
                ? classifiedAuthor.type === 'company'
                    ? classifiedAuthor.slug
                    : classifiedAuthor.publicIdentifier
                : '') ||
            (author.id ? String(author.id) : '');
        if (!identifier)
            return null;
        const type = isAuthorCompany ? 'company' : 'personal';
        const profileUrl = rawAuthorUrl ||
            (type === 'company'
                ? `https://www.linkedin.com/company/${encodeURIComponent(identifier)}`
                : `https://www.linkedin.com/in/${encodeURIComponent(identifier)}`);
        const text = item.text ? String(item.text) : '';
        const snippet = text ? text.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
        return {
            id: String(author.id || identifier),
            type,
            publicIdentifier: identifier,
            profileUrl,
            name: String(author.display_name || author.name || identifier),
            headline: snippet ? `Post: ${snippet}${text.length > 140 ? '…' : ''}` : String(author.headline || ''),
            location: '',
            networkDistance: null,
            pictureUrl: author.public_picture_url || null,
        };
    }
    const rawUrl = String(item.profile_url || item.public_profile_url || item.url || '');
    const classified = rawUrl ? classifyLinkedInUrl(rawUrl) : null;
    const rawType = String(item.type || item.object || '').toLowerCase();
    const isCompany = (classified && classified.type === 'company') ||
        rawType === 'company' ||
        rawType === 'companysearchresult' ||
        rawType === 'organization' ||
        /linkedin\.com\/(?:company|school)\//i.test(rawUrl);
    let publicIdentifier = String(item.public_identifier || item.publicIdentifier || '');
    if (!publicIdentifier && classified) {
        publicIdentifier = classified.type === 'company' ? classified.slug : classified.publicIdentifier;
    }
    if (!publicIdentifier && item.id) {
        publicIdentifier = String(item.id);
    }
    if (!publicIdentifier)
        return null;
    const type = isCompany ? 'company' : 'personal';
    const profileUrl = rawUrl ||
        (type === 'company'
            ? `https://www.linkedin.com/company/${encodeURIComponent(publicIdentifier)}`
            : `https://www.linkedin.com/in/${encodeURIComponent(publicIdentifier)}`);
    const fullName = [item.first_name, item.last_name].filter(Boolean).join(' ').trim();
    const name = String(item.display_name || item.name || fullName || publicIdentifier);
    const currentPositions = Array.isArray(item.current_positions)
        ? item.current_positions
        : [];
    const headline = String(item.headline || item.industry || currentPositions[0]?.role || '');
    return {
        id: String(item.id || item.provider_id || publicIdentifier),
        type,
        publicIdentifier,
        profileUrl,
        name,
        headline,
        location: String(item.location || ''),
        networkDistance: item.network_distance || null,
        pictureUrl: item.profile_picture_url || item.public_picture_url || null,
    };
}
async function readResponse(response) {
    const text = await response.text();
    if (!text)
        return {};
    try {
        return JSON.parse(text);
    }
    catch {
        throw Object.assign(new Error('Unipile returned an invalid response'), { statusCode: 502 });
    }
}
function unipileError(response, status) {
    let message = (response.detail || response.message || response.error);
    if (!message) {
        message = `Unipile returned HTTP ${status}`;
    }
    else if (status === 404 && message.includes('One or more users were not found')) {
        message = 'Company does not accept direct messages from members (LinkedIn: Recipient not found)';
    }
    return Object.assign(new Error(message), { statusCode: status >= 400 && status < 500 ? 502 : 503 });
}
export function createUnipileClient(config = {}) {
    const baseUrl = config.baseUrl ?? env.UNIPILE_BASE_URL;
    const apiKey = config.apiKey ?? env.UNIPILE_API_KEY;
    const accountId = config.accountId ?? env.UNIPILE_ACCOUNT_ID;
    const fetchImpl = config.fetchImpl ?? global.fetch;
    function resolveBaseAndKey(customOpts = {}) {
        const opts = typeof customOpts === 'string' ? { accountId: customOpts } : customOpts || {};
        return {
            baseUrl: opts.baseUrl || baseUrl || env.UNIPILE_BASE_URL || DEFAULT_UNIPILE_BASE_URL,
            apiKey: opts.apiKey || apiKey || env.UNIPILE_API_KEY,
            accountId: opts.accountId,
        };
    }
    function resolveConfig(customAccOrOpts = {}) {
        const { baseUrl: activeBaseUrl, apiKey: activeApiKey, accountId: customAccId } = resolveBaseAndKey(customAccOrOpts);
        const activeAccountId = customAccId || accountId || env.UNIPILE_ACCOUNT_ID;
        const missing = [];
        if (!activeBaseUrl)
            missing.push('Unipile Base URL');
        if (!activeApiKey)
            missing.push('Unipile API Key');
        if (!activeAccountId)
            missing.push('Connected LinkedIn Account');
        if (missing.length > 0) {
            throw Object.assign(new Error(`Missing ${missing.join(', ')}. Please click "Connect LinkedIn" and enter your Unipile API key.`), { statusCode: 503 });
        }
        return {
            baseUrl: activeBaseUrl,
            apiKey: activeApiKey,
            accountId: activeAccountId,
        };
    }
    return {
        async sendConnectionRequest(publicIdentifier, options = {}) {
            const cfg = resolveConfig(options);
            const normalizedBaseUrl = cfg.baseUrl.replace(/\/+$/, '');
            let parsedBaseUrl;
            try {
                parsedBaseUrl = new URL(normalizedBaseUrl);
            }
            catch {
                throw Object.assign(new Error('UNIPILE_BASE_URL must be a valid HTTPS URL'), { statusCode: 503 });
            }
            if (parsedBaseUrl.protocol !== 'https:') {
                throw Object.assign(new Error('UNIPILE_BASE_URL must use HTTPS'), { statusCode: 503 });
            }
            const isV2 = normalizedBaseUrl.endsWith('/v2') || parsedBaseUrl.pathname.startsWith('/v2');
            if (isV2) {
                const profileUrl = `${normalizedBaseUrl}/${encodeURIComponent(cfg.accountId)}/users/${encodeURIComponent(publicIdentifier)}`;
                const profileResponse = await fetchImpl(profileUrl, {
                    headers: { 'X-API-KEY': cfg.apiKey, accept: 'application/json' },
                });
                const profile = await readResponse(profileResponse);
                if (!profileResponse.ok)
                    throw unipileError(profile, profileResponse.status);
                const userId = profile.id || profile.provider_id;
                if (!userId) {
                    throw Object.assign(new Error('Unipile did not return an ID for this profile'), { statusCode: 502 });
                }
                const invitationResponse = await fetchImpl(`${normalizedBaseUrl}/${encodeURIComponent(cfg.accountId)}/users/me/relation-requests`, {
                    method: 'POST',
                    headers: {
                        'X-API-KEY': cfg.apiKey,
                        accept: 'application/json',
                        'content-type': 'application/json',
                    },
                    body: JSON.stringify({ user_id: userId }),
                });
                const invitation = await readResponse(invitationResponse);
                if (!invitationResponse.ok)
                    throw unipileError(invitation, invitationResponse.status);
                return invitation;
            }
            const profileUrl = `${normalizedBaseUrl}/api/v1/users/${encodeURIComponent(publicIdentifier)}?account_id=${encodeURIComponent(cfg.accountId)}`;
            const profileResponse = await fetchImpl(profileUrl, {
                headers: { 'X-API-KEY': cfg.apiKey, accept: 'application/json' },
            });
            const profile = await readResponse(profileResponse);
            if (!profileResponse.ok)
                throw unipileError(profile, profileResponse.status);
            if (!profile.provider_id) {
                throw Object.assign(new Error('Unipile did not return a provider_id for this profile'), { statusCode: 502 });
            }
            const invitationResponse = await fetchImpl(`${normalizedBaseUrl}/api/v1/users/invite`, {
                method: 'POST',
                headers: {
                    'X-API-KEY': cfg.apiKey,
                    accept: 'application/json',
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    provider_id: profile.provider_id,
                    account_id: cfg.accountId,
                }),
            });
            const invitation = await readResponse(invitationResponse);
            if (!invitationResponse.ok)
                throw unipileError(invitation, invitationResponse.status);
            return invitation;
        },
        async getCompanyInfo(companySlug, options = {}) {
            const cfg = resolveConfig(options);
            const normalizedBaseUrl = cfg.baseUrl.replace(/\/+$/, '');
            const url = `${normalizedBaseUrl}/${encodeURIComponent(cfg.accountId)}/linkedin/company/${encodeURIComponent(companySlug)}`;
            const response = await fetchImpl(url, {
                headers: { 'X-API-KEY': cfg.apiKey, accept: 'application/json' },
            });
            const data = await readResponse(response);
            if (!response.ok) {
                return {
                    slug: companySlug,
                    id: null,
                    mailboxId: null,
                    name: companySlug,
                    messagingEnabled: false,
                    error: data.message || `HTTP ${response.status}`,
                };
            }
            const mailbox = data.mailbox;
            return {
                slug: companySlug,
                id: data.id || null,
                mailboxId: mailbox?.id || null,
                name: data.name || companySlug,
                messagingEnabled: mailbox ? Boolean(mailbox.enabled) : true,
            };
        },
        async sendCompanyMessage(params) {
            const cfg = resolveConfig({
                accountId: params.accountId,
                apiKey: params.apiKey,
                baseUrl: params.baseUrl,
            });
            if (!params.messageText || !params.messageText.trim()) {
                throw Object.assign(new Error('Message text cannot be empty'), { statusCode: 400 });
            }
            const normalizedBaseUrl = cfg.baseUrl.replace(/\/+$/, '');
            let targetMailboxId = params.mailboxId;
            if (!targetMailboxId) {
                const slug = params.companySlug || params.companyId || '';
                const info = await this.getCompanyInfo(slug, {
                    accountId: cfg.accountId,
                    apiKey: cfg.apiKey,
                    baseUrl: cfg.baseUrl,
                });
                if (info.messagingEnabled === false) {
                    throw Object.assign(new Error('Company disabled message feature'), {
                        statusCode: 400,
                        isCompanyDisabled: true,
                    });
                }
                targetMailboxId = info.mailboxId || info.id || undefined;
            }
            if (!targetMailboxId) {
                throw Object.assign(new Error('Could not find a valid messaging mailbox for this company'), { statusCode: 400 });
            }
            const url = `${normalizedBaseUrl}/${encodeURIComponent(cfg.accountId)}/inboxes/CLASSIC_PRIMARY/chats/send`;
            const response = await fetchImpl(url, {
                method: 'POST',
                headers: {
                    'X-API-KEY': cfg.apiKey,
                    accept: 'application/json',
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    text: params.messageText.trim(),
                    users_ids: String(targetMailboxId),
                    specifics: {
                        linkedin: {
                            classic: {
                                company_topic: params.companyTopic || 'SERVICE_REQUEST',
                            },
                        },
                    },
                }),
            });
            const data = await readResponse(response);
            if (!response.ok)
                throw unipileError(data, response.status);
            return data;
        },
        async listSentRequests(options = {}) {
            const { baseUrl: activeBaseUrl, apiKey: activeApiKey } = resolveBaseAndKey(options);
            const activeAccountId = options.accountId || accountId || env.UNIPILE_ACCOUNT_ID;
            if (!activeBaseUrl || !activeApiKey || !activeAccountId || !/^acc_.+$/.test(activeAccountId)) {
                return [];
            }
            const normalizedBaseUrl = activeBaseUrl.replace(/\/+$/, '');
            const parsedBaseUrl = new URL(normalizedBaseUrl);
            const isV2 = normalizedBaseUrl.endsWith('/v2') || parsedBaseUrl.pathname.startsWith('/v2');
            const url = isV2
                ? `${normalizedBaseUrl}/${encodeURIComponent(activeAccountId)}/users/me/relation-requests?type=sent`
                : `${normalizedBaseUrl}/api/v1/users/me/relation-requests?account_id=${encodeURIComponent(activeAccountId)}&type=sent`;
            const response = await fetchImpl(url, {
                headers: { 'X-API-KEY': activeApiKey, accept: 'application/json' },
            });
            const data = await readResponse(response);
            if (!response.ok)
                throw unipileError(data, response.status);
            const rawList = Array.isArray(data.data) ? data.data : Array.isArray(data) ? data : [];
            return rawList.map((item) => {
                const user = (item.user || {});
                const pubId = String(user.public_identifier || '');
                return {
                    id: String(item.id || ''),
                    createdAt: item.created_at || null,
                    displayName: String(user.display_name || user.first_name || 'LinkedIn Member'),
                    publicIdentifier: pubId,
                    profileUrl: String(user.profile_url || '') || (pubId ? `https://www.linkedin.com/in/${pubId}` : ''),
                    pictureUrl: user.public_picture_url || null,
                };
            });
        },
        async cancelRelationRequest(requestId, options = {}) {
            const cfg = resolveConfig(options);
            const normalizedBaseUrl = cfg.baseUrl.replace(/\/+$/, '');
            const url = `${normalizedBaseUrl}/${encodeURIComponent(cfg.accountId)}/users/me/relation-requests/${encodeURIComponent(requestId)}/cancel`;
            const response = await fetchImpl(url, {
                method: 'POST',
                headers: { 'X-API-KEY': cfg.apiKey, accept: 'application/json' },
            });
            const data = await readResponse(response);
            if (!response.ok)
                throw unipileError(data, response.status);
            return data;
        },
        async cleanupOldPendingRequests(maxAgeDays = 21, options = {}) {
            const sentRequests = await this.listSentRequests(options);
            const cutoffTime = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
            const toCancel = sentRequests.filter((req) => {
                if (!req.createdAt)
                    return false;
                return new Date(req.createdAt).getTime() < cutoffTime;
            });
            const cancelled = [];
            for (const item of toCancel) {
                try {
                    await this.cancelRelationRequest(item.id, options);
                    cancelled.push(item);
                }
                catch {
                    // Continue
                }
            }
            return { totalChecked: sentRequests.length, cancelledCount: cancelled.length, cancelled };
        },
        async searchLeads(params) {
            const normalizedSearchUrl = sanitizeLinkedInSearchUrl(params.url, { category: params.category });
            const cfg = resolveConfig({
                accountId: params.accountId,
                apiKey: params.apiKey,
                baseUrl: params.baseUrl,
            });
            const normalizedBaseUrl = cfg.baseUrl.replace(/\/+$/, '');
            const parsedBaseUrl = new URL(normalizedBaseUrl);
            const isV2 = normalizedBaseUrl.endsWith('/v2') || parsedBaseUrl.pathname.startsWith('/v2');
            const query = new URLSearchParams();
            if (!isV2)
                query.set('account_id', cfg.accountId);
            if (params.cursor)
                query.set('cursor', String(params.cursor));
            if (Number.isInteger(Number(params.limit)) && Number(params.limit) > 0) {
                query.set('limit', String(Math.min(100, Number(params.limit))));
            }
            const queryString = query.toString();
            const basePath = isV2
                ? `${normalizedBaseUrl}/${encodeURIComponent(cfg.accountId)}/linkedin/search`
                : `${normalizedBaseUrl}/api/v1/linkedin/search`;
            const endpoint = queryString ? `${basePath}?${queryString}` : basePath;
            const response = await fetchImpl(endpoint, {
                method: 'POST',
                headers: {
                    'X-API-KEY': cfg.apiKey,
                    accept: 'application/json',
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ url: normalizedSearchUrl }),
            });
            const data = await readResponse(response);
            if (!response.ok)
                throw unipileError(data, response.status);
            const rawItems = Array.isArray(data.items)
                ? data.items
                : Array.isArray(data.data)
                    ? data.data
                    : [];
            const items = rawItems
                .map(normalizeSearchLead)
                .filter((x) => x !== null);
            return {
                items,
                cursor: data.next_cursor || data.cursor || null,
                paging: data.paging || null,
            };
        },
        async createHostedAuthLink(params = {}) {
            const { baseUrl: activeBaseUrl, apiKey: activeApiKey } = resolveBaseAndKey({
                apiKey: params.apiKey,
                baseUrl: params.baseUrl,
            });
            if (!activeBaseUrl || !activeApiKey) {
                throw Object.assign(new Error('Unipile API Key is required to generate a connection link'), { statusCode: 400 });
            }
            const normalizedBaseUrl = activeBaseUrl.replace(/\/+$/, '');
            const parsedBaseUrl = new URL(normalizedBaseUrl);
            const isV2 = normalizedBaseUrl.endsWith('/v2') || parsedBaseUrl.pathname.startsWith('/v2');
            const redirectTarget = params.redirectUri || params.successRedirectUrl || 'http://localhost:3000/linkedin';
            const endpoint = isV2 ? `${normalizedBaseUrl}/auth/link` : `${normalizedBaseUrl}/api/v1/hosted/accounts/link`;
            const payload = isV2
                ? {
                    providers: ['linkedin'],
                    expires_on: params.expiresOn || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                    redirect_uri: redirectTarget,
                    ...(params.name ? { state: String(params.name) } : {}),
                }
                : {
                    type: 'create',
                    providers: ['LINKEDIN'],
                    api_url: normalizedBaseUrl,
                    ...(params.expiresOn ? { expiresOn: params.expiresOn } : {}),
                    ...(params.notifyUrl ? { notify_url: params.notifyUrl } : {}),
                    ...(params.successRedirectUrl ? { success_redirect_url: params.successRedirectUrl } : {}),
                    ...(params.failureRedirectUrl ? { failure_redirect_url: params.failureRedirectUrl } : {}),
                    ...(params.name ? { name: params.name } : {}),
                };
            const response = await fetchImpl(endpoint, {
                method: 'POST',
                headers: {
                    'X-API-KEY': activeApiKey,
                    'Content-Type': 'application/json',
                    accept: 'application/json',
                },
                body: JSON.stringify(payload),
            });
            const data = await readResponse(response);
            if (!response.ok)
                throw unipileError(data, response.status);
            const linkUrl = (data.link || data.url || data.hosted_auth_url);
            return {
                url: linkUrl,
                link: linkUrl,
                ...data,
            };
        },
        async listAccounts(options = {}) {
            const { baseUrl: activeBaseUrl, apiKey: activeApiKey } = resolveBaseAndKey(options);
            if (!activeBaseUrl || !activeApiKey)
                return [];
            const normalizedBaseUrl = activeBaseUrl.replace(/\/+$/, '');
            const parsedBaseUrl = new URL(normalizedBaseUrl);
            const isV2 = normalizedBaseUrl.endsWith('/v2') || parsedBaseUrl.pathname.startsWith('/v2');
            const endpoint = isV2 ? `${normalizedBaseUrl}/accounts` : `${normalizedBaseUrl}/api/v1/accounts`;
            const response = await fetchImpl(endpoint, {
                headers: { 'X-API-KEY': activeApiKey, accept: 'application/json' },
            });
            const data = await readResponse(response);
            if (!response.ok) {
                if (options.throwOnAuthError && (response.status === 401 || response.status === 403)) {
                    throw Object.assign(new Error('Invalid Unipile API key. Please check your key and try again.'), {
                        statusCode: 401,
                    });
                }
                return [];
            }
            return Array.isArray(data.data) ? data.data : Array.isArray(data) ? data : [];
        },
        async getAccount(accId, options = {}) {
            if (!accId || !/^acc_.+$/.test(accId))
                return null;
            const { baseUrl: activeBaseUrl, apiKey: activeApiKey } = resolveBaseAndKey(options);
            if (!activeBaseUrl || !activeApiKey) {
                throw Object.assign(new Error('Unipile API Key is required'), { statusCode: 503 });
            }
            const normalizedBaseUrl = activeBaseUrl.replace(/\/+$/, '');
            const parsedBaseUrl = new URL(normalizedBaseUrl);
            const isV2 = normalizedBaseUrl.endsWith('/v2') || parsedBaseUrl.pathname.startsWith('/v2');
            const endpoint = isV2
                ? `${normalizedBaseUrl}/accounts/${encodeURIComponent(accId)}`
                : `${normalizedBaseUrl}/api/v1/accounts/${encodeURIComponent(accId)}`;
            const response = await fetchImpl(endpoint, {
                headers: { 'X-API-KEY': activeApiKey, accept: 'application/json' },
            });
            const data = await readResponse(response);
            if (!response.ok)
                throw unipileError(data, response.status);
            return data;
        },
        async deleteAccount(accId, options = {}) {
            if (!accId || !/^acc_.+$/.test(accId))
                return { deleted: false };
            const { baseUrl: activeBaseUrl, apiKey: activeApiKey } = resolveBaseAndKey(options);
            if (!activeBaseUrl || !activeApiKey) {
                throw Object.assign(new Error('Unipile API Key is required'), { statusCode: 503 });
            }
            const normalizedBaseUrl = activeBaseUrl.replace(/\/+$/, '');
            const parsedBaseUrl = new URL(normalizedBaseUrl);
            const isV2 = normalizedBaseUrl.endsWith('/v2') || parsedBaseUrl.pathname.startsWith('/v2');
            const endpoint = isV2
                ? `${normalizedBaseUrl}/accounts/${encodeURIComponent(accId)}`
                : `${normalizedBaseUrl}/api/v1/accounts/${encodeURIComponent(accId)}`;
            const response = await fetchImpl(endpoint, {
                method: 'DELETE',
                headers: { 'X-API-KEY': activeApiKey, accept: 'application/json' },
            });
            const data = await readResponse(response);
            if (!response.ok && response.status !== 404)
                throw unipileError(data, response.status);
            return data;
        },
    };
}
