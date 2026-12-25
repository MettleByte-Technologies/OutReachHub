import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { HubModal } from '@/shared/components/HubModal';
import {
  deleteCampaign,
  getCampaignDetails,
  listCampaigns,
  pauseCampaign,
  resumeCampaign,
  updateCampaignStep,
  type CampaignDetailsResponse,
  type CampaignRecord,
} from '../campaigns.api';

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Details modal
  const [details, setDetails] = useState<CampaignDetailsResponse | null>(null);
  const [editingStepNum, setEditingStepNum] = useState<number | null>(null);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editNextSendAt, setEditNextSendAt] = useState('');
  const [savingStep, setSavingStep] = useState(false);

  // Contacts modal
  const [contactsModal, setContactsModal] = useState<{
    name: string;
    enrollments: CampaignDetailsResponse['enrollments'];
  } | null>(null);

  // Confirm modal
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmText: string;
    type: 'primary' | 'danger';
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadCampaigns = useCallback(async () => {
    try {
      const res = await listCampaigns();
      setCampaigns(res.campaigns || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns]);

  const openDetails = async (id: string) => {
    try {
      const res = await getCampaignDetails(id);
      setDetails(res);
      setEditingStepNum(null);
    } catch {
      // ignore
    }
  };

  const openContacts = async (id: string) => {
    try {
      const res = await getCampaignDetails(id);
      setContactsModal({
        name: res.campaign.name,
        enrollments: res.enrollments || [],
      });
    } catch {
      // ignore
    }
  };

  const handlePause = (id: string) => {
    setConfirmState({
      title: 'Pause campaign',
      message: 'Are you sure you want to pause this campaign?',
      confirmText: 'Pause',
      type: 'danger',
      onConfirm: async () => {
        await pauseCampaign(id);
        await loadCampaigns();
      },
    });
  };

  const handleResume = async (id: string) => {
    await resumeCampaign(id);
    await loadCampaigns();
  };

  const handleDelete = (id: string) => {
    setConfirmState({
      title: 'Delete campaign',
      message: 'Are you sure you want to delete this campaign? This cannot be undone.',
      confirmText: 'Delete',
      type: 'danger',
      onConfirm: async () => {
        await deleteCampaign(id);
        await loadCampaigns();
      },
    });
  };

  const startEditStep = (stepNumber: number, subject: string, body: string) => {
    if (!details) return;
    const nextEnrollment = details.enrollments.find(
      (e) =>
        Number(e.current_step) < stepNumber &&
        e.status !== 'Completed' &&
        e.status !== 'Stopped' &&
        e.status !== 'Unsubscribed'
    );
    setEditingStepNum(stepNumber);
    setEditSubject(subject);
    setEditBody(body);
    setEditNextSendAt(toDatetimeLocalValue(nextEnrollment?.next_send_at));
  };

  const saveEditStep = async (stepNumber: number) => {
    if (!details) return;
    setSavingStep(true);
    try {
      await updateCampaignStep(details.campaign.id, stepNumber, {
        subject: editSubject,
        body: editBody,
        nextSendAt: editNextSendAt ? new Date(editNextSendAt).toISOString() : undefined,
      });
      const updated = await getCampaignDetails(details.campaign.id);
      setDetails(updated);
      setEditingStepNum(null);
    } finally {
      setSavingStep(false);
    }
  };

  const statusBadgeClass = (status: string) => {
    const s = (status || '').toLowerCase();
    if (s === 'active') return 'badge opened';
    if (s === 'paused') return 'badge pending';
    if (s === 'completed') return 'badge delivered';
    return 'badge';
  };

  return (
    <>
      <div className="hub-page-header">
        <h1 className="hub-page-title">Email Campaigns</h1>
        <p className="hub-page-subtitle">
          Manage automated email sequences, monitor progress, and view campaign analytics.
        </p>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="hub-tabs">
        <Link to="/email" className="hub-tab-btn tab-email">
          Compose
        </Link>
        <Link to="/tracking" className="hub-tab-btn tab-email">
          Email Tracking
        </Link>
        <button type="button" className="hub-tab-btn active tab-email">
          Track Campaign
        </button>
      </div>

      <div className="hub-card">
        <div className="hub-table-wrap">
          <table className="hub-table">
            <thead>
              <tr>
                <th>Campaign Name</th>
                <th>Type</th>
                <th>Contacts</th>
                <th>Sent</th>
                <th>Scheduled</th>
                <th>Status</th>
                <th>Created</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => {
                const isActive = (c.status || '').toLowerCase() === 'active';
                const isPaused = (c.status || '').toLowerCase() === 'paused';
                return (
                  <tr key={c.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--ink)' }}>{c.name}</div>
                      <div style={{ fontSize: '12px', color: 'var(--mute)' }}>{c.from_email}</div>
                    </td>
                    <td>{c.type === 'sequence' ? 'Automated Sequence' : 'One-time'}</td>
                    <td>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '4px 10px', fontSize: '12px' }}
                        onClick={() => void openContacts(c.id)}
                      >
                        View contacts ({c.contact_count ?? 0})
                      </button>
                    </td>
                    <td>{c.sent_count ?? 0}</td>
                    <td>{c.scheduled_count ?? 0}</td>
                    <td>
                      <span className={statusBadgeClass(c.status)}>{c.status}</span>
                    </td>
                    <td style={{ fontSize: '12.5px', color: 'var(--mute)' }}>
                      {c.created_at ? new Date(c.created_at).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '5px 10px', fontSize: '12px' }}
                          onClick={() => void openDetails(c.id)}
                        >
                          View
                        </button>
                        {isActive && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '5px 10px', fontSize: '12px' }}
                            onClick={() => handlePause(c.id)}
                          >
                            Pause
                          </button>
                        )}
                        {isPaused && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '5px 10px', fontSize: '12px' }}
                            onClick={() => void handleResume(c.id)}
                          >
                            Resume
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '5px 10px', fontSize: '12px', color: '#dc2626' }}
                          onClick={() => handleDelete(c.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!loading && campaigns.length === 0 && (
          <div style={{ padding: '32px', textAlign: 'center', color: 'var(--mute)', fontSize: '14px' }}>
            No campaigns yet. Create one from Send email.
          </div>
        )}
      </div>

      {/* Campaign Details Modal */}
      {details && (
        <div
          className="hub-modal-backdrop open"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetails(null);
          }}
        >
          <div className="hub-modal-card" style={{ maxWidth: '820px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '20px', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 700, fontFamily: 'var(--font-heading)' }}>
                    {details.campaign.name}
                  </h2>
                  {(() => {
                    const completedSteps = details.steps.filter((s) =>
                      details.enrollments.some(
                        (e) => e.status === 'completed' || Number(e.current_step) > Number(s.step_number)
                      )
                    ).length;
                    return (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '3px 10px',
                          borderRadius: '999px',
                          fontSize: '12px',
                          fontWeight: 600,
                          background: '#e6f4f0',
                          color: '#0f766e',
                        }}
                      >
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#0f766e' }} />
                        {completedSteps}/{details.steps.length} Sent/Completed
                      </span>
                    );
                  })()}
                </div>
                <p style={{ margin: '6px 0 0', fontSize: '13px', color: 'var(--mute)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                    <polyline points="22,6 12,13 2,6" />
                  </svg>
                  From {details.campaign.from_email}
                </p>
              </div>
              <button type="button" className="btn-secondary" onClick={() => setDetails(null)}>
                ✕ Close
              </button>
            </div>

            {/* Analytics Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px', marginBottom: '24px' }}>
              <div style={{ background: '#f8fafc', borderRadius: '12px', padding: '14px 16px' }}>
                <div style={{ fontSize: '12px', color: 'var(--mute)', marginBottom: '4px' }}>Contacts</div>
                <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--ink)' }}>
                  {details.analytics.totalContacts}
                </div>
              </div>
              <div style={{ background: '#f8fafc', borderRadius: '12px', padding: '14px 16px' }}>
                <div style={{ fontSize: '12px', color: 'var(--mute)', marginBottom: '4px' }}>Emails Sent</div>
                <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--ink)' }}>
                  {details.analytics.totalSent}
                </div>
              </div>
              <div style={{ background: '#f8fafc', borderRadius: '12px', padding: '14px 16px' }}>
                <div style={{ fontSize: '12px', color: 'var(--mute)', marginBottom: '4px' }}>Open rate</div>
                <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--ink)' }}>
                  {details.analytics.openRate}%
                </div>
                <div style={{ height: '4px', background: '#e2e8f0', borderRadius: '999px', marginTop: '8px', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${details.analytics.openRate}%`, background: '#0f766e', borderRadius: '999px' }} />
                </div>
              </div>
              <div style={{ background: '#f8fafc', borderRadius: '12px', padding: '14px 16px' }}>
                <div style={{ fontSize: '12px', color: 'var(--mute)', marginBottom: '4px' }}>Completion</div>
                <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--ink)' }}>
                  {details.analytics.completionRate}%
                </div>
                <div style={{ height: '4px', background: '#e2e8f0', borderRadius: '999px', marginTop: '8px', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${details.analytics.completionRate}%`, background: '#0f766e', borderRadius: '999px' }} />
                </div>
              </div>
            </div>

            {/* Email Sequence Timeline */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>Email sequence</h3>
              <span style={{ fontSize: '12.5px', color: 'var(--mute)' }}>{details.steps.length} steps</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0px' }}>
              {details.steps.map((s, idx) => {
                const sentEnrollments = details.enrollments.filter(
                  (e) => e.status === 'completed' || Number(e.current_step) > Number(s.step_number)
                );
                const isSent = sentEnrollments.length > 0;
                const scheduledEnrollment = details.enrollments.find(
                  (e) =>
                    Number(e.current_step) === Number(s.step_number) &&
                    e.status !== 'completed' &&
                    e.status !== 'Completed' &&
                    e.status !== 'Stopped' &&
                    e.status !== 'Unsubscribed'
                );
                const delayLabel =
                  s.delay_days === 0 && s.delay_hours === 0 && s.delay_minutes === 0
                    ? 'Immediate'
                    : `After ${s.delay_days}d ${s.delay_hours}h ${s.delay_minutes}m`;

                const isEditing = editingStepNum === s.step_number;

                return (
                  <div key={s.id} style={{ display: 'flex', gap: '14px', position: 'relative' }}>
                    {/* Timeline rail */}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '24px', flexShrink: 0 }}>
                      <div
                        style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '50%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '12px',
                          fontWeight: 700,
                          background: isSent ? '#e6f4f0' : '#fef3c7',
                          color: isSent ? '#0f766e' : '#d97706',
                          flexShrink: 0,
                        }}
                      >
                        {isSent ? '✓' : '◷'}
                      </div>
                      {idx < details.steps.length - 1 && (
                        <div style={{ width: '2px', flex: 1, background: '#e2e8f0', minHeight: '20px', margin: '4px 0' }} />
                      )}
                    </div>

                    {/* Step Card */}
                    <div
                      style={{
                        flex: 1,
                        border: '1px solid var(--line)',
                        borderRadius: '12px',
                        padding: '14px 16px',
                        marginBottom: idx < details.steps.length - 1 ? '14px' : 0,
                        background: 'var(--surface)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '14px' }}>Email {s.step_number}</strong>
                          <span style={{ fontSize: '11.5px', padding: '2px 8px', borderRadius: '999px', background: '#f1f5f9', color: 'var(--mute)', fontWeight: 600 }}>
                            {delayLabel}
                          </span>
                          <span
                            style={{
                              fontSize: '11.5px',
                              padding: '2px 8px',
                              borderRadius: '999px',
                              background: isSent ? '#e6f4f0' : '#fef3c7',
                              color: isSent ? '#0f766e' : '#b45309',
                              fontWeight: 600,
                            }}
                          >
                            {isSent ? `Sent ${s.step_number}/${details.steps.length}` : 'Scheduled'}
                          </span>
                          {isSent && ((s as { sent_at?: string | null }).sent_at || sentEnrollments[0]?.last_sent_at) && (
                            <span style={{ fontSize: '11.5px', color: 'var(--mute)' }}>
                              Sent at{' '}
                              {new Date(
                                ((s as { sent_at?: string | null }).sent_at || sentEnrollments[0]?.last_sent_at)!
                              ).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </span>
                          )}
                        </div>
                        {!isSent && !isEditing && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '4px 10px', fontSize: '12px' }}
                            onClick={() => startEditStep(s.step_number, s.subject, s.body)}
                          >
                            Edit
                          </button>
                        )}
                      </div>

                      {!isEditing ? (
                        <div>
                          <div style={{ fontSize: '13.5px', color: 'var(--ink)' }}>
                            <span style={{ color: 'var(--mute)', marginRight: '8px' }}>Subject</span>
                            <strong>{s.subject}</strong>
                          </div>
                          {!isSent && scheduledEnrollment?.next_send_at && (
                            <div style={{ fontSize: '12px', color: 'var(--mute)', marginTop: '6px' }}>
                              Sends {new Date(scheduledEnrollment.next_send_at).toLocaleString()}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '10px' }}>
                          <div>
                            <label className="hub-label" style={{ fontSize: '12px' }}>Subject</label>
                            <input
                              type="text"
                              className="hub-input"
                              value={editSubject}
                              onChange={(e) => setEditSubject(e.target.value)}
                            />
                          </div>
                          <div>
                            <label className="hub-label" style={{ fontSize: '12px' }}>Body</label>
                            <textarea
                              className="hub-textarea"
                              rows={3}
                              value={editBody}
                              onChange={(e) => setEditBody(e.target.value)}
                            />
                          </div>
                          <div>
                            <label className="hub-label" style={{ fontSize: '12px' }}>Scheduled Send Time</label>
                            <input
                              type="datetime-local"
                              className="hub-input"
                              value={editNextSendAt}
                              onChange={(e) => setEditNextSendAt(e.target.value)}
                            />
                          </div>
                          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ padding: '6px 12px', fontSize: '12.5px' }}
                              onClick={() => setEditingStepNum(null)}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn-primary"
                              style={{ padding: '6px 14px', fontSize: '12.5px' }}
                              disabled={savingStep}
                              onClick={() => void saveEditStep(s.step_number)}
                            >
                              {savingStep ? 'Saving...' : 'Save changes'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Contacts Modal */}
      {contactsModal && (
        <div
          className="hub-modal-backdrop open"
          onClick={(e) => {
            if (e.target === e.currentTarget) setContactsModal(null);
          }}
        >
          <div className="hub-modal-card" style={{ maxWidth: '520px', maxHeight: '80vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, fontFamily: 'var(--font-heading)' }}>
                {contactsModal.name} &middot; Contacts ({contactsModal.enrollments.length})
              </h3>
              <button type="button" className="btn-secondary" onClick={() => setContactsModal(null)}>
                ✕ Close
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {contactsModal.enrollments.map((en) => (
                <div
                  key={en.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--line)',
                    fontSize: '13.5px',
                  }}
                >
                  <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{en.email}</span>
                  <span style={{ fontSize: '12px', color: 'var(--mute)' }}>
                    Step {en.current_step} &middot; {en.status}
                  </span>
                </div>
              ))}
              {contactsModal.enrollments.length === 0 && (
                <div style={{ color: 'var(--mute)', fontSize: '13.5px', textAlign: 'center', padding: '16px' }}>
                  No contacts enrolled.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Modal */}
      {confirmState && (
        <HubModal
          open
          title={confirmState.title}
          message={confirmState.message}
          confirmText={confirmState.confirmText}
          type={confirmState.type}
          loading={confirmBusy}
          onCancel={() => setConfirmState(null)}
          onConfirm={async () => {
            setConfirmBusy(true);
            try {
              await confirmState.onConfirm();
              setConfirmState(null);
            } finally {
              setConfirmBusy(false);
            }
          }}
        />
      )}
    </>
  );
}
