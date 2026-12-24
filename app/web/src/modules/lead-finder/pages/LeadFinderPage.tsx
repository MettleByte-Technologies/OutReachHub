import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  queueLinkedInLeads,
  searchLinkedInLeads,
  type LinkedInLeadSearchItem,
} from '@/modules/linkedin/linkedin.api';
import {
  exportClayLeads,
  exportInstantlyLeads,
  getClayIndustries,
  searchClayLeads,
  searchInstantlyLeads,
  type LeadFinderRow,
} from '../lead-finder.api';

type ActiveTab = 'tab-linkedin' | 'tab-clay' | 'tab-instantly';

const CLAY_COMPANY_TYPES = [
  'Privately held',
  'Public company',
  'Partnership',
  'Self-employed',
  'Nonprofit',
  'Educational',
  'Self-owned',
  'Government agency',
];

const JOB_TITLE_SUGGESTIONS = [
  'Founder',
  'Co-Founder',
  'CEO',
  'CTO',
  'Marketing Director',
  'Head of Marketing',
  'Ecommerce Manager',
  'Sales Manager',
];

const INSTANTLY_INDUSTRIES = [
  'Software & Internet',
  'Marketing & Advertising',
  'Financial Services',
  'Healthcare',
  'E-commerce & Retail',
  'Education',
  'Manufacturing',
  'Real Estate',
  'Consumer Services',
  'Telecommunications',
  'Energy & Utilities',
  'Government',
  'Non-Profit',
];

const INSTANTLY_EMPLOYEES = ['1 - 10', '11 - 50', '51 - 200', '201 - 500', '501 - 1000', '1000+'];
const INSTANTLY_LEVELS = ['C-Level', 'VP', 'Director', 'Manager', 'Partner', 'Staff', 'Entry'];
const INSTANTLY_DEPTS = ['Sales', 'Marketing', 'Engineering', 'Operations', 'Finance', 'Support'];

function parseTabParam(raw: string | null): ActiveTab {
  if (!raw) return 'tab-linkedin';
  const v = raw.toLowerCase();
  if (v === 'clay' || v === 'tab-clay') return 'tab-clay';
  if (v === 'instantly' || v === 'tab-instantly') return 'tab-instantly';
  return 'tab-linkedin';
}

export function LeadFinderPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    parseTabParam(searchParams.get('tab'))
  );

  // Toast
  const [toast, setToast] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  // ── Tab 1: LinkedIn ──
  const [liUrl, setLiUrl] = useState('');
  const [liCategory, setLiCategory] = useState('people');
  const [liMax, setLiMax] = useState(25);
  const [liLoading, setLiLoading] = useState(false);
  const [liError, setLiError] = useState<string | null>(null);
  const [liLeads, setLiLeads] = useState<LinkedInLeadSearchItem[]>([]);
  const [liCursor, setLiCursor] = useState<string | null>(null);
  const [liSelected, setLiSelected] = useState<number[]>([]);
  const [liQueuing, setLiQueuing] = useState(false);

  // ── Tab 2: Clay ──
  const [clayIndustryList, setClayIndustryList] = useState<string[]>([]);
  const [clayCountry, setClayCountry] = useState('');
  const [clayIndustries, setClayIndustries] = useState<string[]>([]);
  const [clayIndustryInput, setClayIndustryInput] = useState('');
  const [clayCompanyTypes, setClayCompanyTypes] = useState<string[]>([]);
  const [clayJobTitles, setClayJobTitles] = useState<string[]>([]);
  const [clayJobInput, setClayJobInput] = useState('');
  const [clayMinEmp, setClayMinEmp] = useState('');
  const [clayMaxEmp, setClayMaxEmp] = useState('');
  const [clayLimit, setClayLimit] = useState(25);
  const [clayLoading, setClayLoading] = useState(false);
  const [clayError, setClayError] = useState<string | null>(null);
  const [claySearchId, setClaySearchId] = useState<string | null>(null);
  const [clayResults, setClayResults] = useState<LeadFinderRow[]>([]);
  const [claySelectedIds, setClaySelectedIds] = useState<string[]>([]);
  const [clayResSearch, setClayResSearch] = useState('');
  const [clayResIndustry, setClayResIndustry] = useState('all');
  const [clayResCountry, setClayResCountry] = useState('all');
  const [clayPage, setClayPage] = useState(1);

  // ── Tab 3: Instantly ──
  const [instCountry, setInstCountry] = useState('');
  const [instIndustries, setInstIndustries] = useState<string[]>([]);
  const [instEmployees, setInstEmployees] = useState<string[]>([]);
  const [instLevels, setInstLevels] = useState<string[]>([]);
  const [instDepts, setInstDepts] = useState<string[]>([]);
  const [instJobTitles, setInstJobTitles] = useState('');
  const [instCompanyNames, setInstCompanyNames] = useState('');
  const [instDomains, setInstDomains] = useState('');
  const [instOnePerCo, setInstOnePerCo] = useState(false);
  const [instLoading, setInstLoading] = useState(false);
  const [instError, setInstError] = useState<string | null>(null);
  const [instSearchId, setInstSearchId] = useState<string | null>(null);
  const [instResults, setInstResults] = useState<LeadFinderRow[]>([]);
  const [instSelectedIds, setInstSelectedIds] = useState<string[]>([]);
  const [instResSearch, setInstResSearch] = useState('');
  const [instPage, setInstPage] = useState(1);

  useEffect(() => {
    getClayIndustries()
      .then((res) => setClayIndustryList(res.industries || []))
      .catch(() => {});
  }, []);

  const switchTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    });
  };

  // ── LinkedIn Handlers ──
  const handleLiSearch = async (e?: FormEvent, cursor?: string | null) => {
    if (e) e.preventDefault();
    if (!liUrl.trim()) return;
    setLiLoading(true);
    setLiError(null);
    try {
      const res = await searchLinkedInLeads({
        url: liUrl.trim(),
        category: liCategory,
        maxResults: liMax,
        cursor: cursor || undefined,
      });
      if (cursor) {
        setLiLeads((prev) => [...prev, ...(res.leads || [])]);
      } else {
        setLiLeads(res.leads || []);
        setLiSelected([]);
      }
      setLiCursor(res.hasMore ? res.cursor || null : null);
    } catch (err) {
      setLiError(err instanceof Error ? err.message : 'LinkedIn search failed.');
    } finally {
      setLiLoading(false);
    }
  };

  const selectableLiIndices = useMemo(
    () =>
      liLeads
        .map((l, i) => (!l.alreadySent && !l.alreadyQueued ? i : -1))
        .filter((i) => i >= 0),
    [liLeads]
  );

  const allNewLiSelected =
    selectableLiIndices.length > 0 &&
    selectableLiIndices.every((i) => liSelected.includes(i));

  const toggleAllNewLi = () => {
    if (allNewLiSelected) {
      setLiSelected([]);
    } else {
      setLiSelected(selectableLiIndices);
    }
  };

  const handleExportLiCsv = () => {
    const header = ['Type', 'Name', 'Headline', 'Location', 'Profile URL', 'Status'];
    const rows = liLeads.map((l) => [
      l.type || 'personal',
      l.name || '',
      l.headline || '',
      l.location || '',
      l.profileUrl || '',
      l.alreadySent ? 'Already sent' : l.alreadyQueued ? 'In queue' : 'New',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'linkedin-leads.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddSelectedToQueue = async () => {
    if (liSelected.length === 0) return;
    setLiQueuing(true);
    try {
      const chosen = liSelected.map((i) => liLeads[i]).filter(Boolean);
      const res = await queueLinkedInLeads(chosen);
      showToast(res.message || `Added ${res.addedCount} leads to queue.`);
      setLiLeads((prev) =>
        prev.map((l, i) => (liSelected.includes(i) ? { ...l, alreadyQueued: true } : l))
      );
      setLiSelected([]);
    } catch (err) {
      setLiError(err instanceof Error ? err.message : 'Failed to add to queue.');
    } finally {
      setLiQueuing(false);
    }
  };

  // ── Clay Handlers ──
  const addClayIndustry = () => {
    const val = clayIndustryInput.trim();
    if (!val || clayIndustries.length >= 10 || clayIndustries.includes(val)) return;
    setClayIndustries((prev) => [...prev, val]);
    setClayIndustryInput('');
  };

  const addClayJobTitle = () => {
    const val = clayJobInput.trim();
    if (!val || clayJobTitles.includes(val)) return;
    setClayJobTitles((prev) => [...prev, val]);
    setClayJobInput('');
  };

  const handleClaySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setClayLoading(true);
    setClayError(null);
    try {
      const res = await searchClayLeads({
        country: clayCountry.trim() || undefined,
        industries: clayIndustries.length ? clayIndustries : undefined,
        companyTypes: clayCompanyTypes.length ? clayCompanyTypes : undefined,
        jobTitles: clayJobTitles.length ? clayJobTitles : undefined,
        minEmployees: clayMinEmp ? Number(clayMinEmp) : null,
        maxEmployees: clayMaxEmp ? Number(clayMaxEmp) : null,
        limit: clayLimit,
      });
      setClaySearchId(res.searchId);
      setClayResults(res.leads || []);
      setClaySelectedIds([]);
      setClayPage(1);
      setClayResSearch('');
      setClayResIndustry('all');
      setClayResCountry('all');
    } catch (err) {
      setClayError(err instanceof Error ? err.message : 'Clay search failed.');
    } finally {
      setClayLoading(false);
    }
  };

  const clayResIndustries = useMemo(
    () => Array.from(new Set(clayResults.map((r) => r.industry).filter(Boolean) as string[])),
    [clayResults]
  );
  const clayResCountries = useMemo(
    () => Array.from(new Set(clayResults.map((r) => r.country).filter(Boolean) as string[])),
    [clayResults]
  );

  const filteredClayResults = useMemo(() => {
    const q = clayResSearch.trim().toLowerCase();
    return clayResults.filter((r) => {
      if (clayResIndustry !== 'all' && r.industry !== clayResIndustry) return false;
      if (clayResCountry !== 'all' && r.country !== clayResCountry) return false;
      if (q) {
        const hay = `${r.companyName || ''} ${r.contactName || ''} ${r.jobTitle || ''} ${r.businessEmail || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [clayResults, clayResSearch, clayResIndustry, clayResCountry]);

  const clayTotalPages = Math.max(1, Math.ceil(filteredClayResults.length / 10));
  const clayPaged = filteredClayResults.slice((clayPage - 1) * 10, clayPage * 10);

  const clayHasCol = (key: keyof LeadFinderRow) =>
    filteredClayResults.some((r) => Boolean(r[key]));

  // ── Instantly Handlers ──
  const toggleMulti = (arr: string[], setArr: (v: string[]) => void, val: string) => {
    setArr(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
  };

  const handleInstSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setInstLoading(true);
    setInstError(null);
    try {
      const res = await searchInstantlyLeads({
        country: instCountry.trim() || undefined,
        industries: instIndustries.length ? instIndustries : undefined,
        employeeCounts: instEmployees.length ? instEmployees : undefined,
        levels: instLevels.length ? instLevels : undefined,
        departments: instDepts.length ? instDepts : undefined,
        jobTitles: instJobTitles
          ? instJobTitles.split(',').map((s) => s.trim()).filter(Boolean)
          : undefined,
        companyNames: instCompanyNames
          ? instCompanyNames.split(',').map((s) => s.trim()).filter(Boolean)
          : undefined,
        domains: instDomains
          ? instDomains.split(',').map((s) => s.trim()).filter(Boolean)
          : undefined,
        oneLeadPerCompany: instOnePerCo,
      });
      setInstSearchId(res.searchId);
      setInstResults(res.leads || []);
      setInstSelectedIds([]);
      setInstPage(1);
      setInstResSearch('');
    } catch (err) {
      setInstError(err instanceof Error ? err.message : 'Instantly search failed.');
    } finally {
      setInstLoading(false);
    }
  };

  const filteredInstResults = useMemo(() => {
    const q = instResSearch.trim().toLowerCase();
    if (!q) return instResults;
    return instResults.filter((r) =>
      `${r.companyName || ''} ${r.contactName || ''} ${r.jobTitle || ''} ${r.location || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [instResults, instResSearch]);

  const instTotalPages = Math.max(1, Math.ceil(filteredInstResults.length / 10));
  const instPaged = filteredInstResults.slice((instPage - 1) * 10, instPage * 10);

  return (
    <>
      <div className="hub-page-header">
        <h1 className="hub-page-title">Lead Finder</h1>
        <p className="hub-page-subtitle">
          Discover B2B contacts and LinkedIn profiles to fuel your outreach queues.
        </p>
      </div>

      {/* Subtabs */}
      <div className="hub-tabs">
        <button
          type="button"
          className={`hub-tab-btn tab-find ${activeTab === 'tab-linkedin' ? 'active' : ''}`}
          onClick={() => switchTab('tab-linkedin')}
        >
          Get lead from LinkedIn
        </button>
        <button
          type="button"
          className={`hub-tab-btn tab-find ${activeTab === 'tab-clay' ? 'active' : ''}`}
          onClick={() => switchTab('tab-clay')}
        >
          Clay Lead Finder
        </button>
        <button
          type="button"
          className={`hub-tab-btn tab-find ${activeTab === 'tab-instantly' ? 'active' : ''}`}
          onClick={() => switchTab('tab-instantly')}
        >
          Instantly Lead Finder
        </button>
      </div>

      {/* TAB 1: LINKEDIN LEAD FINDER */}
      {activeTab === 'tab-linkedin' && (
        <div id="tab-linkedin">
          <section className="hub-card">
            <div className="hub-card-header">
              <h2 className="hub-card-title">Search LinkedIn URL</h2>
              <p className="hub-card-subtitle">
                Paste a LinkedIn search URL (People, Companies, Posts, or Jobs) to extract profiles.
              </p>
            </div>

            {liError && (
              <div className="alert-error" style={{ marginBottom: '14px' }}>
                {liError}
              </div>
            )}

            <form onSubmit={(e) => void handleLiSearch(e, null)}>
              <div className="hub-form-group">
                <label className="hub-label">LinkedIn search URL</label>
                <input
                  type="url"
                  className="hub-input"
                  placeholder="https://www.linkedin.com/search/results/people/?keywords=..."
                  value={liUrl}
                  onChange={(e) => setLiUrl(e.target.value)}
                  required
                />
              </div>

              <div className="hub-form-grid-2">
                <div className="hub-form-group">
                  <label className="hub-label">Search type</label>
                  <select
                    className="hub-select"
                    value={liCategory}
                    onChange={(e) => setLiCategory(e.target.value)}
                  >
                    <option value="people">People</option>
                    <option value="companies">Companies</option>
                    <option value="posts">Posts</option>
                    <option value="jobs">Jobs</option>
                  </select>
                </div>
                <div className="hub-form-group">
                  <label className="hub-label">Max leads</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    className="hub-input"
                    value={liMax}
                    onChange={(e) => setLiMax(Number(e.target.value) || 25)}
                  />
                </div>
              </div>

              <button type="submit" className="btn-primary btn-linkedin" disabled={liLoading}>
                {liLoading ? 'Searching…' : 'Find leads'}
              </button>
            </form>
          </section>

          {liLeads.length > 0 && (
            <section className="hub-card">
              <div
                id="lead-results-actions"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '12px',
                  marginBottom: '14px',
                }}
              >
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={allNewLiSelected}
                    onChange={toggleAllNewLi}
                  />
                  <span>Select all new ({liSelected.length} selected)</span>
                </label>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="button" className="btn-secondary" onClick={handleExportLiCsv}>
                    📥 Export CSV
                  </button>
                  {liCursor && (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={liLoading}
                      onClick={() => void handleLiSearch(undefined, liCursor)}
                    >
                      {liLoading ? 'Loading…' : 'Load more'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-primary btn-linkedin"
                    disabled={liSelected.length === 0 || liQueuing}
                    onClick={() => void handleAddSelectedToQueue()}
                  >
                    {liQueuing ? 'Adding…' : 'Add selected to queue'}
                  </button>
                </div>
              </div>

              <div className="hub-table-wrap">
                <table className="hub-table">
                  <thead>
                    <tr>
                      <th style={{ width: '36px' }} />
                      <th>Type</th>
                      <th>Lead details</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {liLeads.map((lead, idx) => {
                      const disabled = Boolean(lead.alreadySent || lead.alreadyQueued);
                      const isCompany = (lead.type || '').toLowerCase() === 'company';
                      const statusLabel = lead.alreadySent
                        ? 'Already sent'
                        : lead.alreadyQueued
                          ? 'In queue'
                          : 'New';
                      const statusCls = lead.alreadySent
                        ? 'status-accepted'
                        : lead.alreadyQueued
                          ? 'status-sent'
                          : 'status-pending';

                      return (
                        <tr key={`${lead.publicIdentifier || lead.profileUrl}-${idx}`}>
                          <td>
                            <input
                              type="checkbox"
                              disabled={disabled}
                              checked={liSelected.includes(idx)}
                              onChange={() =>
                                setLiSelected((prev) =>
                                  prev.includes(idx)
                                    ? prev.filter((x) => x !== idx)
                                    : [...prev, idx]
                                )
                              }
                            />
                          </td>
                          <td>
                            <span className={`type-badge ${isCompany ? 'type-company' : 'type-personal'}`}>
                              {isCompany ? 'Company' : 'Personal'}
                            </span>
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--ink)' }}>
                              {lead.name || lead.publicIdentifier || 'LinkedIn User'}
                            </div>
                            {(lead.headline || lead.location) && (
                              <div style={{ fontSize: '12.5px', color: 'var(--mute)' }}>
                                {[lead.headline, lead.location].filter(Boolean).join(' · ')}
                              </div>
                            )}
                            {lead.profileUrl && (
                              <a
                                href={lead.profileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="profile-link"
                              >
                                {lead.profileUrl}
                              </a>
                            )}
                          </td>
                          <td>
                            <span className={`status ${statusCls}`}>{statusLabel}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 2: CLAY LEAD FINDER */}
      {activeTab === 'tab-clay' && (
        <div id="tab-clay">
          <div className="lf-card">
            <div className="lf-card-heading">
              <div className="lf-card-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.35-4.35" />
                </svg>
              </div>
              <div>
                <h2>Search criteria</h2>
                <p>Choose your ideal companies and decision-makers.</p>
              </div>
            </div>

            {clayError && (
              <div className="alert-error" style={{ marginBottom: '14px' }}>
                {clayError}
              </div>
            )}

            <form onSubmit={handleClaySubmit}>
              <div className="lf-form-grid">
                <div className="hub-form-group">
                  <label className="hub-label">Country</label>
                  <input
                    type="text"
                    className="hub-input"
                    placeholder="e.g., United States, United Kingdom"
                    value={clayCountry}
                    onChange={(e) => setClayCountry(e.target.value)}
                  />
                </div>

                <div className="hub-form-group">
                  <label className="hub-label">Number of leads</label>
                  <select
                    className="hub-select"
                    value={clayLimit}
                    onChange={(e) => setClayLimit(Number(e.target.value))}
                  >
                    <option value={10}>10 leads</option>
                    <option value={25}>25 leads</option>
                    <option value={50}>50 leads</option>
                  </select>
                </div>

                <div className="hub-form-group">
                  <label className="hub-label">Industry (up to 10)</label>
                  <div className="lf-tag-editor">
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        type="text"
                        list="clay-industries-datalist"
                        className="hub-input"
                        placeholder="Type or pick an industry"
                        value={clayIndustryInput}
                        onChange={(e) => setClayIndustryInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addClayIndustry();
                          }
                        }}
                      />
                      <button type="button" className="btn-secondary" onClick={addClayIndustry}>
                        Add
                      </button>
                    </div>
                    <datalist id="clay-industries-datalist">
                      {clayIndustryList.map((ind) => (
                        <option key={ind} value={ind} />
                      ))}
                    </datalist>
                    {clayIndustries.length > 0 && (
                      <div className="lf-tags-list">
                        {clayIndustries.map((ind) => (
                          <span key={ind} className="lf-tag">
                            {ind}
                            <button
                              type="button"
                              onClick={() =>
                                setClayIndustries((prev) => prev.filter((x) => x !== ind))
                              }
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="hub-form-group">
                  <label className="hub-label">Job titles</label>
                  <div className="lf-tag-editor">
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        type="text"
                        list="clay-titles-datalist"
                        className="hub-input"
                        placeholder="e.g., Founder, CEO"
                        value={clayJobInput}
                        onChange={(e) => setClayJobInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addClayJobTitle();
                          }
                        }}
                      />
                      <button type="button" className="btn-secondary" onClick={addClayJobTitle}>
                        Add
                      </button>
                    </div>
                    <datalist id="clay-titles-datalist">
                      {JOB_TITLE_SUGGESTIONS.map((t) => (
                        <option key={t} value={t} />
                      ))}
                    </datalist>
                    {clayJobTitles.length > 0 && (
                      <div className="lf-tags-list">
                        {clayJobTitles.map((t) => (
                          <span key={t} className="lf-tag">
                            {t}
                            <button
                              type="button"
                              onClick={() =>
                                setClayJobTitles((prev) => prev.filter((x) => x !== t))
                              }
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="hub-form-group">
                  <label className="hub-label">Min employees</label>
                  <input
                    type="number"
                    className="hub-input"
                    placeholder="e.g., 10"
                    value={clayMinEmp}
                    onChange={(e) => setClayMinEmp(e.target.value)}
                  />
                </div>

                <div className="hub-form-group">
                  <label className="hub-label">Max employees</label>
                  <input
                    type="number"
                    className="hub-input"
                    placeholder="e.g., 500"
                    value={clayMaxEmp}
                    onChange={(e) => setClayMaxEmp(e.target.value)}
                  />
                </div>
              </div>

              <div className="hub-form-group" style={{ marginTop: '8px' }}>
                <label className="hub-label">Company type</label>
                <div className="lf-checkbox-grid">
                  {CLAY_COMPANY_TYPES.map((ct) => (
                    <label key={ct} className="lf-checkbox-item">
                      <input
                        type="checkbox"
                        checked={clayCompanyTypes.includes(ct)}
                        onChange={() => toggleMulti(clayCompanyTypes, setClayCompanyTypes, ct)}
                      />
                      <span>{ct}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="lf-form-footer">
                <span className="hub-hint" style={{ margin: 0 }}>
                  Uses your Clay workspace credits per search.
                </span>
                <button type="submit" className="lf-primary-button" disabled={clayLoading}>
                  {clayLoading ? 'Finding Leads…' : 'Find Leads'}
                </button>
              </div>
            </form>
          </div>

          {claySearchId && (
            <div id="lf-results" className="lf-card lf-results">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                    Found {clayResults.length} leads
                  </h3>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    const { blob, filename } = await exportClayLeads(
                      claySearchId,
                      claySelectedIds.length ? claySelectedIds : undefined
                    );
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = filename || 'clay-leads.xlsx';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Download Excel
                </button>
              </div>

              <div className="lf-results-controls">
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={
                      clayPaged.length > 0 &&
                      clayPaged.every((r) => claySelectedIds.includes(r.id))
                    }
                    onChange={(e) => {
                      if (e.target.checked) {
                        setClaySelectedIds(
                          Array.from(new Set([...claySelectedIds, ...clayPaged.map((r) => r.id)]))
                        );
                      } else {
                        const pageIds = new Set(clayPaged.map((r) => r.id));
                        setClaySelectedIds((prev) => prev.filter((id) => !pageIds.has(id)));
                      }
                    }}
                  />
                  Select all visible
                </label>
                <input
                  type="text"
                  className="hub-input"
                  style={{ flex: '1 1 200px' }}
                  placeholder="Search these results"
                  value={clayResSearch}
                  onChange={(e) => {
                    setClayResSearch(e.target.value);
                    setClayPage(1);
                  }}
                />
                <select
                  className="hub-select"
                  style={{ width: 'auto', minWidth: '150px' }}
                  value={clayResIndustry}
                  onChange={(e) => {
                    setClayResIndustry(e.target.value);
                    setClayPage(1);
                  }}
                >
                  <option value="all">All industries</option>
                  {clayResIndustries.map((i) => (
                    <option key={i} value={i}>
                      {i}
                    </option>
                  ))}
                </select>
                <select
                  className="hub-select"
                  style={{ width: 'auto', minWidth: '150px' }}
                  value={clayResCountry}
                  onChange={(e) => {
                    setClayResCountry(e.target.value);
                    setClayPage(1);
                  }}
                >
                  <option value="all">All countries</option>
                  {clayResCountries.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {clayPaged.length > 0 ? (
                <>
                  <div className="hub-table-wrap">
                    <table className="lf-table">
                      <thead>
                        <tr>
                          <th style={{ width: '36px' }} />
                          {clayHasCol('companyName') && <th>Company name</th>}
                          {clayHasCol('website') && <th>Website</th>}
                          {clayHasCol('industry') && <th>Industry</th>}
                          {clayHasCol('companyType') && <th>Company type</th>}
                          {clayHasCol('employeeCount') && <th>Employee count / size</th>}
                          {clayHasCol('country') && <th>Country</th>}
                          {clayHasCol('contactName') && <th>Contact name</th>}
                          {clayHasCol('jobTitle') && <th>Job title</th>}
                          {clayHasCol('businessEmail') && <th>Business email</th>}
                          {clayHasCol('linkedinUrl') && <th>LinkedIn URL</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {clayPaged.map((r) => (
                          <tr key={r.id}>
                            <td>
                              <input
                                type="checkbox"
                                checked={claySelectedIds.includes(r.id)}
                                onChange={() =>
                                  toggleMulti(claySelectedIds, setClaySelectedIds, r.id)
                                }
                              />
                            </td>
                            {clayHasCol('companyName') && <td>{r.companyName || '—'}</td>}
                            {clayHasCol('website') && (
                              <td>
                                {r.website ? (
                                  <a href={r.website} target="_blank" rel="noopener noreferrer" className="profile-link">
                                    {r.website}
                                  </a>
                                ) : (
                                  '—'
                                )}
                              </td>
                            )}
                            {clayHasCol('industry') && <td>{r.industry || '—'}</td>}
                            {clayHasCol('companyType') && <td>{r.companyType || '—'}</td>}
                            {clayHasCol('employeeCount') && <td>{r.employeeCount || '—'}</td>}
                            {clayHasCol('country') && <td>{r.country || '—'}</td>}
                            {clayHasCol('contactName') && <td>{r.contactName || '—'}</td>}
                            {clayHasCol('jobTitle') && <td>{r.jobTitle || '—'}</td>}
                            {clayHasCol('businessEmail') && (
                              <td>
                                {r.businessEmail ? (
                                  <a href={`mailto:${r.businessEmail}`} className="profile-link">
                                    {r.businessEmail}
                                  </a>
                                ) : (
                                  '—'
                                )}
                              </td>
                            )}
                            {clayHasCol('linkedinUrl') && (
                              <td>
                                {r.linkedinUrl ? (
                                  <a href={r.linkedinUrl} target="_blank" rel="noopener noreferrer" className="profile-link">
                                    Open profile
                                  </a>
                                ) : (
                                  '—'
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '14px', fontSize: '13px' }}>
                    <span>
                      Page {clayPage} of {clayTotalPages}
                    </span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={clayPage <= 1}
                        onClick={() => setClayPage((p) => p - 1)}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={clayPage >= clayTotalPages}
                        onClick={() => setClayPage((p) => p + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="empty-state">No leads matched your filters.</div>
              )}

              <p className="lf-data-note">
                Results are enriched via Clay. Export to Excel to keep a permanent copy.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: INSTANTLY LEAD FINDER */}
      {activeTab === 'tab-instantly' && (
        <div id="tab-instantly">
          <div className="lf-card">
            <div className="lf-card-heading">
              <div className="lf-card-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
              </div>
              <div>
                <h2>Instantly SuperSearch</h2>
                <p>Filter B2B decision-makers by seniority, department, and company size.</p>
              </div>
            </div>

            {instError && (
              <div className="alert-error" style={{ marginBottom: '14px' }}>
                {instError}
              </div>
            )}

            <form onSubmit={handleInstSubmit}>
              <div className="lf-form-grid">
                <div className="hub-form-group">
                  <label className="hub-label">Country</label>
                  <input
                    type="text"
                    className="hub-input"
                    placeholder="e.g., United States"
                    value={instCountry}
                    onChange={(e) => setInstCountry(e.target.value)}
                  />
                </div>
                <div className="hub-form-group">
                  <label className="hub-label">Job titles (comma-separated)</label>
                  <input
                    type="text"
                    className="hub-input"
                    placeholder="Founder, CEO, Head of Growth"
                    value={instJobTitles}
                    onChange={(e) => setInstJobTitles(e.target.value)}
                  />
                </div>
                <div className="hub-form-group">
                  <label className="hub-label">Company names (comma-separated)</label>
                  <input
                    type="text"
                    className="hub-input"
                    placeholder="Acme Inc, Globex"
                    value={instCompanyNames}
                    onChange={(e) => setInstCompanyNames(e.target.value)}
                  />
                </div>
                <div className="hub-form-group">
                  <label className="hub-label">Domains (comma-separated)</label>
                  <input
                    type="text"
                    className="hub-input"
                    placeholder="acme.com, globex.io"
                    value={instDomains}
                    onChange={(e) => setInstDomains(e.target.value)}
                  />
                </div>
              </div>

              <div className="hub-form-group">
                <label className="hub-label">Industries</label>
                <div className="lf-checkbox-grid">
                  {INSTANTLY_INDUSTRIES.map((ind) => (
                    <label key={ind} className="lf-checkbox-item">
                      <input
                        type="checkbox"
                        checked={instIndustries.includes(ind)}
                        onChange={() => toggleMulti(instIndustries, setInstIndustries, ind)}
                      />
                      <span>{ind}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="hub-form-group">
                <label className="hub-label">Employee count</label>
                <div className="lf-checkbox-grid">
                  {INSTANTLY_EMPLOYEES.map((emp) => (
                    <label key={emp} className="lf-checkbox-item">
                      <input
                        type="checkbox"
                        checked={instEmployees.includes(emp)}
                        onChange={() => toggleMulti(instEmployees, setInstEmployees, emp)}
                      />
                      <span>{emp}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="hub-form-group">
                <label className="hub-label">Seniority level</label>
                <div className="lf-checkbox-grid">
                  {INSTANTLY_LEVELS.map((lvl) => (
                    <label key={lvl} className="lf-checkbox-item">
                      <input
                        type="checkbox"
                        checked={instLevels.includes(lvl)}
                        onChange={() => toggleMulti(instLevels, setInstLevels, lvl)}
                      />
                      <span>{lvl}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="hub-form-group">
                <label className="hub-label">Department</label>
                <div className="lf-checkbox-grid">
                  {INSTANTLY_DEPTS.map((d) => (
                    <label key={d} className="lf-checkbox-item">
                      <input
                        type="checkbox"
                        checked={instDepts.includes(d)}
                        onChange={() => toggleMulti(instDepts, setInstDepts, d)}
                      />
                      <span>{d}</span>
                    </label>
                  ))}
                </div>
              </div>

              <label className="lf-checkbox-item" style={{ marginBottom: '12px' }}>
                <input
                  type="checkbox"
                  checked={instOnePerCo}
                  onChange={(e) => setInstOnePerCo(e.target.checked)}
                />
                <span>One lead per company</span>
              </label>

              <div className="lf-form-footer">
                <span className="hub-hint" style={{ margin: 0 }}>
                  Instantly SuperSearch preview returns up to 50 matching leads.
                </span>
                <button type="submit" className="lf-primary-button" disabled={instLoading}>
                  {instLoading ? 'Searching…' : 'Search Instantly'}
                </button>
              </div>
            </form>
          </div>

          {instSearchId && (
            <div id="inst-results" className="lf-card lf-results">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                  Found {instResults.length} leads
                </h3>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={async () => {
                    const { blob, filename } = await exportInstantlyLeads(
                      instSearchId,
                      instSelectedIds.length ? instSelectedIds : undefined
                    );
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = filename || 'instantly-leads.xlsx';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Download Excel
                </button>
              </div>

              <div className="lf-results-controls">
                <input
                  type="text"
                  className="hub-input"
                  style={{ flex: '1 1 220px' }}
                  placeholder="Search these results"
                  value={instResSearch}
                  onChange={(e) => {
                    setInstResSearch(e.target.value);
                    setInstPage(1);
                  }}
                />
              </div>

              {instPaged.length > 0 ? (
                <>
                  <div className="hub-table-wrap">
                    <table className="lf-table">
                      <thead>
                        <tr>
                          <th style={{ width: '36px' }} />
                          <th>Company name</th>
                          <th>Website</th>
                          <th>Contact name</th>
                          <th>Job title</th>
                          <th>Location</th>
                          <th>LinkedIn URL</th>
                        </tr>
                      </thead>
                      <tbody>
                        {instPaged.map((r) => (
                          <tr key={r.id}>
                            <td>
                              <input
                                type="checkbox"
                                checked={instSelectedIds.includes(r.id)}
                                onChange={() =>
                                  toggleMulti(instSelectedIds, setInstSelectedIds, r.id)
                                }
                              />
                            </td>
                            <td>{r.companyName || '—'}</td>
                            <td>
                              {r.website ? (
                                <a href={r.website} target="_blank" rel="noopener noreferrer" className="profile-link">
                                  {r.website}
                                </a>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td>{r.contactName || '—'}</td>
                            <td>{r.jobTitle || '—'}</td>
                            <td>{r.location || '—'}</td>
                            <td>
                              {r.linkedinUrl ? (
                                <a href={r.linkedinUrl} target="_blank" rel="noopener noreferrer" className="profile-link">
                                  Open profile
                                </a>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '14px', fontSize: '13px' }}>
                    <span>
                      Page {instPage} of {instTotalPages}
                    </span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={instPage <= 1}
                        onClick={() => setInstPage((p) => p - 1)}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={instPage >= instTotalPages}
                        onClick={() => setInstPage((p) => p + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="empty-state">No leads matched your search.</div>
              )}

              <p className="lf-data-note">
                Instantly SuperSearch preview does not return email addresses.
              </p>
            </div>
          )}
        </div>
      )}

      {toast && (
        <div id="lf-toast" className="lf-toast show">
          {toast}
        </div>
      )}
    </>
  );
}
