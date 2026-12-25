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
          sourceName: uploadedFileName || undefined,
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

  // ---- Tailwind classes ----
  const card = 'bg-white border border-[#E3E9E7] rounded-2xl p-6 flex flex-col gap-4';
  const title = 'm-0 text-base font-bold';
  const muted = 'm-0 text-sm text-[#5B6B67]';
  const label = 'block text-[13px] font-semibold mb-1.5';
  const field =
    'box-border rounded-[10px] border border-solid border-[#D5DEDB] bg-white text-sm outline-none focus:border-[#0F766E]';
  const input = `${field} w-full min-h-11 px-3.5`;
  const textarea = `${field} w-full px-3.5 py-3`;
  const delayInput = `${field} w-[68px] min-h-11 px-2`;
  const btn =
    'inline-flex items-center justify-center min-h-11 px-5 rounded-full text-sm font-semibold cursor-pointer no-underline disabled:opacity-50 disabled:cursor-not-allowed';
  const primaryBtn = `${btn} border-0 bg-[#0F766E] text-white`;
  const outlineBtn = `${btn} border border-solid border-[#D5DEDB] bg-white text-[#0F1F1C]`;
  const dangerBtn = 'border-0 bg-transparent p-0 text-[13px] font-semibold text-[#B42318] cursor-pointer';
  const tab = 'border-0 bg-transparent px-0 py-2.5 text-sm cursor-pointer no-underline';
  const segWrap = 'inline-flex self-start flex-wrap bg-[#EEF2F1] rounded-full p-1 gap-1';
  const seg = (on: boolean) =>
    `border-0 rounded-full px-4 py-2 text-[13px] font-semibold cursor-pointer ${
      on ? 'bg-[#0F766E] text-white' : 'bg-transparent text-[#4A5B57]'
    }`;
  const tool = (on = false) =>
    `border-0 rounded px-2 py-1 text-sm cursor-pointer ${on ? 'bg-[#DDF3EE] text-[#0B5F58]' : 'bg-transparent'}`;
  const bar = 'flex items-center justify-between gap-3 rounded-[10px] bg-[#F3F5F4] px-3.5 py-2.5 text-sm';

  return (
    <div className="flex flex-col gap-6 text-[#0F1F1C] font-[Inter,system-ui,sans-serif]">
      <div>
        <h1 className="m-0 text-[28px] font-bold tracking-tight">Send email</h1>
        <p className={muted}>Bulk email through Resend.</p>
      </div>

      <div className="flex gap-6 border-0 border-b border-solid border-[#D5DEDB]">
        <button type="button" className={`${tab} -mb-px border-b-2 border-solid border-[#0F766E] font-semibold text-[#0B5F58]`}>
          Compose
        </button>
        <Link to="/tracking" className={`${tab} font-medium text-[#5B6B67]`}>Email Tracking</Link>
        <Link to="/campaigns" className={`${tab} font-medium text-[#5B6B67]`}>Track Campaign</Link>
      </div>

      <form id="emailForm" onSubmit={handleSubmit}>
<<<<<<< HEAD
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
=======
        <div className="grid grid-cols-1 min-[900px]:grid-cols-[1fr_320px] gap-5 items-start">
          <div className="flex min-w-0 flex-col gap-5">
            {/* Sender */}
            <section id="sec-sender" className={card}>
              <div>
                <h2 className={title}>Sender</h2>
                <p className={muted}>Your Resend credentials and sender identity.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="apiKey" className={label}>Resend API key</label>
                  <div className="relative">
                    <input
                      id="apiKey"
                      type={showApiKey ? 'text' : 'password'}
                      className={`${input} pr-11`}
>>>>>>> 7401aa3 (resolved error in email-campaing)
                      placeholder="re_xxxxxxxxxxxxxxxxx"
                      autoComplete="off"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                    />
                    <button
                      type="button"
<<<<<<< HEAD
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer bg-transparent border-0 p-1 flex items-center justify-center"
=======
                      className="absolute right-3 top-1/2 -translate-y-1/2 flex border-0 bg-transparent p-0 text-[#5B6B67] cursor-pointer"
>>>>>>> 7401aa3 (resolved error in email-campaing)
                      onClick={() => setShowApiKey((v) => !v)}
                      aria-label="Toggle API key visibility"
                    >
                      <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor">
                        <path d="M10 12a2 2 0 100-4 2 2 0 000 4z" />
<<<<<<< HEAD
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
=======
                        <path fillRule="evenodd" clipRule="evenodd" d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z" />
                      </svg>
                    </button>
                  </div>
                  <span className="mt-1 block text-xs text-[#5B6B67]">
                    Used only for this send. Never stored on the server.
                  </span>
                </div>
                <div>
                  <label htmlFor="fromEmail" className={label}>From email</label>
                  <input id="fromEmail" type="email" className={input} placeholder="you@yourdomain.com" value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} />
                </div>
              </div>
              <div>
                <label htmlFor="fromName" className={label}>Display name (optional)</label>
                <input id="fromName" type="text" className={input} placeholder="MettleByte Technologies" value={fromName} onChange={(e) => setFromName(e.target.value)} />
>>>>>>> 7401aa3 (resolved error in email-campaing)
              </div>
            </section>

            {/* Recipients */}
            <section id="sec-recipients" className={card}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className={title}>Recipients</h2>
                  <p className={muted}>Upload a contact sheet or paste email addresses directly.</p>
                </div>
                <div className={segWrap}>
                  <button type="button" className={seg(recipientTab === 'file')} onClick={() => setRecipientTab('file')}>Upload file</button>
                  <button type="button" className={seg(recipientTab === 'manual')} onClick={() => setRecipientTab('manual')}>Manual entry</button>
                </div>
              </div>

              {recipientTab === 'file' ? (
                <div className="flex flex-col gap-3">
                  <label
                    htmlFor="excelFile"
<<<<<<< HEAD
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
=======
                    className={`flex min-h-[130px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed text-center ${
                      isDragOver ? 'border-[#0F766E] bg-[#E6F4F1]' : 'border-[#B8C7C3] bg-[#FAFCFB]'
                    }`}
                    onDragEnter={(e) => { e.preventDefault(); setIsDragOver(true); }}
                    onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
>>>>>>> 7401aa3 (resolved error in email-campaing)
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
<<<<<<< HEAD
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
=======
                    <span className="text-sm"><strong>Click to choose</strong> or drag &amp; drop a file</span>
                    <span className="text-[13px] text-[#5B6B67]">.xlsx, .xls or .csv</span>
>>>>>>> 7401aa3 (resolved error in email-campaing)
                  </label>

                  {uploadedFileName && (
                    <div id="parseResult" className={bar}>
                      <span>{uploadedCount} email(s) found in &ldquo;{uploadedFileName}&rdquo;</span>
                      <button type="button" className={dangerBtn} onClick={removeFile}>Remove file</button>
                    </div>
                  )}

                  {excelTags.length > 0 && (
                    <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto">
                      {excelTags.map((r) => (
                        <span key={r.email} className="rounded-full bg-[#DDF3EE] px-2.5 py-1 text-xs font-semibold text-[#0B5F58]">{r.email}</span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <textarea id="manualEmails" className={textarea} rows={4} placeholder="One email address per line" value={manualText} onChange={(e) => setManualText(e.target.value)} />
                  <div className="mt-2.5 flex items-center justify-between gap-3">
                    <span className="text-xs text-[#5B6B67]">One per line, or comma-separated.</span>
                    <button type="button" className={outlineBtn} onClick={handleAddManual}>Add to list</button>
                  </div>
                </div>
              )}

              {recipients.length > 0 && (
                <div id="recipientSummary" className={bar}>
                  <span>{recipients.length} recipients loaded</span>
                  <button
                    type="button"
                    className={dangerBtn}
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

            {/* Campaign type */}
            <section id="sec-campaign-type" className={card}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className={title}>Campaign type</h2>
                  <p className={muted}>One-time email or automated follow-up sequence.</p>
                </div>
                <div className={segWrap}>
                  <button type="button" className={seg(currentMode === 'one-time')} onClick={() => setCurrentMode('one-time')}>One-time Email</button>
                  <button type="button" className={seg(currentMode === 'sequence')} onClick={() => setCurrentMode('sequence')}>Automated Sequence</button>
                </div>
              </div>

              {currentMode === 'sequence' && (
                <div id="sequence-builder-wrap" className="flex flex-col gap-3.5 border-0 border-t border-solid border-[#E3E9E7] pt-4">
                  <div>
                    <label htmlFor="seq-campaign-name" className={label}>Campaign name</label>
                    <input id="seq-campaign-name" type="text" className={input} placeholder="e.g., December Client Outreach" value={seqName} onChange={(e) => setSeqName(e.target.value)} />
                  </div>

                  <div id="seq-steps-list" className="flex flex-col gap-3.5">
                    {seqSteps.map((step, idx) => (
                      <div key={idx} className="flex flex-col gap-3 rounded-xl border border-solid border-[#E3E9E7] bg-[#FAFCFB] p-4">
                        <div className="flex items-center justify-between">
                          <strong className="text-sm">Email {idx + 1}</strong>
                          {seqSteps.length > 1 && (
                            <button type="button" className={dangerBtn} onClick={() => setSeqSteps((prev) => prev.filter((_, i) => i !== idx))}>Remove</button>
                          )}
                        </div>

                        {idx > 0 && (
                          <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#5B6B67]">
                            <span>Wait</span>
                            {(
                              [
                                ['delayDays', 'days', undefined],
                                ['delayHours', 'hrs', 23],
                                ['delayMinutes', 'mins after previous', 59],
                              ] as const
                            ).map(([key, unit, max]) => (
                              <label key={key} className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={max}
                                  className={delayInput}
                                  value={step[key]}
                                  onChange={(e) =>
                                    setSeqSteps((prev) =>
                                      prev.map((s, i) => (i === idx ? { ...s, [key]: Number(e.target.value) } : s))
                                    )
                                  }
                                />
                                {unit}
                              </label>
                            ))}
                          </div>
                        )}

                        <div>
                          <label className={label}>Subject</label>
                          <input
                            type="text"
                            className={input}
                            placeholder="Follow-up subject"
                            value={step.subject}
                            onChange={(e) =>
                              setSeqSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, subject: e.target.value } : s)))
                            }
                          />
                        </div>
                        <div>
                          <label className={label}>Body</label>
                          <textarea
                            className={textarea}
                            rows={3}
                            placeholder="Write email body..."
                            value={step.body}
                            onChange={(e) =>
                              setSeqSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, body: e.target.value } : s)))
                            }
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    id="seq-add-step-btn"
                    className={`${outlineBtn} self-start`}
                    onClick={() =>
                      setSeqSteps((prev) => [...prev, { subject: '', body: '', delayDays: 2, delayHours: 0, delayMinutes: 0 }])
                    }
                  >
                    + Add email step
                  </button>
                </div>
              )}
            </section>

            {/* Message */}
            {currentMode === 'one-time' && (
              <section id="sec-content" className={card}>
                <div>
                  <h2 className={title}>Message</h2>
                  <p className={muted}>Write your subject line and message body.</p>
                </div>
                <div>
                  <label htmlFor="subject" className={label}>Subject</label>
                  <input id="subject" type="text" className={input} placeholder="Your email subject line" value={subject} onChange={(e) => setSubject(e.target.value)} />
                </div>
                <div>
                  <label className={label}>Body</label>
                  <div className="overflow-hidden rounded-[10px] border border-solid border-[#D5DEDB]">
                    <div className="flex items-center gap-2 border-0 border-b border-solid border-[#D5DEDB] bg-[#F3F5F4] px-3 py-2">
                      <button type="button" className={tool()} title="Bold" onClick={() => execFormat('bold')}><strong>B</strong></button>
                      <button type="button" className={tool()} title="Italic" onClick={() => execFormat('italic')}><em>I</em></button>
                      <button type="button" className={tool()} title="Underline" onClick={() => execFormat('underline')}><u>U</u></button>
                      <button type="button" className={tool()} title="Bullet list" onClick={() => execFormat('insertUnorderedList')}>&bull;</button>
                      <button type="button" className={tool()} title="Insert link" onClick={() => execFormat('createLink')}>🔗</button>
                      <button type="button" className={tool(htmlMode)} title="Toggle HTML source" onClick={toggleHtmlMode}>&lt;/&gt;</button>
                    </div>
                    {!htmlMode ? (
                      <div
                        ref={editorRef}
                        id="bodyEditor"
                        className="min-h-40 p-3.5 text-sm outline-none [&_ul]:list-disc [&_ul]:pl-5 [&_a]:underline empty:before:content-[attr(data-placeholder)] empty:before:text-[#5B6B67]"
                        contentEditable
                        data-placeholder="Write your email message here…"
                        onInput={(e) => setBodyHtml(e.currentTarget.innerHTML)}
                      />
                    ) : (
                      <textarea id="bodySource" className="box-border w-full border-0 p-3.5 text-sm outline-none" rows={9} value={bodyHtml} onChange={(e) => setBodyHtml(e.target.value)} />
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Send results */}
            {results && (
              <section id="resultsPanel" className={card}>
                <div className="flex items-center justify-between">
                  <h2 className={title}>Send results</h2>
                  <button type="button" className={outlineBtn} onClick={() => setResults(null)}>✕ Close</button>
                </div>
                <p id="resultSummary" className={muted}>
                  Sent: {results.sent || results.results?.filter((r) => r.status === 'sent').length || 0} &middot; Failed: {results.failed || results.results?.filter((r) => r.status === 'failed').length || 0}
                  {(results.skipped || results.results?.filter((r) => r.status === 'skipped').length || 0) > 0
                    ? ` · Skipped: ${results.skipped || results.results?.filter((r) => r.status === 'skipped').length || 0}`
                    : ''}
                </p>
                {results.results && results.results.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead className="text-xs text-[#5B6B67]">
                        <tr>
                          <th className="py-2 pr-3">Email</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2">Message</th>
                        </tr>
                      </thead>
                      <tbody>
                        {results.results.map((r, i) => (
                          <tr key={`${r.email}-${i}`} className="border-0 border-t border-solid border-[#EDF1F0]">
                            <td className="py-3 pr-3">{r.email}</td>
                            <td className="py-3 pr-3">
                              <span
                                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                  r.status === 'sent'
                                    ? 'bg-[#DDF3EE] text-[#0B5F58]'
                                    : r.status === 'skipped'
                                      ? 'bg-[#FDF0D0] text-[#7A4B00]'
                                      : 'bg-[#FDE4E4] text-[#B42318]'
                                }`}
                              >
                                {r.status}
                              </span>
                            </td>
                            <td className="py-3 text-[#5B6B67]">{r.error || (r.resendId ? `ID: ${r.resendId}` : 'Sent')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Checklist */}
          <aside id="ready-to-send-card" className={`${card} min-[900px]:sticky min-[900px]:top-6`}>
            <h2 className={title}>Ready to send?</h2>
            <div className="flex flex-col gap-2.5">
              {[
                { num: 1, label: 'Add Resend API key', done: hasApiKey },
                { num: 2, label: 'Set From email', done: hasFromEmail },
                { num: 3, label: 'Load recipients', done: hasRecipients },
                { num: 4, label: 'Select campaign type', done: hasMode },
                { num: 5, label: 'Write subject & message', done: hasMessage },
              ].map((step) => (
                <div key={step.num} className={`flex items-center gap-4 text-sm ${step.done ? 'font-semibold' : 'text-[#5B6B67]'}`}>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${step.done ? 'bg-[#DDF3EE] text-[#0B5F58]' : 'bg-[#FDF0D0] text-[#7A4B00]'}`}>
                    {step.num}
                  </span>
                  <span>{step.label}</span>
                </div>
              ))}
            </div>
            <div className="rounded-xl bg-[#F3F5F4] p-3 text-sm text-[#5B6B67]">
              Free plan: 3,000 emails a month, 100 a day.
            </div>
            {validationMsg && (
              <div id="validationMsg" className="rounded-[10px] bg-[#FDE4E4] p-3 text-sm text-[#B42318]">{validationMsg}</div>
            )}
            <button id="sendBtn" type="submit" className={`${primaryBtn} w-full`} disabled={!allReady || sending}>
              {sending ? 'Sending…' : currentMode === 'sequence' ? 'Start Automated Sequence' : 'Send emails'}
            </button>
          </aside>
        </div>
      </form>

<<<<<<< HEAD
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
=======
      {/* Sequence started modal */}
>>>>>>> 7401aa3 (resolved error in email-campaing)
      {seqSuccessOpen && (
        <div
          id="seq-success-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSeqSuccessOpen(false);
          }}
        >
          <div className={`${card} w-full max-w-md`}>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6F4F1] text-[#0F766E]">✓</div>
              <h3 className={title}>Automated Sequence Started</h3>
            </div>
            <p className={muted}>
              Your automated email sequence &ldquo;{seqName}&rdquo; has been created and scheduled for{' '}
              {recipients.length} recipient(s).
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" className={outlineBtn} onClick={() => setSeqSuccessOpen(false)}>Close</button>
              <Link to="/campaigns" className={primaryBtn}>View in Campaigns →</Link>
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
    </div>
  );
}
