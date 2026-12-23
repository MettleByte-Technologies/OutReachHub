const express = require('express');
const request = require('supertest');
const ExcelJS = require('exceljs');
const { validateCriteria, validateInstantlyCriteria, createLeadFinderRouter } = require('../modules/leads/lead-finder.routes');
const { buildClayQuery, createClayService } = require('../modules/leads/clay.service');
const { buildInstantlyPayload, createInstantlyService } = require('../modules/leads/instantly.service');
const appServer = require('../server');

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

function apiResponse(payload, status = 200, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: name => headers[name.toLowerCase()] || null },
    json: async () => payload,
  };
}

function industryReferenceResponse(industries = ['Retail', 'Software Development']) {
  const values = industries.map(value => JSON.stringify(value)).join(', ');
  return apiResponse({
    reference: [
      '## Field reference',
      '### People fields (top level in `select from people`)',
      '- full_name (string): Full name of the person.',
      '### Experience fields (inside `experiences.any(...)`)',
      '- job_title (string): Job title of the experience.',
      '### Companies fields (top level in `select from companies`)',
      `- industry (string, enum): The company's main industry. Values: ${values}`,
      '### People predicate fields (inside `people.exists(...)`)',
      '- person.location_country (string, enum): Country where the person is located.',
      '## Value lists',
      '### location_country',
    ].join('\n'),
  });
}

function parseBinary(response, callback) {
  const chunks = [];
  response.on('data', chunk => chunks.push(Buffer.from(chunk)));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
}

function makeLead(id, overrides = {}) {
  return {
    id: String(id),
    companyName: `Company ${id}`,
    website: `company${id}.example`,
    industry: 'Retail',
    companyType: 'Privately held',
    employeeCount: '11-50',
    country: 'United Kingdom',
    contactName: `Contact ${id}`,
    jobTitle: 'Founder',
    businessEmail: null,
    linkedinUrl: null,
    ...overrides,
  };
}

describe('Clay Lead Finder criteria', () => {
  test('requires at least one search filter', () => {
    expect(() => validateCriteria({ limit: 10 })).toThrow(/at least one search filter/i);
  });

  test('rejects invalid company-size ranges and lead counts', () => {
    expect(() => validateCriteria(validCriteria({ minEmployees: 500, maxEmployees: 10 })))
      .toThrow(/minimum employees cannot exceed/i);
    expect(() => validateCriteria(validCriteria({ limit: 101 }))).toThrow(/between 1 and 100/i);
  });

  test('builds supported query-mode company and people searches with quoted values', () => {
    const criteria = validCriteria({ industries: ['Retail "and" apparel'] });
    expect(buildClayQuery(criteria, 'people')).toContain(
      'job_title in ("Founder", "CEO")'
    );
    expect(buildClayQuery(criteria, 'people')).toContain(
      'company.industry = "Retail \\"and\\" apparel"'
    );
    expect(buildClayQuery(criteria, 'people')).toContain('company.company_type = "Privately Held"');
    expect(buildClayQuery(criteria, 'companies')).toContain('people.exists(is_current = true and job_title');
    expect(buildClayQuery(criteria, 'companies')).toContain('company_type = "Privately Held"');
    expect(buildClayQuery(criteria, 'companies')).toContain('industry = "Retail \\"and\\" apparel"');
    expect(buildClayQuery(criteria, 'companies')).toContain('estimated_employee_count >= 10');
    expect(buildClayQuery(criteria, 'companies')).not.toContain('country');
    expect(buildClayQuery(validCriteria({ companyTypes: ['Self-employed'] }), 'companies'))
      .toContain('company_type = "Self Employed"');
    expect(buildClayQuery(validCriteria({ country: 'United Kingdom' }), 'companies'))
      .toContain('locations.any(is_headquarters = true and country_name = "United Kingdom")');
    expect(buildClayQuery(validCriteria({ country: 'United Kingdom' }), 'people'))
      .toContain('company.locations.any(is_headquarters = true and country_name = "United Kingdom")');
  });
});

describe('Clay public API integration', () => {
  test('loads and caches the exact industry values from Clay query reference', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(industryReferenceResponse());
    const service = createClayService({ apiKey: 'clay-test-key', fetchImpl });

    await expect(service.getIndustryOptions()).resolves.toEqual(['Retail', 'Software Development']);
    await expect(service.getIndustryOptions()).resolves.toEqual(['Retail', 'Software Development']);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe(
      'https://api.clay.com/public/v0/search/query-mode/reference?sections=people-fields,company-fields,company-people-fields'
    );
    expect(fetchImpl.mock.calls[0][1].headers['clay-api-key']).toBe('clay-test-key');
  });

  test('returns all grouped search fields and shares the cached Clay reference', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(industryReferenceResponse(['Retail']));
    const service = createClayService({ apiKey: 'clay-test-key', fetchImpl });

    const groups = await service.getSearchFieldCatalog();
    expect(groups.map(group => group.scope)).toEqual(['person', 'experience', 'company', 'predicate']);
    expect(groups[0].fields[0]).toMatchObject({
      name: 'full_name',
      type: 'string',
      description: 'Full name of the person.',
      operators: expect.arrayContaining(['=', 'contains', 'is_similar_to']),
    });
    expect(groups[2].fields[0]).toMatchObject({
      name: 'industry',
      type: 'string, enum',
      description: "The company's main industry.",
      operators: ['=', '!=', 'in', 'not_in'],
      enumValues: ['Retail'],
    });
    await expect(service.getIndustryOptions()).resolves.toEqual(['Retail']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  test('builds safe filters for people, experience, company, and nested fields', () => {
    const groups = [
      {
        scope: 'person',
        fields: [{ name: 'location_city', type: 'string', operators: ['='], subfields: [] }],
      },
      {
        scope: 'experience',
        fields: [{ name: 'seniority', type: 'string, enum', operators: ['='], subfields: [] }],
      },
      {
        scope: 'company',
        fields: [
          {
            name: 'locations',
            type: 'tuple array',
            operators: [],
            subfields: [{ name: 'country_name', type: 'string', operators: ['='] }],
          },
          {
            name: 'technographics',
            type: 'tuple array',
            operators: [],
            subfields: [{ name: 'vendor', type: 'string', operators: ['='] }],
          },
        ],
      },
      {
        scope: 'predicate',
        fields: [{
          name: 'person.location_country',
          type: 'string, enum',
          operators: ['=', '!=', 'in', 'not_in'],
          enumValues: ['United Kingdom'],
          subfields: [],
        }],
      },
    ];
    const criteria = validCriteria({
      industries: [],
      companyTypes: [],
      minEmployees: null,
      maxEmployees: null,
      jobTitles: [],
      advancedFilters: [
        { scope: 'person', field: 'location_city', operator: '=', value: 'New York' },
        { scope: 'experience', field: 'seniority', operator: '=', value: 'Senior' },
        { scope: 'company', field: 'locations', subfield: 'country_name', operator: '=', value: 'United Kingdom' },
        { scope: 'company', field: 'technographics', subfield: 'vendor', operator: '=', value: 'Salesforce' },
        { scope: 'predicate', field: 'person.location_country', operator: '=', value: 'United Kingdom' },
      ],
    });
    const query = buildClayQuery(criteria, 'people', groups);

    expect(query).toContain('location_city = "New York"');
    expect(query).toContain('experiences.any(is_current = true and seniority = "Senior"');
    expect(query).toContain('company.locations.any(country_name = "United Kingdom")');
    expect(query).toContain('company.technographics.any(vendor = "Salesforce")');
    expect(query).toContain('location_country = "United Kingdom"');
    const companyQuery = buildClayQuery(criteria, 'companies', groups);
    expect(companyQuery).toContain('people.exists(');
    expect(companyQuery).toContain('person.location_country = "United Kingdom"');
  });

  test('accepts dot-qualified people-predicate field names in advanced filters', () => {
    expect(validateCriteria(validCriteria({
      advancedFilters: [{
        scope: 'predicate',
        field: 'person.location_country',
        operator: '=',
        value: 'United Kingdom',
      }],
    })).advancedFilters).toEqual([{
      scope: 'predicate',
      field: 'person.location_country',
      operator: '=',
      value: 'United Kingdom',
    }]);
  });

  test('rejects an industry outside Clay’s current enum before creating a search', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(industryReferenceResponse());
    const service = createClayService({ apiKey: 'clay-test-key', fetchImpl });

    await expect(service.search(validCriteria({ industries: ['Ecommerce'] }))).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(/not in Clay's supported industry list/i),
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  test('uses the documented API key header, joins actual company data, and leaves absent email empty', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(industryReferenceResponse())
      .mockResolvedValueOnce(apiResponse({ search_id: 'people-search', source_type: 'people' }))
      .mockResolvedValueOnce(apiResponse({
        source_type: 'people',
        has_more: false,
        data: [{
          clay_profile_id: 42,
          name: 'A. Founder',
          linkedin_url: 'https://linkedin.com/in/founder',
          matched_experiences: [{
            company: 'Acme',
            company_domain: 'acme.example',
            title: 'Founder',
            is_current: true,
          }],
        }],
      }))
      .mockResolvedValueOnce(apiResponse({ search_id: 'company-search', source_type: 'companies' }))
      .mockResolvedValueOnce(apiResponse({
        source_type: 'companies',
        has_more: false,
        data: [{
          clay_company_id: 8,
          name: 'Acme',
          domain: 'acme.example',
          industry: 'Retail',
          type: 'Privately held',
          size: '51-200',
          country: 'United Kingdom',
          linkedin_url: 'https://linkedin.com/company/acme',
        }],
      }));
    const logger = { info: jest.fn() };
    const service = createClayService({ apiKey: 'clay-test-key', fetchImpl, logger });

    const result = await service.search(validCriteria());

    expect(result.leads).toEqual([expect.objectContaining({
      id: '42',
      companyName: 'Acme',
      website: 'acme.example',
      industry: 'Retail',
      companyType: 'Privately held',
      employeeCount: '51-200',
      country: 'United Kingdom',
      contactName: 'A. Founder',
      jobTitle: 'Founder',
      businessEmail: null,
      linkedinUrl: 'https://linkedin.com/in/founder',
    })]);
    expect(fetchImpl.mock.calls[1][0]).toBe('https://api.clay.com/public/v0/search/query-mode');
    expect(fetchImpl.mock.calls[1][1].headers['clay-api-key']).toBe('clay-test-key');
    expect(fetchImpl.mock.calls[1][1].headers.Authorization).toBeUndefined();
    expect(JSON.parse(fetchImpl.mock.calls[3][1].body).query)
      .toContain('domain in ("acme.example")');
    expect(logger.info).toHaveBeenCalledWith('[Clay] Lead search completed', {
      resultCount: 1,
      hasMore: false,
    });
  });

  test('looks up companies by returned people domains even for industry-only searches', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(industryReferenceResponse(['Retail']))
      .mockResolvedValueOnce(apiResponse({ search_id: 'people-search', source_type: 'people' }))
      .mockResolvedValueOnce(apiResponse({
        source_type: 'people',
        has_more: false,
        data: [{
          clay_profile_id: 42,
          name: 'A. Founder',
          linkedin_url: null,
          matched_experiences: [{
            company: 'Acme',
            company_domain: 'acme.example',
            title: 'Founder',
            is_current: true,
          }],
        }],
      }))
      .mockResolvedValueOnce(apiResponse({ search_id: 'company-search', source_type: 'companies' }))
      .mockResolvedValueOnce(apiResponse({
        source_type: 'companies',
        has_more: false,
        data: [{
          clay_company_id: 8,
          name: 'Acme',
          domain: 'acme.example',
          industry: 'Retail',
          type: 'Privately Held',
          size: '51-200',
          country: 'United Kingdom',
          linkedin_url: null,
        }],
      }));
    const service = createClayService({
      apiKey: 'clay-test-key',
      fetchImpl,
      logger: { info: jest.fn() },
    });

    const result = await service.search(validCriteria({
      industries: ['Retail'],
      companyTypes: [],
      minEmployees: null,
      maxEmployees: null,
      jobTitles: [],
    }));

    expect(result.leads[0]).toEqual(expect.objectContaining({
      industry: 'Retail',
      companyType: 'Privately Held',
      employeeCount: '51-200',
      country: 'United Kingdom',
    }));
    expect(fetchImpl).toHaveBeenCalledTimes(5);
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body).query)
      .toContain('company.industry = "Retail"');
    expect(JSON.parse(fetchImpl.mock.calls[3][1].body).query)
      .toContain('domain in ("acme.example")');
  });

  test('pages through results and deduplicates people returned by Clay', async () => {
    const peopleRecords = Array.from({ length: 60 }, (_, index) => ({
      clay_profile_id: index + 1,
      name: `Person ${index}`,
      first_name: null,
      last_name: null,
      linkedin_url: null,
      location: { name: null, city: null, state_or_province: null },
      matched_experiences: [],
    }));
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(industryReferenceResponse())
      .mockResolvedValueOnce(apiResponse({ search_id: 'people', source_type: 'people' }))
      .mockResolvedValueOnce(apiResponse({ source_type: 'people', has_more: true, data: peopleRecords.slice(0, 50) }))
      .mockResolvedValueOnce(apiResponse({ source_type: 'people', has_more: false, data: peopleRecords.slice(50) }));
    const service = createClayService({ apiKey: 'clay-test-key', fetchImpl, logger: { info: jest.fn() } });

    const result = await service.search(validCriteria({ limit: 60 }));

    expect(result.leads).toHaveLength(60);
    expect(result.leads[59].id).toBe('60');
    expect(result.hasMore).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  test('maps Clay authentication, rate-limit, and timeout failures to useful errors', async () => {
    const authFailure = createClayService({
      apiKey: 'invalid',
      fetchImpl: async () => apiResponse({ message: 'Authentication failed' }, 401),
    });
    await expect(authFailure.search(validCriteria())).rejects.toMatchObject({
      statusCode: 502,
      message: expect.stringMatching(/Clay rejected the API key/i),
    });

    const rateLimit = createClayService({
      apiKey: 'valid',
      fetchImpl: async () => apiResponse({ message: 'Too many requests' }, 429, { 'retry-after': '7' }),
    });
    await expect(rateLimit.search(validCriteria())).rejects.toMatchObject({
      statusCode: 429,
      retryAfterSeconds: 7,
    });

    const timeout = createClayService({
      apiKey: 'valid',
      timeoutMs: 5,
      fetchImpl: (_, options) => new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      }),
    });
    await expect(timeout.search(validCriteria())).rejects.toMatchObject({
      statusCode: 504,
      message: expect.stringMatching(/timed out/i),
    });
  });

  test('surfaces Clay query validation details without exposing the API key', async () => {
    const service = createClayService({
      apiKey: 'clay-secret-test-key',
      fetchImpl: jest.fn()
        .mockResolvedValueOnce(industryReferenceResponse())
        .mockResolvedValueOnce(apiResponse({
          message: 'Unknown search field: company.type; request key clay-secret-test-key',
        }, 400)),
    });

    await expect(service.search(validCriteria())).rejects.toMatchObject({
      statusCode: 400,
      message: 'Clay rejected the search query: Unknown search field: company.type; request key [redacted]',
    });
  });

  test('reports missing server-side Clay credentials without making a network request', async () => {
    const fetchImpl = jest.fn();
    const service = createClayService({ apiKey: '', fetchImpl });
    await expect(service.search(validCriteria())).rejects.toMatchObject({
      statusCode: 503,
      message: expect.stringMatching(/CLAY_API_KEY/i),
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('Lead Finder routes and Excel export', () => {
  function makeApp(clayService) {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: req.get('x-user-id') || 'user-a' };
      next();
    });
    app.use('/api/leads', createLeadFinderRouter({ clayService }));
    return app;
  }

  test('serves the Lead Finder page at its protected application route', async () => {
    const response = await request(appServer).get('/lead-finder');
    expect(response.status).toBe(200);
    expect(response.text).toContain('<title>Lead Finder');
    expect(response.text).toContain('/js/lead-finder.js');
  });

  test('serves Clay-supported industry options through the authenticated API', async () => {
    const app = makeApp({
      getIndustryOptions: jest.fn().mockResolvedValue(['Retail', 'Software Development']),
      search: jest.fn(),
    });
    const response = await request(app).get('/api/leads/industries');

    expect(response.status).toBe(200);
    expect(response.body.industries).toEqual(['Retail', 'Software Development']);
  });

  test('serves the grouped Clay field catalog through the authenticated API', async () => {
    const groups = [{
      title: 'People fields',
      fields: [{ name: 'full_name', type: 'string', description: 'Full name of the person.' }],
    }];
    const app = makeApp({
      getSearchFieldCatalog: jest.fn().mockResolvedValue(groups),
      search: jest.fn(),
    });
    const response = await request(app).get('/api/leads/fields');

    expect(response.status).toBe(200);
    expect(response.body.groups).toEqual(groups);
  });

  test('validates input and does not call Clay for an empty search', async () => {
    const clayService = { search: jest.fn() };
    const app = makeApp(clayService);
    const response = await request(app).post('/api/leads/search').send({ limit: 10 });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/at least one search filter/i);
    expect(clayService.search).not.toHaveBeenCalled();
  });

  test('keeps results private to the searching user and exports only selected rows as XLSX', async () => {
    const clayService = {
      search: jest.fn().mockResolvedValue({
        leads: [makeLead(1), makeLead(2)],
        hasMore: false,
      }),
    };
    const app = makeApp(clayService);
    const searchResponse = await request(app)
      .post('/api/leads/search')
      .send(validCriteria());

    expect(searchResponse.status).toBe(200);
    expect(searchResponse.body.total).toBe(2);
    expect((await request(app)
      .get(`/api/leads/search/${searchResponse.body.searchId}`)
      .set('x-user-id', 'user-b')).status).toBe(404);

    const exportResponse = await request(app)
      .post(`/api/leads/search/${searchResponse.body.searchId}/export`)
      .send({ selectedIds: ['2'] })
      .buffer(true)
      .parse(parseBinary);

    expect(exportResponse.status).toBe(200);
    expect(exportResponse.headers['content-type']).toMatch(/spreadsheetml/);
    expect(exportResponse.headers['content-disposition']).toMatch(/Clay_Leads_.*\.xlsx/);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(exportResponse.body);
    const sheet = workbook.getWorksheet('Clay Leads');
    expect(sheet.getRow(1).getCell(1).value).toBe('Company Name');
    expect(sheet.getRow(1).font.bold).toBe(true);
    expect(sheet.rowCount).toBe(2);
    expect(sheet.getRow(2).getCell(1).value).toBe('Company 2');
  });

  test('exports all current results when no leads are selected and preserves empty Clay results', async () => {
    const clayService = {
      search: jest.fn()
        .mockResolvedValueOnce({ leads: [makeLead(1), makeLead(2)], hasMore: false })
        .mockResolvedValueOnce({ leads: [], hasMore: false }),
    };
    const app = makeApp(clayService);
    const firstSearch = await request(app).post('/api/leads/search').send(validCriteria());
    const exportResponse = await request(app)
      .get(`/api/leads/search/${firstSearch.body.searchId}/export`)
      .buffer(true)
      .parse(parseBinary);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(exportResponse.body);
    expect(workbook.getWorksheet('Clay Leads').rowCount).toBe(3);

    const emptySearch = await request(app).post('/api/leads/search').send(validCriteria());
    expect(emptySearch.body).toMatchObject({ total: 0, leads: [], hasMore: false });
  });

  test('rejects selected lead identifiers that are not in the user search', async () => {
    const app = makeApp({ search: async () => ({ leads: [makeLead(1)], hasMore: false }) });
    const searchResponse = await request(app).post('/api/leads/search').send(validCriteria());
    const exportResponse = await request(app)
      .post(`/api/leads/search/${searchResponse.body.searchId}/export`)
      .send({ selectedIds: ['outside-search'] });

    expect(exportResponse.status).toBe(400);
    expect(exportResponse.body.error).toMatch(/do not belong/i);
  });

  test('returns rate-limit details without pretending a failed Clay request succeeded', async () => {
    const app = makeApp({
      search: async () => {
        const error = new Error('Clay is rate limiting searches.');
        error.statusCode = 429;
        error.retryAfterSeconds = 5;
        throw error;
      },
    });
    const response = await request(app).post('/api/leads/search').send(validCriteria());

    expect(response.status).toBe(429);
    expect(response.body).toEqual({
      error: 'Clay is rate limiting searches.',
      retryAfterSeconds: 5,
    });
  });
});

describe('Instantly Lead Finder integration', () => {
  test('validates Instantly criteria and builds supported search_filters payload', () => {
    expect(() => validateInstantlyCriteria({})).toThrow(/at least one search filter/i);
    expect(() => validateInstantlyCriteria({ industries: ['Unsupported Industry'] }))
      .toThrow(/supported Instantly industries/i);

    const payload = buildInstantlyPayload({
      country: 'United States',
      industries: ['Retail'],
      employeeCounts: ['25 - 100'],
      levels: ['C-Level'],
      departments: ['Sales'],
      jobTitles: ['CEO'],
      companyNames: ['Acme'],
      domains: ['acme.com'],
      oneLeadPerCompany: true,
    });

    expect(payload).toEqual({
      search_filters: {
        title: { include: ['CEO'], exclude: [] },
        company_locations: { include: [{ country: 'United States' }], exclude: [] },
        industry: { include: ['Retail'], exclude: [] },
        employeeCount: ['25 - 100'],
        level: ['C-Level'],
        department: ['Sales'],
        company_name: { include: ['Acme'], exclude: [] },
        domains: ['acme.com'],
      },
      skip_owned_leads: false,
      show_one_lead_per_company: true,
    });
  });

  test('calls Instantly preview endpoint with Bearer token and normalizes leads', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(apiResponse({
      number_of_leads: 100,
      number_of_redacted_results: 50,
      leads: [{
        firstName: 'Jane',
        lastName: 'Doe',
        fullName: 'Jane Doe',
        jobTitle: 'CEO',
        location: 'London, United Kingdom',
        linkedIn: 'linkedin.com/in/janedoe',
        companyName: 'Acme Ltd',
        companyDomain: 'acme.co.uk',
        companyId: '123',
      }],
    }));
    const service = createInstantlyService({
      apiKey: 'inst-test-key',
      fetchImpl,
      logger: { info: jest.fn() },
    });

    const result = await service.search({ jobTitles: ['CEO'] });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.instantly.ai/api/v2/supersearch-enrichment/preview-leads-from-supersearch',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer inst-test-key',
        }),
      })
    );
    expect(result.leads[0]).toMatchObject({
      companyName: 'Acme Ltd',
      website: 'acme.co.uk',
      contactName: 'Jane Doe',
      jobTitle: 'CEO',
      location: 'London, United Kingdom',
      linkedinUrl: 'https://linkedin.com/in/janedoe',
    });
  });

  test('serves Instantly search and XLSX export routes', async () => {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: 'user-1' };
      next();
    });
    app.use('/api/leads', createLeadFinderRouter({
      clayService: { search: async () => ({ leads: [], hasMore: false }) },
      instantlyService: {
        search: async () => ({
          totalAvailable: 10,
          leads: [{
            id: 'inst-1',
            companyName: 'Acme',
            website: 'acme.com',
            contactName: 'Jane Doe',
            jobTitle: 'CEO',
            location: 'United States',
            linkedinUrl: 'https://linkedin.com/in/janedoe',
          }],
        }),
      },
    }));

    const searchRes = await request(app)
      .post('/api/leads/instantly/search')
      .send({ jobTitles: ['CEO'] });
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.total).toBe(1);

    const exportRes = await request(app)
      .post(`/api/leads/instantly/search/${searchRes.body.searchId}/export`)
      .send({ selectedIds: ['inst-1'] })
      .buffer(true)
      .parse(parseBinary);
    expect(exportRes.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(exportRes.body);
    expect(workbook.getWorksheet('Instantly Leads').rowCount).toBe(2);
  });
});
