import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { createCampaign, listCampaigns, type CampaignRecord } from '@/modules/campaigns/campaigns.api';
import { HubModal } from '@/shared/components/HubModal';
import { getTrackerLeads, linkLead, suppressLead, type UnifiedLeadRecord } from '../leads.api';

interface SequenceStepDraft {
  subject: string;
  body: string;
  delayDays: number;
  delayHours: number;
  delayMinutes: number;
}

function statusBadgeTone(status: string): string {
  const s = (status || '').toLowerCase();
  if (s === 'opened' || s === 'accepted' || s === 'replied') return 'opened';
  if (s === 'delivered' || s === 'clicked' || s === 'sent' || s === 'request sent' || s === 'message sent') {
    return 'delivered';
  }
  if (s === 'complained' || s === 'unsubscribed' || s === 'bounced' || s === 'failed') {
    return 'complained';
  }
  return 'pending';
}

export function LeadsPage() {
  const [leads, setLeads] = useState<UnifiedLeadRecord[]>([]);
  const [campaignsList, setCampaignsList] = useState<CampaignRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // 5 filters
  const [search, setSearch] = useState('');
  const [emailStatusFilter, setEmailStatusFilter] = useState('all');
  const [linkedinStatusFilter, setLinkedinStatusFilter] = useState('all');
  const [campaignFilter, setCampaignFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');

  // Select-to-Create-Campaign mode
  const [selectMode, setSelectMode] = useState(false);
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);

  // Create Campaign modal
  const [campModalOpen, setCampModalOpen] = useState(false);
  const [copyFromId, setCopyFromId] = useState('');
  const [campName, setCampName] = useState('');
  const [campApiKey, setCampApiKey] = useState('');
  const [campFromEmail, setCampFromEmail] = useState('');
  const [campSteps, setCampSteps] = useState<SequenceStepDraft[]>([
    { subject: '', body: '', delayDays: 0, delayHours: 0, delayMinutes: 0 },
  ]);
  const [launchingCamp, setLaunchingCamp] = useState(false);

  // View mail modal
  const [viewMailLead, setViewMailLead] = useState<UnifiedLeadRecord | null>(null);

  // Link modal
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkEmail, setLinkEmail] = useState('');
  const [linkSlug, setLinkSlug] = useState('');
  const [linking, setLinking] = useState(false);

  const [alertModal, setAlertModal] = useState<{ title: string; message: string } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [leadsRes, campsRes] = await Promise.allSettled([
        getTrackerLeads({
          search: search.trim() || undefined,
          emailStatus: emailStatusFilter,
          linkedinStatus: linkedinStatusFilter,
        }),
        listCampaigns(),
      ]);
      if (leadsRes.status === 'fulfilled') setLeads(leadsRes.value.leads || []);
      if (campsRes.status === 'fulfilled') setCampaignsList(campsRes.value.campaigns || []);
    } finally {
      setLoading(false);
    }
  }, [search, emailStatusFilter, linkedinStatusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const campaignOptions = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => {
      if (l.campaignName) set.add(l.campaignName);
    });
    return Array.from(set);
  }, [leads]);

  const sourceOptions = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => {
      if (l.sourceName) set.add(l.sourceName);
    });
    return Array.from(set);
  }, [leads]);

  const filteredLeads = useMemo(() => {
    return leads.filter((l) => {
      if (campaignFilter !== 'all' && l.campaignName !== campaignFilter) return false;
      if (sourceFilter !== 'all' && l.sourceName !== sourceFilter) return false;
      return true;
    });
  }, [leads, campaignFilter, sourceFilter]);

  const unlinkedEmails = useMemo(
    () => leads.filter((l) => l.email && !l.linkedin),
    [leads]
  );
  const unlinkedLinkedIns = useMemo(
    () => leads.filter((l) => l.linkedin && !l.email),
    [leads]
  );

  const toggleSelectEmail = (email: string) => {
    setSelectedEmails((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email]
    );
  };

  const handleMarkStatus = async (lead: UnifiedLeadRecord, reason: string) => {
    if (!reason) return;
    try {
      await suppressLead({
        email: lead.email || undefined,
        linkedinSlug: lead.linkedin || undefined,
        reason,
      });
      await loadAll();
    } catch (err) {
      setAlertModal({
        title: 'Status update failed',
        message: err instanceof Error ? err.message : 'Failed to update lead status.',
      });
    }
  };

  const handleLinkSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!linkEmail || !linkSlug) return;
    setLinking(true);
    try {
      await linkLead({ email: linkEmail, linkedinSlug: linkSlug });
      setLinkOpen(false);
      await loadAll();
    } catch (err) {
      setAlertModal({
        title: 'Link failed',
        message: err instanceof Error ? err.message : 'Failed to link records.',
      });
    } finally {
      setLinking(false);
    }
  };

  const handleLaunchCampaign = async (e: FormEvent) => {
    e.preventDefault();
    if (!campName.trim() || !campFromEmail.trim()) return;
    setLaunchingCamp(true);
    try {
      await createCampaign({
        name: campName.trim(),
        type: 'sequence',
        apiKey: campApiKey.trim() || undefined,
        fromEmail: campFromEmail.trim(),
        steps: campSteps,
        contacts: selectedEmails.map((email) => ({ email })),
      });
      setCampModalOpen(false);
      setSelectMode(false);
      setSelectedEmails([]);
      await loadAll();
    } catch (err) {
      setAlertModal({
        title: 'Campaign creation failed',
        message: err instanceof Error ? err.message : 'Failed to launch campaign.',
      });
    } finally {
      setLaunchingCamp(false);
    }
  };

  return (
    <div style={{ maxWidth: '100%', margin: '0 auto' }}>
      <div
        className="hub-page-header"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <h1 className="hub-page-title">Lead Tracker</h1>
          <p className="hub-page-subtitle">
            Unified outreach timeline across Email campaigns and LinkedIn connections.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {!selectMode ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setSelectMode(true);
                setSelectedEmails([]);
              }}
            >
              + Create Campaign
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn-primary"
                disabled={selectedEmails.length === 0}
                onClick={() => setCampModalOpen(true)}
              >
                Continue ({selectedEmails.length} selected)
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setSelectMode(false);
                  setSelectedEmails([]);
                }}
              >
                Cancel
              </button>
            </>
          )}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setLinkEmail(unlinkedEmails[0]?.email || '');
              setLinkSlug(unlinkedLinkedIns[0]?.linkedin || '');
              setLinkOpen(true);
            }}
          >
            Link Email ↔ LinkedIn
          </button>
        </div>
      </div>

      {/* 5-Filter Bar */}
      <div className="hub-card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="hub-input"
            placeholder="Search contact, email, or LinkedIn..."
            style={{ flex: '1 1 220px' }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="hub-select"
            style={{ width: 'auto', minWidth: '165px' }}
            value={emailStatusFilter}
            onChange={(e) => setEmailStatusFilter(e.target.value)}
          >
            <option value="all">All Email Statuses</option>
            <option value="Sent">Sent</option>
            <option value="Delivered">Delivered</option>
            <option value="Opened">Opened</option>
            <option value="Clicked">Clicked</option>
            <option value="Complained">Complained</option>
            <option value="Replied">Replied</option>
            <option value="Unsubscribed">Unsubscribed</option>
            <option value="Moved Ahead">Moved Ahead</option>
          </select>
          <select
            className="hub-select"
            style={{ width: 'auto', minWidth: '175px' }}
            value={linkedinStatusFilter}
            onChange={(e) => setLinkedinStatusFilter(e.target.value)}
          >
            <option value="all">All LinkedIn Statuses</option>
            <option value="Queued">Queued</option>
            <option value="Pending">Pending</option>
            <option value="Sent">Sent</option>
            <option value="Accepted">Accepted</option>
            <option value="Message sent">Message sent</option>
            <option value="Replied">Replied</option>
            <option value="Unsubscribed">Unsubscribed</option>
            <option value="Moved Ahead">Moved Ahead</option>
          </select>
          <select
            className="hub-select"
            style={{ width: 'auto', minWidth: '160px' }}
            value={campaignFilter}
            onChange={(e) => setCampaignFilter(e.target.value)}
          >
            <option value="all">All Campaigns</option>
            {campaignOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            className="hub-select"
            style={{ width: 'auto', minWidth: '150px' }}
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
          >
            <option value="all">All Sources</option>
            {sourceOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 9-Column Table */}
      <div className="hub-card">
        <div className="hub-table-wrap">
          <table className="hub-table">
            <thead>
              <tr>
                <th>Contact</th>
                <th>Email</th>
                <th>Email Status</th>
                <th>Campaign</th>
                <th>Source</th>
                <th>LinkedIn</th>
                <th>LinkedIn Status</th>
                <th>Last Activity</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredLeads.map((l, idx) => {
                const statusLabel = l.campaignStatus
                  ? l.campaignStatus.charAt(0).toUpperCase() + l.campaignStatus.slice(1)
                  : 'Active';
                const emailSubLabel = l.campaignName
                  ? `Campaign\n(${statusLabel} · ${l.campaignEmailsSent ?? 0}/${l.campaignTotalSteps ?? 1})`
                  : l.email
                    ? 'One-time'
                    : '—';

                return (
                  <tr key={`${l.email || l.linkedin}-${idx}`}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {selectMode && l.email && (
                          <input
                            type="checkbox"
                            checked={selectedEmails.includes(l.email)}
                            onChange={() => toggleSelectEmail(l.email)}
                          />
                        )}
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--ink)' }}>
                            {l.contact || l.email || l.linkedin || '—'}
                          </div>
                          {l.subject && (
                            <div style={{ fontSize: '12px', color: 'var(--mute)', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {l.subject}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td style={{ fontSize: '13px' }}>{l.email || '—'}</td>
                    <td>
                      {l.emailStatus && l.emailStatus !== '—' ? (
                        <div>
                          <span className={`badge ${statusBadgeTone(l.emailStatus)}`}>
                            {l.emailStatus}
                          </span>
                          <div style={{ fontSize: '11.5px', color: 'var(--mute)', marginTop: '3px' }}>
                          <div
                            style={{
                              whiteSpace: 'pre-line',
                              color: l.campaignName ? '#0F766E' : undefined,
                              fontWeight: l.campaignName ? 600 : undefined,
                            }}
                          >
                            {emailSubLabel}
                          </div>
                          </div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td style={{ fontSize: '12.5px', color: 'var(--mute)' }}>
                      {l.campaignName || '—'}
                    </td>
                    <td style={{ fontSize: '12.5px', color: 'var(--mute)' }}>
                      {l.sourceName || '—'}
                    </td>
                    <td>
                      {l.linkedinUrl || l.linkedin ? (
                        <a
                          href={l.linkedinUrl || `https://www.linkedin.com/in/${l.linkedin}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="profile-link"
                        >
                          {l.linkedin || l.linkedinUrl}
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      {l.linkedinStatus && l.linkedinStatus !== '—' ? (
                        <span className={`badge ${statusBadgeTone(l.linkedinStatus)}`}>
                          {l.linkedinStatus}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td style={{ fontSize: '12px', color: 'var(--mute)' }}>
                      {l.lastActivityAt ? new Date(l.lastActivityAt).toLocaleString() : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        {l.subject && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '4px 10px', fontSize: '12px' }}
                            onClick={() => setViewMailLead(l)}
                          >
                            View mail
                          </button>
                        )}
                        <select
                          className="hub-select lead-suppress-select"
                          style={{ width: 'auto', padding: '4px 8px', fontSize: '12px' }}
                          defaultValue=""
                          onChange={(e) => {
                            const val = e.target.value;
                            e.target.value = '';
                            if (val) void handleMarkStatus(l, val);
                          }}
                        >
                          <option value="">Mark status...</option>
                          <option value="Request Sent">Request Sent</option>
                          <option value="Accepted">Accepted</option>
                          <option value="Replied">Replied</option>
                          <option value="Unsubscribed">Unsubscribed</option>
                          <option value="Moved Ahead">Moved Ahead</option>
                        </select>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!loading && filteredLeads.length === 0 && (
          <div className="empty-state">No leads found matching your filters.</div>
        )}
      </div>

      {/* View Mail Modal */}
      {viewMailLead && (
        <div
          id="lead-mail-view-modal"
          className="hub-modal-backdrop open"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewMailLead(null);
          }}
        >
          <div className="hub-modal-card" style={{ maxWidth: '640px', maxHeight: '85vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>Sent Email</h3>
              <button type="button" className="btn-secondary" onClick={() => setViewMailLead(null)}>
                ✕ Close
              </button>
            </div>
            <div style={{ fontSize: '13px', color: 'var(--mute)', display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '14px', paddingBottom: '12px', borderBottom: '1px solid var(--line)' }}>
              <div><strong>From:</strong> {viewMailLead.fromEmail || '—'}</div>
              <div><strong>To:</strong> {viewMailLead.email || '—'}</div>
              <div><strong>Date:</strong> {viewMailLead.lastActivityAt ? new Date(viewMailLead.lastActivityAt).toLocaleString() : '—'}</div>
              <div><strong>Subject:</strong> <span style={{ color: 'var(--ink)' }}>{viewMailLead.subject}</span></div>
            </div>
            {viewMailLead.body ? (
              <iframe
                title="Email body preview"
                sandbox=""
                srcDoc={viewMailLead.body}
                style={{
                  width: '100%',
                  minHeight: '260px',
                  border: '1px solid var(--line)',
                  borderRadius: '8px',
                  background: '#ffffff',
                }}
              />
            ) : (
              <p style={{ fontSize: '14px', lineHeight: 1.6, color: 'var(--mute)' }}>(No body)</p>
            )}
          </div>
        </div>
      )}

      {/* Link Email <-> LinkedIn Modal */}
      {linkOpen && (
        <div
          className="hub-modal-backdrop open"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLinkOpen(false);
          }}
        >
          <div className="hub-modal-card" style={{ maxWidth: '460px' }}>
            <h3 className="hub-modal-title" style={{ marginBottom: '14px' }}>
              Link Email ↔ LinkedIn
            </h3>
            <form onSubmit={handleLinkSubmit}>
              <div className="hub-form-group">
                <label className="hub-label">Email contact</label>
                <select
                  className="hub-select"
                  value={linkEmail}
                  onChange={(e) => setLinkEmail(e.target.value)}
                  required
                >
                  <option value="">Select unlinked email...</option>
                  {unlinkedEmails.map((l) => (
                    <option key={l.email} value={l.email}>
                      {l.contact ? `${l.contact} (${l.email})` : l.email}
                    </option>
                  ))}
                </select>
              </div>
              <div className="hub-form-group">
                <label className="hub-label">LinkedIn profile</label>
                <select
                  className="hub-select"
                  value={linkSlug}
                  onChange={(e) => setLinkSlug(e.target.value)}
                  required
                >
                  <option value="">Select unlinked LinkedIn...</option>
                  {unlinkedLinkedIns.map((l) => (
                    <option key={l.linkedin} value={l.linkedin}>
                      {l.contact ? `${l.contact} (${l.linkedin})` : l.linkedin}
                    </option>
                  ))}
                </select>
              </div>
              <div className="hub-modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setLinkOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={linking}>
                  {linking ? 'Linking…' : 'Link records'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Campaign Modal from Selected Leads */}
      {campModalOpen && (
        <div
          id="leads-camp-modal-backdrop"
          className="hub-modal-backdrop open"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCampModalOpen(false);
          }}
        >
          <div className="hub-modal-card" style={{ maxWidth: '660px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <h3 className="hub-modal-title" style={{ margin: 0 }}>
                Create Campaign ({selectedEmails.length} selected)
              </h3>
              <button type="button" className="btn-secondary" onClick={() => setCampModalOpen(false)}>
                ✕ Close
              </button>
            </div>

            <form onSubmit={handleLaunchCampaign}>
              <div className="hub-form-group">
                <label className="hub-label">Copy from existing campaign (optional)</label>
                <select
                  className="hub-select"
                  value={copyFromId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCopyFromId(id);
                    const found = campaignsList.find((c) => c.id === id);
                    if (found) {
                      setCampFromEmail(found.from_email);
                    }
                  }}
                >
                  <option value="">Start fresh...</option>
                  {campaignsList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="hub-form-grid-2">
                <div className="hub-form-group">
                  <label className="hub-label">Campaign name</label>
                  <input
                    type="text"
                    className="hub-input"
                    value={campName}
                    onChange={(e) => setCampName(e.target.value)}
                    placeholder="e.g., Follow-up Sequence"
                    required
                  />
                </div>
                <div className="hub-form-group">
                  <label className="hub-label">From email</label>
                  <input
                    type="email"
                    className="hub-input"
                    value={campFromEmail}
                    onChange={(e) => setCampFromEmail(e.target.value)}
                    placeholder="you@yourdomain.com"
                    required
                  />
                </div>
              </div>

              <div className="hub-form-group">
                <label className="hub-label">Resend API key</label>
                <input
                  type="password"
                  className="hub-input"
                  value={campApiKey}
                  onChange={(e) => setCampApiKey(e.target.value)}
                  placeholder="re_xxxxxxxxxxxxxxxxx"
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '16px' }}>
                {campSteps.map((step, idx) => (
                  <div
                    key={idx}
                    style={{ border: '1px solid var(--line)', borderRadius: '10px', padding: '12px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <strong style={{ fontSize: '13.5px' }}>Email {idx + 1}</strong>
                      {campSteps.length > 1 && (
                        <button
                          type="button"
                          className="btn-text-danger"
                          onClick={() =>
                            setCampSteps((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    {idx > 0 && (
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '8px', fontSize: '12px' }}>
                        <span>Wait</span>
                        <input
                          type="number"
                          min={0}
                          className="hub-input"
                          style={{ width: '58px', padding: '4px 6px' }}
                          value={step.delayDays}
                          onChange={(e) =>
                            setCampSteps((prev) =>
                              prev.map((s, i) =>
                                i === idx ? { ...s, delayDays: Number(e.target.value) } : s
                              )
                            )
                          }
                        />
                        <span>d</span>
                        <input
                          type="number"
                          min={0}
                          className="hub-input"
                          style={{ width: '58px', padding: '4px 6px' }}
                          value={step.delayHours}
                          onChange={(e) =>
                            setCampSteps((prev) =>
                              prev.map((s, i) =>
                                i === idx ? { ...s, delayHours: Number(e.target.value) } : s
                              )
                            )
                          }
                        />
                        <span>h</span>
                        <input
                          type="number"
                          min={0}
                          className="hub-input"
                          style={{ width: '58px', padding: '4px 6px' }}
                          value={step.delayMinutes}
                          onChange={(e) =>
                            setCampSteps((prev) =>
                              prev.map((s, i) =>
                                i === idx ? { ...s, delayMinutes: Number(e.target.value) } : s
                              )
                            )
                          }
                        />
                        <span>m</span>
                      </div>
                    )}
                    <input
                      type="text"
                      className="hub-input"
                      style={{ marginBottom: '8px' }}
                      placeholder="Subject"
                      value={step.subject}
                      onChange={(e) =>
                        setCampSteps((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, subject: e.target.value } : s
                          )
                        )
                      }
                      required
                    />
                    <textarea
                      className="hub-textarea"
                      rows={3}
                      placeholder="Body"
                      value={step.body}
                      onChange={(e) =>
                        setCampSteps((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, body: e.target.value } : s
                          )
                        )
                      }
                      required
                    />
                  </div>
                ))}
              </div>

              <div className="hub-modal-actions" style={{ justifyContent: 'space-between' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() =>
                    setCampSteps((prev) => [
                      ...prev,
                      { subject: '', body: '', delayDays: 2, delayHours: 0, delayMinutes: 0 },
                    ])
                  }
                >
                  + Add step
                </button>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setCampModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary" disabled={launchingCamp}>
                    {launchingCamp ? 'Launching…' : 'Launch Campaign'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {alertModal && (
        <HubModal
          open
          title={alertModal.title}
          message={alertModal.message}
          confirmText="OK"
          showCancel={false}
          onConfirm={() => setAlertModal(null)}
          onCancel={() => setAlertModal(null)}
        />
      )}
    </div>
  );
}
