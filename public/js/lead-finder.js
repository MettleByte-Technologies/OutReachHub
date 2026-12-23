document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('lead-search-form');
  const countryInput = document.getElementById('lf-country');
  const industryInput = document.getElementById('lf-industry-input');
  const industryDatalist = document.getElementById('lf-industry-options');
  const industryAddButton = document.getElementById('lf-industry-add');
  const industryHelp = document.getElementById('lf-industry-help');
  const minEmployeesInput = document.getElementById('lf-min-employees');
  const maxEmployeesInput = document.getElementById('lf-max-employees');
  const leadCountSelect = document.getElementById('lf-lead-count');
  const submitButton = document.getElementById('lf-submit');
  const formError = document.getElementById('lf-form-error');
  const resultsSection = document.getElementById('lf-results');
  const resultsSummary = document.getElementById('lf-results-summary');
  const resultsError = document.getElementById('lf-results-error');
  const loadingState = document.getElementById('lf-loading-state');
  const emptyState = document.getElementById('lf-empty-state');
  const tableWrap = document.getElementById('lf-table-wrap');
  const tableBody = document.getElementById('lf-table-body');
  const pagination = document.getElementById('lf-pagination');
  const pageSummary = document.getElementById('lf-page-summary');
  const previousPageButton = document.getElementById('lf-previous-page');
  const nextPageButton = document.getElementById('lf-next-page');
  const resultSearchInput = document.getElementById('lf-result-search');
  const industryFilter = document.getElementById('lf-filter-industry');
  const countryFilter = document.getElementById('lf-filter-country');
  const selectAllInput = document.getElementById('lf-select-all');
  const exportButton = document.getElementById('lf-export-button');
  const toast = document.getElementById('lf-toast');
  const PAGE_SIZE = 10;
  const resultColumns = [
    ['companyName', null],
    ['website', 'website'],
    ['industry', null],
    ['companyType', null],
    ['employeeCount', null],
    ['country', null],
    ['contactName', null],
    ['jobTitle', null],
    ['businessEmail', 'email'],
    ['linkedinUrl', 'linkedin'],
  ];
  const tagValues = { industry: [], title: [] };
  let supportedIndustries = [];
  let leads = [];
  let searchId = '';
  let hasMore = false;
  let currentPage = 1;
  let toastTimer;
  const selectedIds = new Set();

  function showToast(message, type = 'success') {
    toast.textContent = message;
    toast.classList.toggle('error', type === 'error');
    toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toast.hidden = true; }, 4000);
  }

  function setError(element, message) {
    element.textContent = message;
    element.hidden = !message;
  }

  function renderTags(type) {
    const chipsElement = document.getElementById(type === 'industry' ? 'lf-industry-chips' : 'lf-title-chips');
    chipsElement.replaceChildren();
    tagValues[type].forEach((value, index) => {
      const chip = document.createElement('span');
      chip.className = 'lf-chip';
      chip.append(document.createTextNode(value));
      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.setAttribute('aria-label', `Remove ${value}`);
      removeButton.textContent = '×';
      removeButton.addEventListener('click', () => {
        tagValues[type].splice(index, 1);
        renderTags(type);
      });
      chip.append(removeButton);
      chipsElement.append(chip);
    });
  }

  function addTag(type) {
    const input = document.getElementById(type === 'industry' ? 'lf-industry-input' : 'lf-title-input');
    const value = input.value.trim().replace(/,$/, '').trim();
    if (!value) return true;
    if (value.length > 100) {
      showToast('Entries must be 100 characters or fewer.', 'error');
      return false;
    }
    const tagValue = type === 'industry'
      ? supportedIndustries.find(industry => industry.toLowerCase() === value.toLowerCase())
      : value;
    if (type === 'industry' && !tagValue) {
      showToast('Choose an exact industry from Clay’s supported suggestions.', 'error');
      return false;
    }
    if (tagValues[type].some(existing => existing.toLowerCase() === tagValue.toLowerCase())) {
      input.value = '';
      return true;
    }
    if (tagValues[type].length >= 10) {
      showToast('Add no more than 10 entries in this field.', 'error');
      return false;
    }
    tagValues[type].push(tagValue);
    input.value = '';
    renderTags(type);
    return true;
  }

  document.querySelectorAll('[data-add-tag]').forEach(button => {
    button.addEventListener('click', () => addTag(button.dataset.addTag));
  });
  [['industry', 'lf-industry-input'], ['title', 'lf-title-input']].forEach(([type, id]) => {
    document.getElementById(id).addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ',') {
        event.preventDefault();
        addTag(type);
      }
    });
  });

  function selectedLeadCount() {
    return Number(leadCountSelect.value);
  }

  function buildCriteria() {
    if (!addTag('industry')) {
      throw new Error('Choose an exact industry from Clay’s supported suggestions.');
    }
    addTag('title');
    const criteria = {
      country: countryInput.value,
      industries: tagValues.industry.slice(),
      companyTypes: Array.from(document.querySelectorAll('input[name="companyType"]:checked'), input => input.value),
      minEmployees: minEmployeesInput.value || null,
      maxEmployees: maxEmployeesInput.value || null,
      jobTitles: tagValues.title.slice(),
      limit: selectedLeadCount(),
    };

    if (criteria.minEmployees !== null && (!Number.isSafeInteger(Number(criteria.minEmployees)) || Number(criteria.minEmployees) < 1)) {
      throw new Error('Minimum employees must be a positive whole number.');
    }
    if (criteria.maxEmployees !== null && (!Number.isSafeInteger(Number(criteria.maxEmployees)) || Number(criteria.maxEmployees) < 1)) {
      throw new Error('Maximum employees must be a positive whole number.');
    }
    if (criteria.minEmployees && criteria.maxEmployees && Number(criteria.minEmployees) > Number(criteria.maxEmployees)) {
      throw new Error('Minimum employees cannot exceed maximum employees.');
    }
    if (!criteria.country && !criteria.industries.length && !criteria.companyTypes.length
        && !criteria.jobTitles.length && criteria.minEmployees === null && criteria.maxEmployees === null) {
      throw new Error('Add at least one search filter before finding leads.');
    }
    return criteria;
  }

  async function readJson(response) {
    try {
      return await response.json();
    } catch {
      return {};
    }
  }

  function authHeaders(json = false) {
    const token = Auth.getToken();
    return {
      ...(json ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

  async function loadIndustryOptions() {
    try {
      const response = await fetch('/api/leads/industries', { headers: authHeaders() });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || 'Could not load Clay’s supported industries.');
      if (!Array.isArray(data.industries) || data.industries.length === 0
          || data.industries.some(industry => typeof industry !== 'string')) {
        throw new Error('Clay returned an invalid industry list.');
      }

      supportedIndustries = data.industries;
      industryDatalist.replaceChildren(...supportedIndustries.map(industry => {
        const option = document.createElement('option');
        option.value = industry;
        return option;
      }));
      industryInput.disabled = false;
      industryAddButton.disabled = false;
      industryInput.placeholder = 'Search supported industries';
      industryHelp.textContent = 'Choose an exact value from Clay’s supported industry list.';
    } catch (error) {
      industryHelp.textContent = `Could not load Clay’s supported industries. ${error.message}`;
    }
  }

  function clearResultsForSearch() {
    leads = [];
    searchId = '';
    hasMore = false;
    selectedIds.clear();
    currentPage = 1;
    resultsError.hidden = true;
    emptyState.hidden = true;
    tableWrap.hidden = true;
    pagination.hidden = true;
    selectAllInput.checked = false;
    selectAllInput.indeterminate = false;
    exportButton.disabled = true;
  }

  function setSearchLoading(isLoading) {
    submitButton.disabled = isLoading;
    submitButton.classList.toggle('is-loading', isLoading);
    submitButton.setAttribute('aria-busy', isLoading ? 'true' : 'false');
    submitButton.querySelector('.lf-button-label').textContent = isLoading ? 'Searching…' : 'Find Leads';
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    setError(formError, '');
    let criteria;
    try {
      criteria = buildCriteria();
    } catch (error) {
      setError(formError, error.message);
      return;
    }

    clearResultsForSearch();
    resultsSection.hidden = false;
    loadingState.hidden = false;
    resultsSummary.textContent = 'Searching Clay…';
    setSearchLoading(true);

    try {
      const response = await fetch('/api/leads/search', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(criteria),
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || 'Lead search failed. Please try again.');

      searchId = data.searchId;
      leads = Array.isArray(data.leads) ? data.leads : [];
      hasMore = data.hasMore === true;
      currentPage = 1;
      populateFilters();
      resultsSummary.textContent = `${data.total} ${data.total === 1 ? 'lead' : 'leads'} retrieved${hasMore ? ' · more are available from Clay' : ''}`;
      loadingState.hidden = true;
      renderResults();
      showToast(leads.length
        ? `${leads.length} ${leads.length === 1 ? 'lead' : 'leads'} found.`
        : 'No leads matched those criteria.');
    } catch (error) {
      loadingState.hidden = true;
      setError(resultsError, error.message || 'Lead search failed. Please try again.');
      resultsSummary.textContent = 'Search could not be completed.';
      showToast(error.message || 'Lead search failed. Please try again.', 'error');
    } finally {
      setSearchLoading(false);
    }
  });

  function populateFilters() {
    setOptions(industryFilter, 'All industries', uniqueValues('industry'));
    setOptions(countryFilter, 'All countries', uniqueValues('country'));
  }

  function uniqueValues(key) {
    return Array.from(new Set(leads.map(lead => lead[key]).filter(value => typeof value === 'string' && value.trim())))
      .sort((a, b) => a.localeCompare(b));
  }

  function setOptions(select, label, values) {
    select.replaceChildren(new Option(label, ''));
    values.forEach(value => select.add(new Option(value, value)));
  }

  function getFilteredLeads() {
    const searchTerm = resultSearchInput.value.trim().toLowerCase();
    return leads.filter(lead => {
      if (industryFilter.value && lead.industry !== industryFilter.value) return false;
      if (countryFilter.value && lead.country !== countryFilter.value) return false;
      if (!searchTerm) return true;
      return Object.values(lead).some(value => String(value || '').toLowerCase().includes(searchTerm));
    });
  }

  function safeLink(value, type) {
    if (typeof value !== 'string' || !value.trim()) return null;
    if (type === 'email') {
      const address = value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return null;
      return { href: `mailto:${address}`, text: address };
    }

    const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    try {
      const url = new URL(candidate);
      if (!['http:', 'https:'].includes(url.protocol)) return null;
      return {
        href: url.href,
        text: type === 'linkedin' ? 'Open profile' : url.hostname.replace(/^www\./i, ''),
      };
    } catch {
      return null;
    }
  }

  function appendValueCell(row, key, value, type) {
    const cell = document.createElement('td');
    cell.dataset.leadField = key;
    const link = type ? safeLink(value, type) : null;
    if (link) {
      const anchor = document.createElement('a');
      anchor.href = link.href;
      anchor.textContent = link.text;
      if (type !== 'email') {
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
      }
      cell.append(anchor);
    } else {
      cell.textContent = value === null || value === undefined || value === '' ? 'N/A' : String(value);
    }
    row.append(cell);
  }

  function renderResults() {
    tableBody.replaceChildren();
    const filtered = getFilteredLeads();
    const pageCount = Math.ceil(filtered.length / PAGE_SIZE);
    currentPage = Math.min(Math.max(1, currentPage), Math.max(1, pageCount));
    const start = (currentPage - 1) * PAGE_SIZE;
    const currentLeads = filtered.slice(start, start + PAGE_SIZE);
    const allVisibleSelected = filtered.length > 0 && filtered.every(lead => selectedIds.has(lead.id));
    const someVisibleSelected = filtered.some(lead => selectedIds.has(lead.id));

    selectAllInput.checked = allVisibleSelected;
    selectAllInput.indeterminate = someVisibleSelected && !allVisibleSelected;
    selectAllInput.disabled = filtered.length === 0;
    exportButton.disabled = leads.length === 0;
    emptyState.hidden = filtered.length > 0;
    tableWrap.hidden = filtered.length === 0;
    pagination.hidden = filtered.length <= PAGE_SIZE;
    if (leads.length > 0 && filtered.length === 0) {
      emptyState.querySelector('strong').textContent = 'No leads match these filters';
      emptyState.querySelector('span').textContent = 'Try a different search term or remove a filter.';
    } else {
      emptyState.querySelector('strong').textContent = 'No leads found';
      emptyState.querySelector('span').textContent = 'Try broadening your criteria and search again.';
    }

    currentLeads.forEach(lead => {
      const row = document.createElement('tr');
      const checkboxCell = document.createElement('td');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'lf-row-check';
      checkbox.checked = selectedIds.has(lead.id);
      checkbox.setAttribute('aria-label', `Select ${lead.contactName || lead.companyName || 'lead'}`);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) selectedIds.add(lead.id);
        else selectedIds.delete(lead.id);
        renderResults();
      });
      checkboxCell.append(checkbox);
      row.append(checkboxCell);

      resultColumns.forEach(([key, type]) => appendValueCell(row, key, lead[key], type));
      tableBody.append(row);
    });

    const availableFields = new Set(resultColumns
      .filter(([key]) => leads.some(lead => {
        const value = lead[key];
        return value !== null && value !== undefined
          && (typeof value !== 'string' || value.trim() !== '');
      }))
      .map(([key]) => key));
    resultsSection.querySelectorAll('.lf-table [data-lead-field]').forEach(cell => {
      cell.hidden = !availableFields.has(cell.dataset.leadField);
    });

    pageSummary.textContent = filtered.length
      ? `Showing ${start + 1}–${Math.min(start + PAGE_SIZE, filtered.length)} of ${filtered.length} leads${selectedIds.size ? ` · ${selectedIds.size} selected` : ''}`
      : '';
    previousPageButton.disabled = currentPage <= 1;
    nextPageButton.disabled = currentPage >= pageCount;
  }

  [resultSearchInput, industryFilter, countryFilter].forEach(control => {
    control.addEventListener('input', () => {
      currentPage = 1;
      renderResults();
    });
    control.addEventListener('change', () => {
      currentPage = 1;
      renderResults();
    });
  });

  selectAllInput.addEventListener('change', () => {
    const visibleLeads = getFilteredLeads();
    if (selectAllInput.checked) visibleLeads.forEach(lead => selectedIds.add(lead.id));
    else visibleLeads.forEach(lead => selectedIds.delete(lead.id));
    renderResults();
  });

  previousPageButton.addEventListener('click', () => {
    currentPage -= 1;
    renderResults();
  });
  nextPageButton.addEventListener('click', () => {
    currentPage += 1;
    renderResults();
  });

  exportButton.addEventListener('click', async () => {
    if (!searchId) return;
    const buttonLabel = exportButton.querySelector('span');
    const originalLabel = buttonLabel.textContent;
    exportButton.disabled = true;
    buttonLabel.textContent = 'Preparing…';

    try {
      const response = await fetch(`/api/leads/search/${encodeURIComponent(searchId)}/export`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ selectedIds: Array.from(selectedIds) }),
      });
      if (!response.ok) {
        const data = await readJson(response);
        throw new Error(data.error || 'Excel export failed. Please try again.');
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/i)?.[1] || 'Clay_Leads.xlsx';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
      showToast(`Excel file downloaded with ${selectedIds.size ? selectedIds.size : leads.length} leads.`);
    } catch (error) {
      showToast(error.message || 'Excel export failed. Please try again.', 'error');
    } finally {
      buttonLabel.textContent = originalLabel;
      renderResults();
    }
  });

  loadIndustryOptions();

  // ── Lead Finder Tabs ────────────────────────────────────────────────────────
  const tabButtons = document.querySelectorAll('.tab-btn');
  const tabPanes = document.querySelectorAll('.tab-pane');

  function activateTab(targetId) {
    const targetBtn = Array.from(tabButtons).find(b => b.dataset.tab === targetId);
    const pane = document.getElementById(targetId);
    if (!targetBtn || !pane) return;

    tabButtons.forEach(b => b.classList.remove('active'));
    tabPanes.forEach(p => p.classList.remove('active'));
    targetBtn.classList.add('active');
    pane.classList.add('active');
  }

  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => activateTab(btn.dataset.tab));
  });

  const requestedTab = new URLSearchParams(window.location.search).get('tab');
  if (requestedTab === 'tab-clay' || requestedTab === 'clay') {
    activateTab('tab-clay');
  } else if (requestedTab === 'tab-instantly' || requestedTab === 'instantly') {
    activateTab('tab-instantly');
  } else if (requestedTab === 'tab-linkedin' || requestedTab === 'tab-leads' || requestedTab === 'linkedin') {
    activateTab('tab-linkedin');
  }

  // ── Get Lead from LinkedIn (Search by URL) ──────────────────────────────────
  const liLeadSearchForm = document.getElementById('li-lead-search-form');
  const leadSearchUrlInput = document.getElementById('lead-search-url');
  const leadSearchCategorySelect = document.getElementById('lead-search-category');
  const leadSearchLimitSelect = document.getElementById('lead-search-limit');
  const leadSearchBtn = document.getElementById('lead-search-btn');
  const leadSearchStatus = document.getElementById('lead-search-status');
  const leadResultsActions = document.getElementById('lead-results-actions');
  const leadSelectAllCheckbox = document.getElementById('lead-select-all');
  const leadSelectedCount = document.getElementById('lead-selected-count');
  const leadAddQueueBtn = document.getElementById('lead-add-queue-btn');
  const leadLoadMoreBtn = document.getElementById('lead-load-more-btn');
  const leadDownloadCsvBtn = document.getElementById('lead-download-csv-btn');
  const leadResultsTbody = document.getElementById('lead-results-tbody');
  const leadResultsEmpty = document.getElementById('lead-results-empty');

  let foundLeads = [];
  let leadNextCursor = null;
  let lastLeadSearchUrl = '';
  let lastLeadSearchCategory = 'people';
  const selectedLeadKeys = new Set();

  function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[character]));
  }

  async function linkedinApi(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...authHeaders(Boolean(options.body)),
        ...(options.headers || {}),
      },
    });
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('The LinkedIn API is not loaded. Restart the server and reload this page.');
    }
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error || 'Request failed');
      error.retryAfterSeconds = result.retryAfterSeconds;
      throw error;
    }
    return result;
  }

  function getLeadKey(lead) {
    return String(lead.publicIdentifier || lead.profileUrl || '').toLowerCase();
  }

  function showLeadStatus(text, kind) {
    if (!leadSearchStatus) return;
    leadSearchStatus.textContent = text;
    leadSearchStatus.className = `message ${kind || ''}`;
  }

  function updateLeadSelectionUi() {
    const selectableLeads = foundLeads.filter(l => !l.alreadySent && !l.inQueue);
    let selectedCount = 0;
    selectableLeads.forEach(l => {
      if (selectedLeadKeys.has(getLeadKey(l))) selectedCount++;
    });

    if (leadSelectedCount) leadSelectedCount.textContent = String(selectedCount);
    if (leadAddQueueBtn) leadAddQueueBtn.disabled = selectedCount === 0;
    if (leadSelectAllCheckbox) {
      leadSelectAllCheckbox.disabled = selectableLeads.length === 0;
      leadSelectAllCheckbox.checked = selectableLeads.length > 0 && selectedCount === selectableLeads.length;
    }
  }

  function renderFoundLeads() {
    if (!leadResultsTbody) return;

    if (!foundLeads.length) {
      leadResultsTbody.innerHTML = '';
      if (leadResultsEmpty) leadResultsEmpty.style.display = 'block';
      if (leadResultsActions) leadResultsActions.style.display = 'none';
      if (leadLoadMoreBtn) leadLoadMoreBtn.style.display = 'none';
      updateLeadSelectionUi();
      return;
    }

    if (leadResultsEmpty) leadResultsEmpty.style.display = 'none';
    if (leadResultsActions) leadResultsActions.style.display = 'flex';
    if (leadLoadMoreBtn) leadLoadMoreBtn.style.display = leadNextCursor ? 'inline-block' : 'none';

    leadResultsTbody.innerHTML = foundLeads.map((lead, idx) => {
      const key = getLeadKey(lead);
      const disabled = lead.alreadySent || lead.inQueue;
      const checked = !disabled && selectedLeadKeys.has(key);
      const isCompany = lead.type === 'company';

      let statusBadge = '<span class="status status-pending">New</span>';
      if (lead.alreadySent) {
        statusBadge = '<span class="status status-accepted">Already sent</span>';
      } else if (lead.inQueue) {
        statusBadge = '<span class="status status-sent">In queue</span>';
      }

      const subtitleParts = [lead.headline, lead.location].filter(Boolean);
      const subtitle = subtitleParts.length
        ? `<div style="font-size: 12px; color: var(--mute); margin-top: 2px;">${escapeHtml(subtitleParts.join(' · '))}</div>`
        : '';

      return `
        <tr>
          <td>
            <input type="checkbox" class="lead-row-checkbox" data-lead-idx="${idx}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} />
          </td>
          <td>
            <span class="type-badge ${isCompany ? 'type-company' : 'type-personal'}">${isCompany ? 'Company' : 'Personal'}</span>
          </td>
          <td>
            <div style="font-weight: 600; color: var(--ink);">${escapeHtml(lead.name || lead.publicIdentifier)}</div>
            ${subtitle}
            <a href="${escapeHtml(lead.profileUrl)}" target="_blank" rel="noreferrer" class="profile-link" style="font-size: 12px;">${escapeHtml(lead.profileUrl)}</a>
          </td>
          <td>${statusBadge}</td>
        </tr>
      `;
    }).join('');

    updateLeadSelectionUi();
  }

  async function runLeadSearch({ url, category, maxResults, cursor = null, append = false }) {
    const result = await linkedinApi('/api/linkedin/leads/search', {
      method: 'POST',
      body: JSON.stringify({ url, category, maxResults, cursor }),
    });

    const incoming = Array.isArray(result.leads) ? result.leads : [];
    if (!append) {
      foundLeads = [];
      selectedLeadKeys.clear();
    }

    const existingKeys = new Set(foundLeads.map(getLeadKey));
    let newlyAddedCount = 0;
    for (const lead of incoming) {
      const key = getLeadKey(lead);
      if (!key || existingKeys.has(key)) continue;
      existingKeys.add(key);
      foundLeads.push(lead);
      newlyAddedCount++;
      if (!lead.alreadySent && !lead.inQueue) {
        selectedLeadKeys.add(key);
      }
    }

    leadNextCursor = result.nextCursor || null;
    renderFoundLeads();
    return { incomingCount: incoming.length, newlyAddedCount };
  }

  if (liLeadSearchForm) {
    liLeadSearchForm.addEventListener('submit', async event => {
      event.preventDefault();
      const url = leadSearchUrlInput ? leadSearchUrlInput.value.trim() : '';
      const category = leadSearchCategorySelect ? leadSearchCategorySelect.value : 'people';
      const maxResults = leadSearchLimitSelect ? Number(leadSearchLimitSelect.value) : 25;
      if (!url) return;

      lastLeadSearchUrl = url;
      lastLeadSearchCategory = category;
      if (leadSearchBtn) {
        leadSearchBtn.disabled = true;
        leadSearchBtn.textContent = 'Searching…';
      }
      showLeadStatus('Fetching leads from LinkedIn… this may take a few seconds.', 'pending');

      try {
        const { incomingCount } = await runLeadSearch({ url, category, maxResults, append: false });
        if (incomingCount === 0) {
          showLeadStatus('No leads returned for this search URL. Check your filters or URL and try again.', 'error');
        } else {
          showLeadStatus(`Found ${foundLeads.length} lead(s). Review and add them to your outreach queue below.`, 'success');
        }
      } catch (err) {
        showLeadStatus(err.message, 'error');
      } finally {
        if (leadSearchBtn) {
          leadSearchBtn.disabled = false;
          leadSearchBtn.textContent = 'Find leads';
        }
      }
    });
  }

  if (leadLoadMoreBtn) {
    leadLoadMoreBtn.addEventListener('click', async () => {
      if (!leadNextCursor || !lastLeadSearchUrl) return;
      const maxResults = leadSearchLimitSelect ? Number(leadSearchLimitSelect.value) : 25;
      leadLoadMoreBtn.disabled = true;
      leadLoadMoreBtn.textContent = 'Loading…';
      try {
        const { newlyAddedCount } = await runLeadSearch({
          url: lastLeadSearchUrl,
          category: lastLeadSearchCategory,
          maxResults,
          cursor: leadNextCursor,
          append: true,
        });
        showLeadStatus(`Loaded ${newlyAddedCount} more lead(s). Total: ${foundLeads.length}.`, 'success');
      } catch (err) {
        showLeadStatus(err.message, 'error');
      } finally {
        leadLoadMoreBtn.disabled = false;
        leadLoadMoreBtn.textContent = 'Load more';
      }
    });
  }

  if (leadResultsTbody) {
    leadResultsTbody.addEventListener('change', event => {
      const checkbox = event.target.closest('.lead-row-checkbox');
      if (!checkbox) return;
      const idx = Number(checkbox.dataset.leadIdx);
      const lead = foundLeads[idx];
      if (!lead) return;
      const key = getLeadKey(lead);
      if (checkbox.checked) {
        selectedLeadKeys.add(key);
      } else {
        selectedLeadKeys.delete(key);
      }
      updateLeadSelectionUi();
    });
  }

  if (leadSelectAllCheckbox) {
    leadSelectAllCheckbox.addEventListener('change', () => {
      const checked = leadSelectAllCheckbox.checked;
      foundLeads.forEach(lead => {
        if (lead.alreadySent || lead.inQueue) return;
        const key = getLeadKey(lead);
        if (checked) {
          selectedLeadKeys.add(key);
        } else {
          selectedLeadKeys.delete(key);
        }
      });
      renderFoundLeads();
    });
  }

  if (leadAddQueueBtn) {
    leadAddQueueBtn.addEventListener('click', async () => {
      const leadsToAdd = foundLeads.filter(lead => !lead.alreadySent && !lead.inQueue && selectedLeadKeys.has(getLeadKey(lead)));
      if (!leadsToAdd.length) return;

      leadAddQueueBtn.disabled = true;
      leadAddQueueBtn.textContent = 'Adding…';
      try {
        const res = await linkedinApi('/api/linkedin/leads/queue', {
          method: 'POST',
          body: JSON.stringify({ leads: leadsToAdd }),
        });
        leadsToAdd.forEach(lead => {
          lead.inQueue = true;
          selectedLeadKeys.delete(getLeadKey(lead));
        });
        renderFoundLeads();
        if (window.HubOnboarding && typeof window.HubOnboarding.refreshNavProgress === 'function') {
          window.HubOnboarding.refreshNavProgress('linkedin');
        }
        showLeadStatus(res.message || 'Leads added to outreach queue.', 'success');
      } catch (err) {
        showLeadStatus(err.message, 'error');
      } finally {
        leadAddQueueBtn.textContent = 'Add selected to queue';
        updateLeadSelectionUi();
      }
    });
  }

  if (leadDownloadCsvBtn) {
    leadDownloadCsvBtn.addEventListener('click', () => {
      if (!foundLeads.length) return;
      const escapeCsv = val => `"${String(val || '').replace(/"/g, '""')}"`;
      const headers = ['Name', 'Type', 'Headline', 'Location', 'Profile URL', 'Status'];
      const rows = foundLeads.map(lead => [
        lead.name || lead.publicIdentifier,
        lead.type || 'personal',
        lead.headline || '',
        lead.location || '',
        lead.profileUrl || '',
        lead.alreadySent ? 'Sent' : (lead.inQueue ? 'Queued' : 'New'),
      ].map(escapeCsv).join(','));

      const csv = [headers.join(','), ...rows].join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = 'linkedin-leads.csv';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(downloadUrl);
    });
  }

  // ── Instantly Lead Finder ───────────────────────────────────────────────────
  const instForm = document.getElementById('inst-search-form');
  const instCountryInput = document.getElementById('inst-country');
  const instIndustryInput = document.getElementById('inst-industry');
  const instJobTitlesInput = document.getElementById('inst-job-titles');
  const instCompanyNamesInput = document.getElementById('inst-company-names');
  const instDomainsInput = document.getElementById('inst-domains');
  const instOnePerCompanyInput = document.getElementById('inst-one-per-company');
  const instSubmitBtn = document.getElementById('inst-submit');
  const instFormError = document.getElementById('inst-form-error');
  const instResultsSection = document.getElementById('inst-results');
  const instResultsSummary = document.getElementById('inst-results-summary');
  const instResultsError = document.getElementById('inst-results-error');
  const instLoadingState = document.getElementById('inst-loading-state');
  const instEmptyState = document.getElementById('inst-empty-state');
  const instTableWrap = document.getElementById('inst-table-wrap');
  const instTableBody = document.getElementById('inst-table-body');
  const instPagination = document.getElementById('inst-pagination');
  const instPageSummary = document.getElementById('inst-page-summary');
  const instPrevPageBtn = document.getElementById('inst-previous-page');
  const instNextPageBtn = document.getElementById('inst-next-page');
  const instResultSearch = document.getElementById('inst-result-search');
  const instSelectAll = document.getElementById('inst-select-all');
  const instExportBtn = document.getElementById('inst-export-button');

  let instLeads = [];
  let instSearchId = '';
  let instCurrentPage = 1;
  const instSelectedIds = new Set();

  function splitCommaList(value) {
    return String(value || '')
      .split(',')
      .map(item => item.trim())
      .filter(Boolean);
  }

  function instFilteredLeads() {
    const query = (instResultSearch?.value || '').trim().toLowerCase();
    return instLeads.filter(lead => !query || [
      lead.companyName,
      lead.website,
      lead.contactName,
      lead.jobTitle,
      lead.location,
      lead.linkedinUrl,
    ].some(val => String(val || '').toLowerCase().includes(query)));
  }

  function renderInstantlyResults() {
    if (!instTableBody) return;
    const filtered = instFilteredLeads();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    instCurrentPage = Math.min(Math.max(1, instCurrentPage), totalPages);
    const start = (instCurrentPage - 1) * PAGE_SIZE;
    const pageLeads = filtered.slice(start, start + PAGE_SIZE);

    instTableBody.replaceChildren();
    instEmptyState.hidden = filtered.length > 0;
    instTableWrap.hidden = filtered.length === 0;
    instPagination.hidden = filtered.length <= PAGE_SIZE;

    pageLeads.forEach(lead => {
      const row = document.createElement('tr');
      const checkCell = document.createElement('td');
      checkCell.className = 'lf-check-column';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = instSelectedIds.has(lead.id);
      checkbox.setAttribute('aria-label', `Select ${lead.contactName || lead.companyName || 'lead'}`);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) instSelectedIds.add(lead.id);
        else instSelectedIds.delete(lead.id);
        updateInstantlyControls(filtered, pageLeads);
      });
      checkCell.append(checkbox);
      row.append(checkCell);

      [
        ['companyName', null],
        ['website', 'website'],
        ['contactName', null],
        ['jobTitle', null],
        ['location', null],
        ['linkedinUrl', 'linkedin'],
      ].forEach(([field, linkType]) => appendValueCell(row, field, lead[field], linkType));

      instTableBody.append(row);
    });

    if (filtered.length > PAGE_SIZE) {
      instPageSummary.textContent = `Showing ${start + 1}–${start + pageLeads.length} of ${filtered.length} leads (page ${instCurrentPage} of ${totalPages})`;
      instPrevPageBtn.disabled = instCurrentPage <= 1;
      instNextPageBtn.disabled = instCurrentPage >= totalPages;
    }

    updateInstantlyControls(filtered, pageLeads);
  }

  function updateInstantlyControls(filtered, pageLeads) {
    const visibleSelected = pageLeads.filter(lead => instSelectedIds.has(lead.id)).length;
    instSelectAll.disabled = pageLeads.length === 0;
    instSelectAll.checked = pageLeads.length > 0 && visibleSelected === pageLeads.length;
    instSelectAll.indeterminate = visibleSelected > 0 && visibleSelected < pageLeads.length;
    instExportBtn.disabled = !instSearchId || instLeads.length === 0;
    instExportBtn.querySelector('span').textContent = instSelectedIds.size
      ? `Download Excel (${instSelectedIds.size})`
      : 'Download Excel';
    if (instLeads.length && !filtered.length) {
      instEmptyState.querySelector('strong').textContent = 'No leads match your result filters';
    } else if (!instLeads.length) {
      instEmptyState.querySelector('strong').textContent = 'No leads found';
    }
  }

  if (instForm) {
    instForm.addEventListener('submit', async event => {
      event.preventDefault();
      setError(instFormError, '');

      const criteria = {
        country: instCountryInput.value,
        industries: instIndustryInput.value ? [instIndustryInput.value] : [],
        employeeCounts: Array.from(document.querySelectorAll('input[name="instEmployeeCount"]:checked'), el => el.value),
        levels: Array.from(document.querySelectorAll('input[name="instLevel"]:checked'), el => el.value),
        departments: Array.from(document.querySelectorAll('input[name="instDepartment"]:checked'), el => el.value),
        jobTitles: splitCommaList(instJobTitlesInput.value),
        companyNames: splitCommaList(instCompanyNamesInput.value),
        domains: splitCommaList(instDomainsInput.value),
        oneLeadPerCompany: Boolean(instOnePerCompanyInput.checked),
      };

      if (!criteria.country && !criteria.industries.length && !criteria.employeeCounts.length
          && !criteria.levels.length && !criteria.departments.length && !criteria.jobTitles.length
          && !criteria.companyNames.length && !criteria.domains.length) {
        setError(instFormError, 'Add at least one search filter before finding leads.');
        return;
      }

      instLeads = [];
      instSearchId = '';
      instSelectedIds.clear();
      instCurrentPage = 1;
      instResultsError.hidden = true;
      instEmptyState.hidden = true;
      instTableWrap.hidden = true;
      instPagination.hidden = true;
      instExportBtn.disabled = true;
      instResultsSection.hidden = false;
      instLoadingState.hidden = false;
      instResultsSummary.textContent = 'Searching Instantly…';

      instSubmitBtn.disabled = true;
      instSubmitBtn.classList.add('is-loading');
      instSubmitBtn.querySelector('.lf-button-label').textContent = 'Searching…';

      try {
        const response = await fetch('/api/leads/instantly/search', {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify(criteria),
        });
        const data = await readJson(response);
        if (!response.ok) throw new Error(data.error || 'Instantly lead search failed.');

        instSearchId = data.searchId;
        instLeads = Array.isArray(data.leads) ? data.leads : [];
        instResultsSummary.textContent = `${data.total} ${data.total === 1 ? 'lead' : 'leads'} retrieved${data.totalAvailable > data.total ? ` (${data.totalAvailable.toLocaleString()} total matches in Instantly)` : ''}`;
        instLoadingState.hidden = true;
        renderInstantlyResults();
        showToast(instLeads.length ? `${instLeads.length} Instantly leads found.` : 'No leads matched those criteria.');
      } catch (error) {
        instLoadingState.hidden = true;
        setError(instResultsError, error.message || 'Instantly lead search failed.');
        instResultsSummary.textContent = 'Search could not be completed.';
        showToast(error.message || 'Instantly lead search failed.', 'error');
      } finally {
        instSubmitBtn.disabled = false;
        instSubmitBtn.classList.remove('is-loading');
        instSubmitBtn.querySelector('.lf-button-label').textContent = 'Find Leads';
      }
    });
  }

  if (instResultSearch) {
    instResultSearch.addEventListener('input', () => {
      instCurrentPage = 1;
      renderInstantlyResults();
    });
  }

  if (instPrevPageBtn) {
    instPrevPageBtn.addEventListener('click', () => {
      instCurrentPage = Math.max(1, instCurrentPage - 1);
      renderInstantlyResults();
    });
  }

  if (instNextPageBtn) {
    instNextPageBtn.addEventListener('click', () => {
      instCurrentPage += 1;
      renderInstantlyResults();
    });
  }

  if (instSelectAll) {
    instSelectAll.addEventListener('change', () => {
      const filtered = instFilteredLeads();
      const start = (instCurrentPage - 1) * PAGE_SIZE;
      filtered.slice(start, start + PAGE_SIZE).forEach(lead => {
        if (instSelectAll.checked) instSelectedIds.add(lead.id);
        else instSelectedIds.delete(lead.id);
      });
      renderInstantlyResults();
    });
  }

  if (instExportBtn) {
    instExportBtn.addEventListener('click', async () => {
      if (!instSearchId || !instLeads.length) return;
      const buttonLabel = instExportBtn.querySelector('span');
      const originalLabel = buttonLabel.textContent;
      instExportBtn.disabled = true;
      buttonLabel.textContent = 'Preparing Excel…';

      try {
        const response = await fetch(`/api/leads/instantly/search/${encodeURIComponent(instSearchId)}/export`, {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ selectedIds: Array.from(instSelectedIds) }),
        });
        if (!response.ok) {
          const data = await readJson(response);
          throw new Error(data.error || 'Excel export failed. Please try again.');
        }

        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/i)?.[1] || 'Instantly_Leads.xlsx';
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(objectUrl);
        showToast(`Excel file downloaded with ${instSelectedIds.size ? instSelectedIds.size : instLeads.length} leads.`);
      } catch (error) {
        showToast(error.message || 'Excel export failed. Please try again.', 'error');
      } finally {
        buttonLabel.textContent = originalLabel;
        renderInstantlyResults();
      }
    });
  }
});
