import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { createCampaign } from '@/modules/campaigns/campaigns.api';
import { HubModal } from '@/shared/components/HubModal';
import { parseExcelFile, sendBulkEmails, type SendBulkEmailResponse } from '../email.api';

interface RecipientItem {
  email: string;
  source: 'excel' | 'manual';
}

interface SequenceStepDraft {
  subject: string;
  body: string;
  delayDays: number;
  delayHours: number;
  delayMinutes: number;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function EmailSenderPage() {
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [fromEmail, setFromEmail] = useState('');
  const [fromName, setFromName] = useState('');

  const [recipientTab, setRecipientTab] = useState<'file' | 'manual'>('file');
  const [recipients, setRecipients] = useState<RecipientItem[]>([]);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedCount, setUploadedCount] = useState(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const [manualText, setManualText] = useState('');

  const [currentMode, setCurrentMode] = useState<'' | 'one-time' | 'sequence'>('');
  const [subject, setSubject] = useState('');
  const [htmlMode, setHtmlMode] = useState(false);
  const [bodyHtml, setBodyHtml] = useState('');
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sequence builder state
  const [seqName, setSeqName] = useState('');
  const [seqSteps, setSeqSteps] = useState<SequenceStepDraft[]>([
    { subject: '', body: '', delayDays: 0, delayHours: 0, delayMinutes: 0 },
    { subject: '', body: '', delayDays: 2, delayHours: 0, delayMinutes: 0 },
  ]);

  const [sending, setSending] = useState(false);
  const [validationMsg, setValidationMsg] = useState<string | null>(null);
  const [results, setResults] = useState<SendBulkEmailResponse | null>(null);
  const [seqSuccessOpen, setSeqSuccessOpen] = useState(false);
  const [alertModal, setAlertModal] = useState<{ title: string; message: string } | null>(null);

  const mergeRecipients = (newEmails: string[], source: 'excel' | 'manual') => {
    setRecipients((prev) => {
      const seen = new Set(prev.map((r) => r.email));
      const next = [...prev];
      for (const raw of newEmails) {
        const clean = raw.trim().toLowerCase();
        if (clean && EMAIL_REGEX.test(clean) && !seen.has(clean)) {
          seen.add(clean);
          next.push({ email: clean, source });
        }
      }
      return next;
    });
  };

  const processFile = async (file: File) => {
    try {
      const data = await parseExcelFile(file);
      setUploadedFileName(file.name);
      setUploadedCount(data.count || data.emails.length);
      setRecipients((prev) => {
        const manualOnly = prev.filter((r) => r.source !== 'excel');
        const seen = new Set(manualOnly.map((r) => r.email));
        const combined = [...manualOnly];
        for (const e of data.emails || []) {
          const clean = e.trim().toLowerCase();
          if (clean && !seen.has(clean)) {
            seen.add(clean);
            combined.push({ email: clean, source: 'excel' });
          }
        }
        return combined;
      });
    } catch (err) {
      setAlertModal({
        title: 'File parse error',
        message: err instanceof Error ? err.message : 'Failed to parse file.',
      });
    }
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const removeFile = () => {
    setUploadedFileName(null);
    setUploadedCount(0);
    setRecipients((prev) => prev.filter((r) => r.source !== 'excel'));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAddManual = () => {
    const parsed = manualText
      .split(/[\n,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => EMAIL_REGEX.test(s));

    if (parsed.length === 0) {
      setAlertModal({
        title: 'No valid emails',
        message: 'No valid email addresses found. Please enter one per line or comma-separated.',
      });
      return;
    }
    mergeRecipients(parsed, 'manual');
    setManualText('');
  };

  const toggleHtmlMode = () => {
    if (!htmlMode) {
      setBodyHtml(editorRef.current?.innerHTML || bodyHtml);
      setHtmlMode(true);
    } else {
      setHtmlMode(false);
      setTimeout(() => {
        if (editorRef.current) {
          editorRef.current.innerHTML = bodyHtml;
        }
      }, 0);
    }
  };

  const execFormat = (cmd: string) => {
    if (htmlMode) return;
    if (cmd === 'createLink') {
      const url = window.prompt('Enter link URL:', 'https://');
      if (url) document.execCommand('createLink', false, url);
    } else {
      document.execCommand(cmd, false);
    }
    if (editorRef.current) {
      setBodyHtml(editorRef.current.innerHTML);
    }
  };

  // Checklist conditions
  const hasApiKey = apiKey.trim().length > 0;
  const hasFromEmail = EMAIL_REGEX.test(fromEmail.trim());
  const hasRecipients = recipients.length > 0;
  const hasMode = currentMode === 'one-time' || currentMode === 'sequence';
  const currentBody = htmlMode ? bodyHtml : editorRef.current?.innerHTML ?? bodyHtml;
  const bodyPlainText = currentBody.replace(/<[^>]*>/g, '').trim();
  const hasMessage =
    currentMode === 'one-time'
      ? subject.trim().length > 0 && bodyPlainText.length > 0
      : currentMode === 'sequence'
        ? seqName.trim().length > 0 &&
        seqSteps.every((s) => s.subject.trim().length > 0 && s.body.trim().length > 0)
        : false;

  const allReady = hasApiKey && hasFromEmail && hasRecipients && hasMode && hasMessage;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationMsg(null);
    if (!allReady) {
      setValidationMsg('Please complete all checklist steps before sending.');
      return;
    }

    setSending(true);
    try {
      if (currentMode === 'sequence') {
        await createCampaign({
          name: seqName.trim(),
          type: 'sequence',
          apiKey: apiKey.trim(),
          fromEmail: fromEmail.trim(),
          displayName: fromName.trim() || undefined,
          steps: seqSteps.map((s) => ({
            subject: s.subject.trim(),
            body: s.body.trim(),
            delayDays: Number(s.delayDays) || 0,
            delayHours: Number(s.delayHours) || 0,
            delayMinutes: Number(s.delayMinutes) || 0,
          })),
          contacts: recipients.map((r) => ({ email: r.email })),
        });
        setSeqSuccessOpen(true);
      } else {
        const res = await sendBulkEmails({
          apiKey: apiKey.trim(),
          fromEmail: fromEmail.trim(),
          fromName: fromName.trim() || undefined,
          subject: subject.trim(),
          body: currentBody,
          recipients: recipients.map((r) => r.email),
          sourceName: uploadedFileName || undefined,
        });
        setResults(res);
      }
    } catch (err) {
      setValidationMsg(err instanceof Error ? err.message : 'Failed to send.');
    } finally {
      setSending(false);
    }
  };

  const excelTags = recipients.filter((r) => r.source === 'excel');

  return (
    <>
      <div className="hub-page-header">
        <h1 className="hub-page-title">Send email</h1>
        <p className="hub-page-subtitle">Bulk email through Resend.</p>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="hub-tabs">
        <button type="button" className="hub-tab-btn active tab-email">
          Compose
        </button>
        <Link to="/tracking" className="hub-tab-btn tab-email">
          Email Tracking
        </Link>
        <Link to="/campaigns" className="hub-tab-btn tab-email">
          Track Campaign
        </Link>
      </div>

      <form id="emailForm" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start">
          {/* Left Column */}
          <div>
            {/* Card 1: Sender */}
            <section id="sec-sender" className="hub-card">
              <div className="hub-card-header">
                <h2 className="hub-card-title">Sender</h2>
                <p className="hub-card-subtitle">
                  Your Resend credentials and sender identity.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div className="hub-form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="apiKey" className="hub-label">
                    Resend API key
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="apiKey"
                      type={showApiKey ? 'text' : 'password'}
                      className="hub-input pr-10"
                      placeholder="re_xxxxxxxxxxxxxxxxx"
                      autoComplete="off"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                    />
                    <button
                      type="button"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer bg-transparent border-0 p-1 flex items-center justify-center"
                      onClick={() => setShowApiKey((v) => !v)}
                      aria-label="Toggle API key visibility"
                    >
                      <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor">
                        <path d="M10 12a2 2 0 100-4 2 2 0 000 4z" />
                        <path
                          fillRule="evenodd"
                          d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z"
                          clipRule="evenodd"
                        />
                      </svg>
                    </button>
                  </div>
                  <span className="hub-hint">
                    Used only for this send. Never stored on the server.
                  </span>
                </div>

                <div className="hub-form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="fromEmail" className="hub-label">
                    From email
                  </label>
                  <input
                    id="fromEmail"
                    type="email"
                    className="hub-input"
                    placeholder="you@yourdomain.com"
                    value={fromEmail}
                    onChange={(e) => setFromEmail(e.target.value)}
                  />
                </div>
              </div>

              <div className="hub-form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="fromName" className="hub-label">
                  Display name
                </label>
                <input
                  id="fromName"
                  type="text"
                  className="hub-input"
                  placeholder="MettleByte Technologies"
                  value={fromName}
                  onChange={(e) => setFromName(e.target.value)}
                />
              </div>
            </section>

            {/* Card 2: Recipients */}
            <section id="sec-recipients" className="hub-card">
              <div className="hub-card-header">
                <h2 className="hub-card-title">Recipients</h2>
                <p className="hub-card-subtitle">
                  Upload a contact sheet or paste email addresses directly.
                </p>
              </div>

              <div className="hub-tabs" style={{ marginBottom: '16px', gap: '16px' }}>
                <button
                  type="button"
                  className={`hub-tab-btn tab-email ${recipientTab === 'file' ? 'active' : ''}`}
                  style={{ fontSize: '13.5px', padding: '6px 0' }}
                  onClick={() => setRecipientTab('file')}
                >
                  Upload file
                </button>
                <button
                  type="button"
                  className={`hub-tab-btn tab-email ${recipientTab === 'manual' ? 'active' : ''}`}
                  style={{ fontSize: '13.5px', padding: '6px 0' }}
                  onClick={() => setRecipientTab('manual')}
                >
                  Manual entry
                </button>
              </div>

              {recipientTab === 'file' ? (
                <div>
                  <label
                    htmlFor="excelFile"
                    className={`flex flex-col items-center justify-center w-full rounded-xl border-2 border-dashed px-6 py-8 text-center cursor-pointer transition-all ${isDragOver
                        ? 'border-primary bg-primary/10'
                        : 'border-primary/40 bg-primary/5 hover:border-primary hover:bg-primary/10'
                      }`}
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
                      id="excelFile"
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void processFile(file);
                      }}
                    />
                    <div className="w-11 h-11 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-3">
                      <svg
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="17 8 12 3 7 8" />
                        <line x1="12" y1="3" x2="12" y2="15" />
                      </svg>
                    </div>
                    <span className="text-sm text-slate-700">
                      <span className="font-semibold text-primary">Click to choose</span> or drag
                      &amp; drop a file
                    </span>
                    <span className="text-xs text-slate-500 mt-1">
                      Supports .xlsx, .xls, or .csv
                    </span>
                  </label>

                  {uploadedFileName && (
                    <div id="parseResult" className="parse-bar">
                      <span>
                        {uploadedCount} email(s) found in &ldquo;{uploadedFileName}&rdquo;
                      </span>
                      <button type="button" className="btn-text-danger" onClick={removeFile}>
                        Remove file
                      </button>
                    </div>
                  )}

                  {excelTags.length > 0 && (
                    <div className="email-tags">
                      {excelTags.map((r) => (
                        <span key={r.email} className="email-tag">
                          {r.email}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <textarea
                    id="manualEmails"
                    className="hub-textarea"
                    rows={4}
                    placeholder="One email address per line"
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px', gap: '12px' }}>
                    <span className="hub-hint" style={{ margin: 0 }}>
                      One per line, or comma-separated.
                    </span>
                    <button type="button" className="btn-secondary" onClick={handleAddManual}>
                      Add to list
                    </button>
                  </div>
                </div>
              )}

              {recipients.length > 0 && (
                <div id="recipientSummary" className="recipient-summary-bar">
                  <span>{recipients.length} recipients loaded</span>
                  <button
                    type="button"
                    className="btn-text-danger"
                    onClick={() => {
                      setRecipients([]);
                      setUploadedFileName(null);
                      setUploadedCount(0);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                  >
                    Clear all
                  </button>
                </div>
              )}
            </section>

            {/* Card 3: Campaign Type */}
            <section id="sec-campaign-type" className="hub-card">
              <div className="hub-card-header">
                <h2 className="hub-card-title">Campaign type</h2>
                <p className="hub-card-subtitle">
                  Send a single one-time email or build a multi-step automated follow-up sequence.
                </p>
              </div>

              <div
                style={{
                  display: 'inline-flex',
                  background: '#f1f5f9',
                  padding: '4px',
                  borderRadius: '10px',
                  gap: '4px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setCurrentMode('one-time')}
                  style={{
                    border: 'none',
                    borderRadius: '8px',
                    padding: '8px 18px',
                    fontSize: '13.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    background: currentMode === 'one-time' ? 'var(--brand)' : 'transparent',
                    color: currentMode === 'one-time' ? '#ffffff' : 'var(--mute)',
                  }}
                >
                  One-time Email
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentMode('sequence')}
                  style={{
                    border: 'none',
                    borderRadius: '8px',
                    padding: '8px 18px',
                    fontSize: '13.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    background: currentMode === 'sequence' ? 'var(--brand)' : 'transparent',
                    color: currentMode === 'sequence' ? '#ffffff' : 'var(--mute)',
                  }}
                >
                  Automated Sequence
                </button>
              </div>

              {currentMode === 'sequence' && (
                <div id="sequence-builder-wrap" style={{ marginTop: '20px', borderTop: '1px solid var(--line)', paddingTop: '18px' }}>
                  <div className="hub-form-group">
                    <label htmlFor="seq-campaign-name" className="hub-label">
                      Campaign name
                    </label>
                    <input
                      id="seq-campaign-name"
                      type="text"
                      className="hub-input"
                      placeholder="e.g., December Client Outreach"
                      value={seqName}
                      onChange={(e) => setSeqName(e.target.value)}
                    />
                  </div>

                  <p className="hub-hint" style={{ marginBottom: '14px' }}>
                    Personalization variables: <code>{'{{first_name}}'}</code>,{' '}
                    <code>{'{{last_name}}'}</code>, <code>{'{{email}}'}</code>,{' '}
                    <code>{'{{company_name}}'}</code>
                  </p>

                  <div id="seq-steps-list" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {seqSteps.map((step, idx) => (
                      <div
                        key={idx}
                        style={{
                          border: '1px solid var(--line)',
                          borderRadius: '12px',
                          padding: '16px',
                          background: 'var(--bg)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                          <strong style={{ fontSize: '14px' }}>Email {idx + 1}</strong>
                          {seqSteps.length > 1 && (
                            <button
                              type="button"
                              className="btn-text-danger"
                              onClick={() =>
                                setSeqSteps((prev) => prev.filter((_, i) => i !== idx))
                              }
                            >
                              Remove
                            </button>
                          )}
                        </div>

                        {idx > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '12px', fontSize: '13px' }}>
                            <span style={{ color: 'var(--mute)' }}>Wait</span>
                            <input
                              type="number"
                              min={0}
                              className="hub-input"
                              style={{ width: '68px', padding: '6px 8px' }}
                              value={step.delayDays}
                              onChange={(e) =>
                                setSeqSteps((prev) =>
                                  prev.map((s, i) =>
                                    i === idx ? { ...s, delayDays: Number(e.target.value) } : s
                                  )
                                )
                              }
                            />
                            <span>days</span>
                            <input
                              type="number"
                              min={0}
                              max={23}
                              className="hub-input"
                              style={{ width: '68px', padding: '6px 8px' }}
                              value={step.delayHours}
                              onChange={(e) =>
                                setSeqSteps((prev) =>
                                  prev.map((s, i) =>
                                    i === idx ? { ...s, delayHours: Number(e.target.value) } : s
                                  )
                                )
                              }
                            />
                            <span>hrs</span>
                            <input
                              type="number"
                              min={0}
                              max={59}
                              className="hub-input"
                              style={{ width: '68px', padding: '6px 8px' }}
                              value={step.delayMinutes}
                              onChange={(e) =>
                                setSeqSteps((prev) =>
                                  prev.map((s, i) =>
                                    i === idx ? { ...s, delayMinutes: Number(e.target.value) } : s
                                  )
                                )
                              }
                            />
                            <span>mins after previous</span>
                          </div>
                        )}

                        <div className="hub-form-group" style={{ marginBottom: '10px' }}>
                          <label className="hub-label">Subject</label>
                          <input
                            type="text"
                            className="hub-input"
                            placeholder="Follow-up subject"
                            value={step.subject}
                            onChange={(e) =>
                              setSeqSteps((prev) =>
                                prev.map((s, i) =>
                                  i === idx ? { ...s, subject: e.target.value } : s
                                )
                              )
                            }
                          />
                        </div>

                        <div className="hub-form-group" style={{ marginBottom: 0 }}>
                          <label className="hub-label">Body</label>
                          <textarea
                            className="hub-textarea"
                            rows={3}
                            placeholder="Write email body..."
                            value={step.body}
                            onChange={(e) =>
                              setSeqSteps((prev) =>
                                prev.map((s, i) =>
                                  i === idx ? { ...s, body: e.target.value } : s
                                )
                              )
                            }
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    id="seq-add-step-btn"
                    className="btn-secondary"
                    style={{ marginTop: '14px' }}
                    onClick={() =>
                      setSeqSteps((prev) => [
                        ...prev,
                        { subject: '', body: '', delayDays: 2, delayHours: 0, delayMinutes: 0 },
                      ])
                    }
                  >
                    + Add email step
                  </button>
                </div>
              )}
            </section>

            {/* Card 4: Message (only shown in One-time Email mode) */}
            {currentMode === 'one-time' && (
              <section id="sec-content" className="hub-card">
                <div className="hub-card-header">
                  <h2 className="hub-card-title">Message</h2>
                  <p className="hub-card-subtitle">
                    Write your subject line and message body.
                  </p>
                </div>

                <div className="hub-form-group">
                  <label htmlFor="subject" className="hub-label">
                    Subject
                  </label>
                  <input
                    id="subject"
                    type="text"
                    className="hub-input"
                    placeholder="Your email subject line"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </div>

                <div className="hub-form-group" style={{ marginBottom: 0 }}>
                  <label className="hub-label">Body</label>
                  <div className="rich-editor-wrapper">
                    <div className="rich-editor-toolbar">
                      <button
                        type="button"
                        className="toolbar-btn"
                        title="Bold"
                        onClick={() => execFormat('bold')}
                      >
                        <strong>B</strong>
                      </button>
                      <button
                        type="button"
                        className="toolbar-btn"
                        title="Italic"
                        onClick={() => execFormat('italic')}
                      >
                        <em>I</em>
                      </button>
                      <button
                        type="button"
                        className="toolbar-btn"
                        title="Underline"
                        onClick={() => execFormat('underline')}
                      >
                        <u>U</u>
                      </button>
                      <span className="toolbar-divider" />
                      <button
                        type="button"
                        className="toolbar-btn"
                        title="Bullet list"
                        onClick={() => execFormat('insertUnorderedList')}
                      >
                        &bull;
                      </button>
                      <button
                        type="button"
                        className="toolbar-btn"
                        title="Insert link"
                        onClick={() => execFormat('createLink')}
                      >
                        🔗
                      </button>
                      <span className="toolbar-divider" />
                      <button
                        type="button"
                        className={`toolbar-btn ${htmlMode ? 'active' : ''}`}
                        title="Toggle HTML source"
                        onClick={toggleHtmlMode}
                      >
                        &lt;/&gt;
                      </button>
                    </div>

                    {!htmlMode ? (
                      <div
                        ref={editorRef}
                        id="bodyEditor"
                        className="rich-editor-content"
                        contentEditable
                        data-placeholder="Write your email message here…"
                        onInput={(e) => setBodyHtml(e.currentTarget.innerHTML)}
                      />
                    ) : (
                      <textarea
                        id="bodySource"
                        className="hub-textarea"
                        rows={9}
                        style={{ border: 'none', borderRadius: 0 }}
                        value={bodyHtml}
                        onChange={(e) => setBodyHtml(e.target.value)}
                      />
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* Right Sticky Checklist Card */}
          <aside id="ready-to-send-card" className="hub-card" style={{ position: 'sticky', top: '24px' }}>
            <h2 className="hub-card-title" style={{ marginBottom: '14px' }}>
              Ready to send?
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px' }}>
              {[
                { num: 1, label: 'Add Resend API key', done: hasApiKey },
                { num: 2, label: 'Set From email', done: hasFromEmail },
                { num: 3, label: 'Load recipients', done: hasRecipients },
                { num: 4, label: 'Select campaign type', done: hasMode },
                { num: 5, label: 'Write subject & message', done: hasMessage },
              ].map((step) => (
                <div
                  key={step.num}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    fontSize: '13.5px',
                    color: step.done ? 'var(--ink)' : 'var(--mute)',
                    fontWeight: step.done ? 600 : 400,
                  }}
                >
                  <span
                    style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '12px',
                      fontWeight: 700,
                      flexShrink: 0,
                      background: step.done ? '#e6f4f0' : '#fef3c7',
                      color: step.done ? '#0f766e' : '#b45309',
                    }}
                  >
                    {step.num}
                  </span>
                  <span>{step.label}</span>
                </div>
              ))}
            </div>

            {validationMsg && (
              <div id="validationMsg" className="alert-error" style={{ marginBottom: '12px' }}>
                {validationMsg}
              </div>
            )}

            <button
              id="sendBtn"
              type="submit"
              className="btn-primary btn-email"
              style={{ width: '100%' }}
              disabled={!allReady || sending}
            >
              {sending
                ? 'Sending…'
                : currentMode === 'sequence'
                  ? 'Start Automated Sequence'
                  : 'Send emails'}
            </button>
          </aside>
        </div>
      </form>

      {/* Send Results Panel */}
      {results && (
        <section id="resultsPanel" className="hub-card results-panel">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h2 className="hub-card-title" style={{ margin: 0 }}>
              Send results
            </h2>
            <button type="button" className="btn-secondary" onClick={() => setResults(null)}>
              ✕ Close
            </button>
          </div>
          <p id="resultSummary" style={{ margin: '0 0 14px', fontSize: '14px', color: 'var(--mute)' }}>
            Sent: {results.sent ?? 0} &middot; Failed: {results.failed ?? 0}
            {results.skipped ? ` · Skipped: ${results.skipped}` : ''}
          </p>
          {results.results && results.results.length > 0 && (
            <div className="hub-table-wrap">
              <table className="hub-table">
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Status</th>
                    <th>Message</th>
                  </tr>
                </thead>
                <tbody>
                  {results.results.map((r, i) => (
                    <tr key={`${r.email}-${i}`}>
                      <td>{r.email}</td>
                      <td>
                        <span
                          className={`badge ${r.status === 'sent'
                              ? 'opened'
                              : r.status === 'skipped'
                                ? 'pending'
                                : 'complained'
                            }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td style={{ color: 'var(--mute)' }}>
                        {r.error || (r.resendId ? `ID: ${r.resendId}` : 'Sent')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Sequence Started Success Modal */}
      {seqSuccessOpen && (
        <div
          id="seq-success-modal"
          className="hub-modal-backdrop open"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSeqSuccessOpen(false);
          }}
        >
          <div className="hub-modal-card">
            <div className="hub-modal-header">
              <div className="hub-modal-icon icon-email">✓</div>
              <div>
                <h3 className="hub-modal-title">Automated Sequence Started</h3>
              </div>
            </div>
            <p className="hub-modal-message">
              Your automated email sequence &ldquo;{seqName}&rdquo; has been created and scheduled for{' '}
              {recipients.length} recipient(s).
            </p>
            <div className="hub-modal-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSeqSuccessOpen(false)}
              >
                Close
              </button>
              <Link
                to="/campaigns"
                className="btn-primary btn-email"
                style={{ textDecoration: 'none' }}
              >
                View in Campaigns →
              </Link>
            </div>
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
          type="email"
          onConfirm={() => setAlertModal(null)}
          onCancel={() => setAlertModal(null)}
        />
      )}
    </>
  );
}
