import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { HubModal } from '@/shared/components/HubModal';
import {
  clearLinkedInQueue,
  cleanupOldLinkedInRequests,
  connectLinkedInWithApiKey,
  disconnectLinkedInAccount,
  downloadUpdatedLinkedInSheet,
  getLinkedInAccountStatus,
  getLinkedInAutomationStatus,
  importLinkedInProfiles,
  listLinkedInHistory,
  listLinkedInRequests,
  sendLinkedInRequest,
  startLinkedInAutomation,
  stopLinkedInAutomation,
  syncLinkedInHistory,
  type LinkedInAccountStatusResponse,
  type LinkedInAutomationStatusResponse,
  type LinkedInHistoryRecord,
  type LinkedInRequestRecord,
} from '../linkedin.api';

interface ExtendedRequestRecord extends LinkedInRequestRecord {
  sourceName?: string;
  updatedAt?: string;
  publicIdentifier?: string;
}

interface ExtendedHistoryRecord extends LinkedInHistoryRecord {
  outreachType?: string;
  details?: string;
  note?: string;
}

interface ExtendedAutoStatus extends LinkedInAutomationStatusResponse {
  status?: string;
  nextRunAt?: string | null;
}

const DEFAULT_COMPANY_MSG =
  'Hi, I noticed your brand on LinkedIn and would love to connect and discuss potential collaboration.';
const DRAFT_KEY = 'linkedin_company_message_draft';

function formatCountdown(targetIso?: string | null): string | null {
  if (!targetIso) return null;
  const diff = new Date(targetIso).getTime() - Date.now();
  if (Number.isNaN(diff)) return null;
  if (diff <= 0) return 'Sending now…';
  const totalSec = Math.ceil(diff / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins} min ${secs} sec` : `${secs} sec`;
}

function statusClass(status: string): string {
  const s = (status || '').toLowerCase();
  if (s.includes('accept')) return 'status-accepted';
  if (s.includes('sent') || s.includes('read') || s.includes('replied')) return 'status-sent';
  if (s.includes('fail') || s.includes('disabl')) return 'status-failed';
  return 'status-pending';
}

export function LinkedInPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'tab-history' ? 'tab-history' : 'tab-queue';
  const [activeTab, setActiveTab] = useState<'tab-queue' | 'tab-history'>(initialTab);

  const [account, setAccount] = useState<LinkedInAccountStatusResponse | null>(null);
  const [requests, setRequests] = useState<ExtendedRequestRecord[]>([]);
  const [nextAvailableAt, setNextAvailableAt] = useState<string | null>(null);
  const [automation, setAutomation] = useState<ExtendedAutoStatus>({
    isRunning: false,
    sentTodayCount: 0,
    dailyLimit: 15,
  });
  const [history, setHistory] = useState<ExtendedHistoryRecord[]>([]);

  // Import state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Company message draft
  const [companyMessage, setCompanyMessage] = useState<string>(() => {
    try {
      return localStorage.getItem(DRAFT_KEY) ?? DEFAULT_COMPANY_MSG;
    } catch {
      return DEFAULT_COMPANY_MSG;
    }
  });

  // Countdown tick
  const [, setTick] = useState(0);

  // Queue filters
  const [qSearch, setQSearch] = useState('');
  const [qStatus, setQStatus] = useState('all');
  const [qSource, setQSource] = useState('all');
  const [sendingId, setSendingId] = useState<string | null>(null);

  // History filters
  const [hSearch, setHSearch] = useState('');
  const [hType, setHType] = useState('all');
  const [hStatus, setHStatus] = useState('all');
  const [syncing, setSyncing] = useState(false);

  // Connect modal
  const [connectOpen, setConnectOpen] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [baseUrlInput, setBaseUrlInput] = useState('https://api.unipile.com/v2/');
  const [connecting, setConnecting] = useState(false);
  const [connectErr, setConnectErr] = useState<string | null>(null);

  // Confirm / Alert modal
  const [modal, setModal] = useState<{
    title: string;
    message: string;
    confirmText?: string;
    showCancel?: boolean;
    type?: 'primary' | 'linkedin' | 'danger';
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  const loadAll = useCallback(async () => {
    const [accRes, reqRes, autoRes, histRes] = await Promise.allSettled([
      getLinkedInAccountStatus(),
      listLinkedInRequests(),
      getLinkedInAutomationStatus(),
      listLinkedInHistory(),
    ]);
    if (accRes.status === 'fulfilled') setAccount(accRes.value);
    if (reqRes.status === 'fulfilled') {
      setRequests((reqRes.value.requests || []) as ExtendedRequestRecord[]);
      setNextAvailableAt(reqRes.value.nextAvailableAt || null);
    }
    if (autoRes.status === 'fulfilled') setAutomation(autoRes.value as ExtendedAutoStatus);
    if (histRes.status === 'fulfilled') {
      setHistory((histRes.value.records || []) as ExtendedHistoryRecord[]);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Handle OAuth redirect params
  useEffect(() => {
    const conn = searchParams.get('connection');
    const accId = searchParams.get('account_id');
    if (conn === 'success' || accId) {
      void loadAll();
    } else if (conn === 'failed') {
      setModal({
        title: 'Connection failed',
        message: 'LinkedIn connection failed or was cancelled. Please try again.',
        confirmText: 'OK',
        showCancel: false,
        type: 'danger',
        onConfirm: () => setModal(null),
      });
    }
  }, [searchParams, loadAll]);

  // Poll automation status every 3s
  useEffect(() => {
    const timer = setInterval(() => {
      getLinkedInAutomationStatus()
        .then((res) => setAutomation(res as ExtendedAutoStatus))
        .catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  // 1-second countdown timer
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  // Persist company message draft
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, companyMessage);
    } catch {
      // ignore
    }
  }, [companyMessage]);

  const switchTab = (tab: 'tab-queue' | 'tab-history') => {
    setActiveTab(tab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    });
  };

  // KPI calculations matching UI-Ref
  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'Pending').length,
    [requests]
  );
  const acceptedCount = useMemo(
    () =>
      history.filter((h) => {
        const s = (h.status || '').toLowerCase();
        return s.includes('accept') && !s.includes('pending');
      }).length,
    [history]
  );
  const companyMsgCount = useMemo(
    () =>
      history.filter((h) => (h.outreachType || h.type || '').toLowerCase() === 'company').length,
    [history]
  );

  // Queue sources
  const queueSources = useMemo(() => {
    const set = new Set<string>();
    requests.forEach((r) => {
      if (r.sourceName) set.add(r.sourceName);
    });
    return Array.from(set);
  }, [requests]);

  const filteredQueue = useMemo(() => {
    const q = qSearch.trim().toLowerCase();
    return requests.filter((r) => {
      if (q) {
        const hay = `${r.name || ''} ${r.profileUrl || r.linkedinUrl || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (qStatus !== 'all' && r.status !== qStatus) return false;
      if (qSource !== 'all' && r.sourceName !== qSource) return false;
      return true;
    });
  }, [requests, qSearch, qStatus, qSource]);

  const filteredHistory = useMemo(() => {
    const q = hSearch.trim().toLowerCase();
    return history.filter((h) => {
      if (q) {
        const hay = `${h.name || ''} ${h.linkedinSlug || ''} ${h.profileUrl || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const typeVal = (h.outreachType || h.type || 'personal').toLowerCase();
      if (hType !== 'all' && typeVal !== hType) return false;
      if (hStatus !== 'all' && (h.status || '').toLowerCase() !== hStatus.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [history, hSearch, hType, hStatus]);

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setSelectedFile(f);
    setImportMsg(null);
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const f = e.dataTransfer.files?.[0] || null;
    if (f) {
      setSelectedFile(f);
      setImportMsg(null);
    }
  };

  const handleImportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setImporting(true);
    setImportMsg(null);
    try {
      const res = await importLinkedInProfiles(selectedFile);
      setImportMsg(res.message || 'Profiles imported.');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadAll();
    } catch (err) {
      setImportMsg(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadSheet = async () => {
    try {
      const { blob, filename } = await downloadUpdatedLinkedInSheet();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'linkedin-updated-sheet.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  };

  const handleStartAutomation = async () => {
    if (!account?.connected) {
      setModal({
        title: 'LinkedIn not connected',
        message: 'Please connect your LinkedIn account before starting automation.',
        confirmText: 'OK',
        showCancel: false,
        type: 'linkedin',
        onConfirm: () => setModal(null),
      });
      return;
    }
    try {
      const res = await startLinkedInAutomation(companyMessage.trim());
      setAutomation(res as ExtendedAutoStatus);
    } catch (err) {
      setModal({
        title: 'Could not start automation',
        message: err instanceof Error ? err.message : 'Failed to start automation.',
        confirmText: 'OK',
        showCancel: false,
        type: 'danger',
        onConfirm: () => setModal(null),
      });
    }
  };

  const handleStopAutomation = async () => {
    try {
      const res = await stopLinkedInAutomation();
      setAutomation(res as ExtendedAutoStatus);
    } catch {
      // ignore
    }
  };

  const handleSendSingle = (item: ExtendedRequestRecord) => {
    const isCompany = (item.type || '').toLowerCase() === 'company';
    setModal({
      title: isCompany ? 'Send Company Message' : 'Send Connection Request',
      message: isCompany
        ? `Send company message to ${item.name || item.profileUrl}?`
        : `Send LinkedIn connection request to ${item.name || item.profileUrl}?`,
      confirmText: isCompany ? 'Send message' : 'Send request',
      type: 'linkedin',
      onConfirm: async () => {
        setSendingId(item.id);
        try {
          const res = await sendLinkedInRequest(
            item.id,
            isCompany ? companyMessage.trim() : undefined
          );
          if (res.requests) {
            setRequests(res.requests as ExtendedRequestRecord[]);
          } else {
            await loadAll();
          }
        } finally {
          setSendingId(null);
          setModal(null);
        }
      },
    });
  };

  const handleConnectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setConnectErr(null);
    if (!apiKeyInput.trim()) {
      setConnectErr('API Key is required.');
      return;
    }
    setConnecting(true);
    try {
      const res = await connectLinkedInWithApiKey({
        apiKey: apiKeyInput.trim(),
        baseUrl: baseUrlInput.trim() || undefined,
      });
      if (res.url) {
        window.location.href = res.url;
        return;
      }
      setConnectOpen(false);
      await loadAll();
    } catch (err) {
      setConnectErr(err instanceof Error ? err.message : 'Connection failed.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    setModal({
      title: 'Disconnect LinkedIn',
      message: 'Are you sure you want to disconnect your LinkedIn account?',
      confirmText: 'Disconnect',
      type: 'danger',
      onConfirm: async () => {
        await disconnectLinkedInAccount();
        await loadAll();
        setModal(null);
      },
    });
  };

  const autoCountdownStr = formatCountdown(automation.nextRunAt || automation.nextSendAt);
  const manualCooldownStr = formatCountdown(nextAvailableAt);
  const isPausedSafe = automation.status === 'paused';

  const canStartAuto =
    Boolean(account?.connected) && pendingCount > 0 && companyMessage.trim().length > 0;

  return (
    <>
      <span style={{ display: 'none' }} aria-hidden="true">
        LinkedIn connection requests
      </span>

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
          <h1 className="hub-page-title">LinkedIn outreach</h1>
          <p className="hub-page-subtitle">
            Manage connection requests, company messages, and automated outreach limits.
          </p>
        </div>

        {/* Account Status Box */}
        <div
          id="li-account-box"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            background: 'var(--surface)',
            border: '1px solid var(--line)',
            padding: '8px 14px',
            borderRadius: 'var(--radius-lg)',
          }}
        >
          <span
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '50%',
              background: account === null ? '#94a3b8' : account.connected ? '#22c55e' : '#ef4444',
              flexShrink: 0,
            }}
          />
          <span style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--ink)' }}>
            {account === null
              ? 'Checking LinkedIn…'
              : account.connected
                ? `LinkedIn Connected (${account.accountName || 'Active'})`
                : 'LinkedIn Not Connected'}
          </span>
          {account?.connected ? (
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '6px 12px', fontSize: '12.5px' }}
              onClick={handleDisconnect}
            >
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary btn-linkedin"
              style={{ padding: '6px 14px', fontSize: '12.5px' }}
              onClick={() => {
                setConnectErr(null);
                setConnectOpen(true);
              }}
            >
              Connect LinkedIn
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="hub-stats-grid">
        <div className="hub-stat-card">
          <div id="kpi-queued" className="hub-stat-num">
            {pendingCount}
          </div>
          <div className="hub-stat-label">Pending in queue</div>
        </div>
        <div className="hub-stat-card">
          <div id="kpi-sent-today" className="hub-stat-num">
            {automation.sentTodayCount ?? 0} / {automation.dailyLimit ?? 15}
          </div>
          <div className="hub-stat-label">Sent today</div>
        </div>
        <div className="hub-stat-card">
          <div id="kpi-accepted" className="hub-stat-num" style={{ color: 'var(--ok)' }}>
            {acceptedCount}
          </div>
          <div className="hub-stat-label">Accepted invites</div>
        </div>
        <div className="hub-stat-card">
          <div id="kpi-messages" className="hub-stat-num">
            {companyMsgCount}
          </div>
          <div className="hub-stat-label">Company messages</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="hub-tabs">
        <button
          type="button"
          className={`hub-tab-btn tab-li ${activeTab === 'tab-queue' ? 'active' : ''}`}
          onClick={() => switchTab('tab-queue')}
        >
          Queue and automation
        </button>
        <button
          type="button"
          className={`hub-tab-btn tab-li ${activeTab === 'tab-history' ? 'active' : ''}`}
          onClick={() => switchTab('tab-history')}
        >
          LinkedIn Tracking ({history.length})
        </button>
      </div>

      {activeTab === 'tab-queue' ? (
        <div id="tab-queue">
          {/* Card 1: Import Lead Sheet */}
          <section className="hub-card">
            <div className="hub-card-header">
              <h2 className="hub-card-title">Import lead sheet</h2>
              <p className="hub-card-subtitle">
                Upload an Excel or CSV file containing LinkedIn profile URLs or company pages.
              </p>
            </div>

            <form id="upload-form" onSubmit={handleImportSubmit}>
              <label
                htmlFor="profile-file"
                className={`hub-dropzone ${isDragOver ? 'dragover' : ''}`}
                onDragEnter={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
              >
                <input
                  ref={fileInputRef}
                  id="profile-file"
                  type="file"
                  accept=".xlsx,.csv"
                  style={{ display: 'none' }}
                  onChange={handleFilePick}
                />
                <span id="dropzone-text" className="hub-dropzone-text">
                  {selectedFile
                    ? `Selected file: ${selectedFile.name} (${(selectedFile.size / 1024).toFixed(1)} KB)`
                    : 'Click to choose or drag & drop .xlsx or .csv'}
                </span>
                <span className="hub-dropzone-hint">Rows already marked Sent are ignored</span>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '14px' }}>
                  <button
                    id="import-btn"
                    type="submit"
                    className="btn-primary btn-linkedin"
                    disabled={!selectedFile || importing}
                  >
                    {importing ? 'Importing…' : 'Import profiles'}
                  </button>
                  {importMsg && (
                    <p id="message" style={{ margin: 0, fontSize: '13.5px', color: 'var(--brand)', fontWeight: 500 }}>
                      {importMsg}
                    </p>
                  )}
                </div>
              </label>

              <div className="hub-form-group" style={{ marginTop: '16px', marginBottom: 0 }}>
                <label htmlFor="company-message-input" className="hub-label">
                  Company message (optional)
                </label>
                <textarea
                  id="company-message-input"
                  className="hub-textarea"
                  rows={3}
                  value={companyMessage}
                  onChange={(e) => setCompanyMessage(e.target.value)}
                />
              </div>
            </form>
          </section>

          {/* Card 2: Automation */}
          <section className="hub-card">
            <div className="hub-card-header">
              <h2 className="hub-card-title">Automation</h2>
              <p className="hub-card-subtitle">
                Automatically sends pending requests with safe random delays (6–12 mins) and a daily limit of {automation.dailyLimit ?? 15}.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${
                    automation.isRunning
                      ? isPausedSafe
                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      automation.isRunning
                        ? isPausedSafe
                          ? 'bg-amber-500'
                          : 'bg-emerald-500 animate-pulse'
                        : 'bg-slate-400'
                    }`}
                  />
                  {automation.isRunning
                    ? isPausedSafe
                      ? 'Paused (Safe limits)'
                      : 'Automation running'
                    : 'Stopped'}
                </span>

                {(automation.isRunning || autoCountdownStr) && (
                  <span id="next-send-box" className="text-xs text-slate-500">
                    Next send in:{' '}
                    <strong id="auto-countdown" className="font-semibold text-slate-800">
                      {autoCountdownStr || 'Ready'}
                    </strong>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {!automation.isRunning ? (
                  <button
                    type="button"
                    className="btn-primary btn-linkedin"
                    disabled={!canStartAuto}
                    title={
                      !account?.connected
                        ? 'Connect LinkedIn first'
                        : pendingCount === 0
                          ? 'Add pending leads first'
                          : !companyMessage.trim()
                            ? 'Enter a company message'
                            : ''
                    }
                    onClick={() => void handleStartAutomation()}
                  >
                    Start automation
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void handleStopAutomation()}
                  >
                    Stop automation
                  </button>
                )}
              </div>
            </div>

            <p id="cooldown" className="mt-3 mb-0 text-xs text-slate-500">
              {manualCooldownStr && manualCooldownStr !== 'Sending now…'
                ? `Next manual request available in ${manualCooldownStr}.`
                : 'System ready. Requests can be sent now.'}
            </p>
          </section>

          {/* Card 3: Active Queue */}
          <section className="hub-card">
            <div className="hub-card-header flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="hub-card-title">Active queue</h2>
              </div>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <input
                  id="li-queue-search"
                  type="text"
                  className="hub-input"
                  style={{ width: '200px', minWidth: '160px' }}
                  placeholder="Search name or profile..."
                  value={qSearch}
                  onChange={(e) => setQSearch(e.target.value)}
                />
                <select
                  id="li-queue-status-filter"
                  className="hub-select"
                  style={{ width: 'auto', minWidth: '140px' }}
                  value={qStatus}
                  onChange={(e) => setQStatus(e.target.value)}
                >
                  <option value="all">All Statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="Request Sent">Request Sent</option>
                  <option value="Sent">Sent</option>
                  <option value="Accepted">Accepted</option>
                  <option value="Replied">Replied</option>
                </select>
                <select
                  id="li-queue-source-filter"
                  className="hub-select"
                  style={{ width: 'auto', minWidth: '140px' }}
                  value={qSource}
                  onChange={(e) => setQSource(e.target.value)}
                >
                  <option value="all">All Sources</option>
                  {queueSources.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
                {requests.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: '13px', padding: '7px 14px' }}
                    onClick={() => void handleDownloadSheet()}
                  >
                    📥 Download updated sheet
                  </button>
                )}
                {requests.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: '13px', padding: '7px 14px', color: 'var(--bad)' }}
                    onClick={() =>
                      setModal({
                        title: 'Clear active queue',
                        message: 'Are you sure you want to remove all pending requests from the queue?',
                        confirmText: 'Clear queue',
                        type: 'danger',
                        onConfirm: async () => {
                          await clearLinkedInQueue();
                          await loadAll();
                          setModal(null);
                        },
                      })
                    }
                  >
                    Clear queue
                  </button>
                )}
              </div>
            </div>

            {filteredQueue.length > 0 ? (
              <div className="hub-table-wrap">
                <table className="hub-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Profile</th>
                      <th>Source</th>
                      <th>Added</th>
                      <th>Status</th>
                      <th>Updated</th>
                      <th style={{ textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredQueue.map((item) => {
                      const url = item.profileUrl || item.linkedinUrl || '#';
                      const isCompany = (item.type || '').toLowerCase() === 'company';
                      const isPending = item.status === 'Pending';
                      const isSending = sendingId === item.id;
                      return (
                        <tr key={item.id}>
                          <td>
                            <span className={`type-badge ${isCompany ? 'type-company' : 'type-personal'}`}>
                              {isCompany ? 'Company' : 'Personal'}
                            </span>
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--ink)' }}>
                              {item.name || item.publicIdentifier || 'LinkedIn User'}
                            </div>
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="profile-link"
                            >
                              {url}
                            </a>
                          </td>
                          <td style={{ color: 'var(--mute)', fontSize: '12.5px' }}>
                            {item.sourceName || '—'}
                          </td>
                          <td style={{ color: 'var(--mute)', fontSize: '12.5px' }}>
                            {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '—'}
                          </td>
                          <td>
                            <span className={`status ${statusClass(item.status)}`}>
                              {item.status}
                            </span>
                          </td>
                          <td style={{ color: 'var(--mute)', fontSize: '12.5px' }}>
                            {item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : '—'}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              {isPending && (
                                <button
                                  type="button"
                                  className="btn-primary btn-linkedin"
                                  style={{ padding: '5px 12px', fontSize: '12px' }}
                                  disabled={isSending}
                                  onClick={() => handleSendSingle(item)}
                                >
                                  {isSending
                                    ? 'Sending…'
                                    : isCompany
                                      ? 'Send message'
                                      : 'Send request'}
                                </button>
                              )}
                              <select
                                className="hub-select li-manual-status"
                                style={{ width: 'auto', padding: '4px 8px', fontSize: '12px' }}
                                value={item.status}
                                onChange={(e) => {
                                  const nextStatus = e.target.value;
                                  setRequests((prev) =>
                                    prev.map((r) =>
                                      r.id === item.id ? { ...r, status: nextStatus } : r
                                    )
                                  );
                                }}
                              >
                                <option value="Pending">Pending</option>
                                <option value="Request Sent">Request Sent</option>
                                <option value="Sent">Sent</option>
                                <option value="Accepted">Accepted</option>
                                <option value="Replied">Replied</option>
                              </select>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state" style={{ padding: '32px 16px' }}>
                <p style={{ margin: '0 0 14px', fontSize: '14px', color: 'var(--mute)' }}>
                  No leads yet. Import a sheet or find leads on LinkedIn.
                </p>
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Import a sheet
                  </button>
                  <Link to="/lead-finder?tab=tab-linkedin" className="btn-primary btn-linkedin" style={{ textDecoration: 'none' }}>
                    Find leads on LinkedIn
                  </Link>
                  <Link to="/onboarding?track=linkedin&step=2" className="btn-secondary" style={{ textDecoration: 'none' }}>
                    Open Step 2 in guide →
                  </Link>
                </div>
              </div>
            )}
          </section>
        </div>
      ) : (
        <div id="tab-history">
          <section className="hub-card">
            <div
              className="hub-card-header"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div>
                <h2 className="hub-card-title">Permanent outreach archive</h2>
                <p className="hub-card-subtitle">
                  Every sent message and connection invite is permanently stored to prevent duplicate sends.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: '13px', padding: '7px 14px' }}
                  onClick={() =>
                    setModal({
                      title: 'Clean up old requests',
                      message: 'Withdraw pending invitations older than 3 weeks?',
                      confirmText: 'Clean up',
                      type: 'danger',
                      onConfirm: async () => {
                        await cleanupOldLinkedInRequests(21);
                        await loadAll();
                        setModal(null);
                      },
                    })
                  }
                >
                  Clean up requests older than 3 weeks
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: '13px', padding: '7px 14px' }}
                  disabled={syncing}
                  onClick={async () => {
                    setSyncing(true);
                    try {
                      await syncLinkedInHistory();
                      await loadAll();
                    } finally {
                      setSyncing(false);
                    }
                  }}
                >
                  {syncing ? 'Syncing…' : '🔄 Sync statuses'}
                </button>
              </div>
            </div>

            <div className="li-filter-bar" style={{ marginBottom: '16px' }}>
              <input
                type="text"
                className="hub-input"
                placeholder="Search by name, slug or URL…"
                value={hSearch}
                onChange={(e) => setHSearch(e.target.value)}
                style={{ flex: '1 1 220px' }}
              />
              <select
                className="hub-select"
                style={{ width: 'auto', minWidth: '150px' }}
                value={hType}
                onChange={(e) => setHType(e.target.value)}
              >
                <option value="all">All types</option>
                <option value="personal">Personal profile</option>
                <option value="company">Company page</option>
              </select>
              <select
                className="hub-select"
                style={{ width: 'auto', minWidth: '160px' }}
                value={hStatus}
                onChange={(e) => setHStatus(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="Accepted">Accepted</option>
                <option value="Read / Seen">Read / Seen</option>
                <option value="Sent">Sent</option>
                <option value="Pending acceptance">Pending acceptance</option>
                <option value="Disabled">Disabled</option>
                <option value="Failed">Failed</option>
              </select>
            </div>

            {filteredHistory.length > 0 ? (
              <div className="hub-table-wrap">
                <table className="hub-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Target contact</th>
                      <th>Sent date &amp; time</th>
                      <th>Status</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHistory.map((h, idx) => {
                      const isCompany = (h.outreachType || h.type || '').toLowerCase() === 'company';
                      return (
                        <tr key={h.id || `${h.linkedinSlug}-${idx}`}>
                          <td>
                            <span className={`type-badge ${isCompany ? 'type-company' : 'type-personal'}`}>
                              {isCompany ? 'Company' : 'Personal'}
                            </span>
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: 'var(--ink)' }}>
                              {h.name || h.linkedinSlug || 'LinkedIn Contact'}
                            </div>
                            {h.profileUrl && (
                              <a
                                href={h.profileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="profile-link"
                              >
                                {h.profileUrl}
                              </a>
                            )}
                          </td>
                          <td style={{ color: 'var(--mute)', fontSize: '12.5px' }}>
                            {h.sentAt ? new Date(h.sentAt).toLocaleString() : '—'}
                          </td>
                          <td>
                            <span className={`status ${statusClass(h.status)}`}>{h.status}</span>
                          </td>
                          <td style={{ color: 'var(--mute)', fontSize: '12.5px' }}>
                            {h.details || h.note || h.action || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">No outreach history records found.</div>
            )}
          </section>
        </div>
      )}

      {/* Connect LinkedIn with Unipile Modal */}
      {connectOpen && (
        <div
          className="hub-modal-backdrop open"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConnectOpen(false);
          }}
        >
          <div className="hub-modal-card" style={{ maxWidth: '460px' }}>
            <div className="hub-modal-header">
              <div className="hub-modal-icon icon-linkedin">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                </svg>
              </div>
              <div>
                <h3 className="hub-modal-title">Connect LinkedIn with Unipile</h3>
              </div>
            </div>

            {connectErr && (
              <div className="alert-error" style={{ marginBottom: '12px' }}>
                {connectErr}
              </div>
            )}

            <form onSubmit={handleConnectSubmit}>
              <div className="hub-form-group">
                <label className="hub-label">Unipile API Key</label>
                <input
                  type="password"
                  className="hub-input"
                  placeholder="Paste your Unipile API key"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  required
                />
              </div>

              <div className="hub-form-group">
                <label className="hub-label">Unipile Base URL</label>
                <input
                  type="url"
                  className="hub-input"
                  value={baseUrlInput}
                  onChange={(e) => setBaseUrlInput(e.target.value)}
                />
                <span className="hub-hint">
                  Use your Unipile DSN endpoint if different from the default.
                </span>
              </div>

              <div className="hub-modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setConnectOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary btn-linkedin"
                  disabled={connecting}
                >
                  {connecting ? 'Connecting…' : 'Continue to Connect'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal && (
        <HubModal
          open
          title={modal.title}
          message={modal.message}
          confirmText={modal.confirmText || 'Confirm'}
          showCancel={modal.showCancel ?? true}
          type={modal.type || 'linkedin'}
          loading={modalBusy}
          onCancel={() => setModal(null)}
          onConfirm={async () => {
            setModalBusy(true);
            try {
              await modal.onConfirm();
            } finally {
              setModalBusy(false);
            }
          }}
        />
      )}
    </>
  );
}
