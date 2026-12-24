import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  completeOnboardingStep,
  dismissOnboarding,
  getOnboardingStatus,
  resetOnboardingGuide,
  type GuideProgress,
  type OnboardingGuideName,
} from '../onboarding.api';

interface LightboxState {
  url: string;
  alt: string;
  title: string;
}

export function OnboardingPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTrackParam = searchParams.get('track');
  const initialTrack: OnboardingGuideName | null =
    initialTrackParam === 'linkedin' || initialTrackParam === 'email' ? initialTrackParam : null;
  const initialStepParam = Number(searchParams.get('step') || '0');

  const [view, setView] = useState<'chooser' | 'workspace'>(initialTrack ? 'workspace' : 'chooser');
  const [activeTrack, setActiveTrack] = useState<OnboardingGuideName>(initialTrack || 'linkedin');
  const [activeStep, setActiveStep] = useState<number>(
    initialStepParam >= 1 ? initialStepParam : 1
  );
  const [linkedinRoute, setLinkedinRoute] = useState<'sheet' | 'search'>('sheet');
  const [emailRoute, setEmailRoute] = useState<'sheet' | 'manual'>('sheet');
  const [guides, setGuides] = useState<{ linkedin?: GuideProgress; email?: GuideProgress }>({});
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  useEffect(() => {
    document.body.classList.add('onb-body');
    return () => {
      document.body.classList.remove('onb-body');
    };
  }, []);

  useEffect(() => {
    let active = true;
    getOnboardingStatus(initialTrack || undefined)
      .then((res) => {
        if (!active || !res?.guides) return;
        setGuides(res.guides);
        if (initialTrack && initialStepParam < 1) {
          const g = res.guides[initialTrack];
          if (g && g.activeStep >= 1) {
            setActiveStep(g.activeStep);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialTrack, initialStepParam]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const chooseTrack = (track: OnboardingGuideName) => {
    setActiveTrack(track);
    setView('workspace');
    const g = guides[track];
    const nextStep = g?.activeStep && g.activeStep >= 1 ? g.activeStep : 1;
    setActiveStep(nextStep);
    setSearchParams({ track });
  };

  const backToChooser = () => {
    setView('chooser');
    setSearchParams({});
  };

  const handleSkip = async () => {
    try {
      await dismissOnboarding();
    } catch {
      // navigate home regardless
    }
    navigate('/home');
  };

  const handleMarkDone = async (guide: OnboardingGuideName, stepKey: string, stepNum: number) => {
    try {
      const res = await completeOnboardingStep(guide, stepKey);
      if (res?.guides) {
        setGuides(res.guides);
      }
    } catch {
      // optimistic fallback
      setGuides((prev) => {
        const cur = prev[guide];
        if (!cur) return prev;
        const steps = { ...cur.steps, [stepKey]: true };
        const completedCount = Object.values(steps).filter(Boolean).length;
        return {
          ...prev,
          [guide]: {
            ...cur,
            steps,
            completedCount,
            isComplete: completedCount >= cur.totalCount,
          },
        };
      });
    }
    const maxSteps = guide === 'linkedin' ? 4 : 6;
    if (stepNum < maxSteps) {
      setActiveStep(stepNum + 1);
    }
  };

  const handleReset = async (guide: OnboardingGuideName) => {
    try {
      const res = await resetOnboardingGuide(guide);
      if (res?.guides) {
        setGuides(res.guides);
      }
      setActiveStep(1);
    } catch {
      // ignore
    }
  };

  const liGuide = guides.linkedin;
  const emGuide = guides.email;
  const liCompleted = liGuide?.completedCount ?? 0;
  const emCompleted = emGuide?.completedCount ?? 0;

  const currentGuide = activeTrack === 'linkedin' ? liGuide : emGuide;
  const totalCount = activeTrack === 'linkedin' ? 4 : 6;
  const completedCount = currentGuide?.completedCount ?? 0;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const isTrackComplete = completedCount >= totalCount;

  const isStepDone = (guide: OnboardingGuideName, key: string) => {
    return Boolean(guides[guide]?.steps?.[key]);
  };

  const webhookEndpointUrl = `${window.location.origin}/api/webhook`;
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(window.location.origin);

  const renderScreenshotShots = (
    tabName: string,
    shots: Array<{ url: string; alt: string }>
  ) => (
    <>
      {shots.map((shot) => (
        <div
          key={shot.url}
          className="pv-shot-frame"
          title="Click to zoom screenshot"
          onClick={() =>
            setLightbox({
              url: shot.url,
              alt: shot.alt,
              title: shots.length > 1 ? `${tabName} · ${shot.alt}` : tabName,
            })
          }
        >
          <img className="pv-shot-img" src={shot.url} alt={shot.alt} />
        </div>
      ))}
    </>
  );

  const renderPreviewContent = () => {
    if (activeTrack === 'linkedin') {
      if (activeStep === 1) {
        return {
          tabName: 'Connection setup',
          body: (
            <>
              {renderScreenshotShots('Connection setup', [
                { url: '/images/onboarding/linkedin-step1-connect.png', alt: 'Click Connect LinkedIn button screen' },
                { url: '/images/onboarding/linkedin-step1-apikey.png', alt: 'Paste Unipile API Key popup modal' },
              ])}
              <div className="pv-info-box" style={{ marginTop: '12px', marginBottom: '12px' }}>
                <strong>Unipile Free Trial vs. Paid Plan</strong>
                <p>7-day free trial includes full API access (1 trial connection per LinkedIn profile). Paid plans remove trial blocks.</p>
              </div>
              <Link
                to="/linkedin?tab=tab-queue&onb_guide=linkedin&onb_step=1&onb_label=Connect%20your%20LinkedIn%20account"
                className="pv-primary-btn"
              >
                Open Connection Setup →
              </Link>
            </>
          ),
        };
      }
      if (activeStep === 2 && linkedinRoute === 'sheet') {
        return {
          tabName: 'Queue and automation',
          body: (
            <>
              {renderScreenshotShots('Queue and automation', [
                { url: '/images/onboarding/linkedin-step2-sheet.png', alt: 'Import LinkedIn CSV or XLSX lead sheet screenshot' },
              ])}
              <div style={{ marginTop: '12px', fontSize: '12px', color: 'var(--mute)', marginBottom: '10px' }}>
                Imported leads appear in your Active Queue.
              </div>
              <Link
                to="/linkedin?tab=tab-queue&onb_guide=linkedin&onb_step=2&onb_label=Import%20your%20leads"
                className="pv-primary-btn"
              >
                Go to Import Sheet →
              </Link>
            </>
          ),
        };
      }
      if (activeStep === 2 && linkedinRoute === 'search') {
        return {
          tabName: 'Get lead from LinkedIn',
          body: (
            <>
              {renderScreenshotShots('Get lead from LinkedIn', [
                { url: '/images/onboarding/linkedin-step2-search-url.jpg', alt: 'Copy search URL from LinkedIn' },
                { url: '/images/onboarding/linkedin-step2-search.png', alt: 'Paste URL in Get lead from LinkedIn tab' },
              ])}
              <div style={{ marginTop: '12px', fontSize: '12px', color: 'var(--mute)', marginBottom: '10px' }}>
                Select leads and click Add selected to queue.
              </div>
              <Link
                to="/lead-finder?tab=tab-linkedin&onb_guide=linkedin&onb_step=2&onb_label=Find%20leads%20on%20LinkedIn"
                className="pv-primary-btn"
              >
                Open LinkedIn Lead Search →
              </Link>
            </>
          ),
        };
      }
      if (activeStep === 3) {
        return {
          tabName: 'Queue and automation',
          body: (
            <>
              {renderScreenshotShots('Queue and automation', [
                { url: '/images/onboarding/linkedin-step3-queue.jpg', alt: 'LinkedIn Active Queue and Automation controls screenshot' },
              ])}
              <div className="pv-info-box" style={{ marginTop: '12px', marginBottom: '12px' }}>
                <strong>Free vs. Paid Request Limits</strong>
                <p>
                  <strong>Unipile Free Trial &amp; Paid:</strong> Full API access. <strong>LinkedIn Free:</strong> ~15/day safe cap.{' '}
                  <strong>LinkedIn Paid / Sales Nav:</strong> Up to 80–100/day (~200/week), safely paced by Outreach Hub.
                </p>
              </div>
              <Link
                to="/linkedin?tab=tab-queue&onb_guide=linkedin&onb_step=3&onb_label=Run%20your%20queue"
                className="pv-primary-btn"
              >
                Open Active Queue →
              </Link>
            </>
          ),
        };
      }
      return {
        tabName: 'Outreach history',
        body: (
          <>
            {renderScreenshotShots('Outreach history', [
              { url: '/images/onboarding/linkedin-step4-history.jpg', alt: 'LinkedIn Outreach history table screenshot' },
            ])}
            <div style={{ marginTop: '12px' }}>
              <Link
                to="/linkedin?tab=tab-history&onb_guide=linkedin&onb_step=4&onb_label=Track%20your%20outreach"
                className="pv-primary-btn"
              >
                Open Outreach History →
              </Link>
            </div>
          </>
        ),
      };
    }

    // Email Sender previews
    if (activeStep === 1) {
      return {
        tabName: 'Send email · Sender',
        body: (
          <>
            <div className="pv-header-row">
              <div className="pv-icon-title">
                <div className="pv-mail-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                    <polyline points="22,6 12,13 2,6" />
                  </svg>
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '14.5px', color: 'var(--ink)' }}>Sender</div>
                  <div style={{ fontSize: '12px', color: 'var(--mute)' }}>Bulk email through Resend</div>
                </div>
              </div>
              <span className="pv-pill-status mail">Resend API</span>
            </div>

            <img
              src="/images/onboarding/email-step1.png"
              alt="Send email Sender setup"
              style={{ width: '100%', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', cursor: 'zoom-in' }}
              onClick={() => setLightbox({ url: '/images/onboarding/email-step1.png', alt: 'Send email Sender setup', title: 'Send email · Sender' })}
            />

            <div className="pv-info-box" style={{ marginBottom: '12px' }}>
              <strong>Security note</strong>
              <p>Your Resend API key is used only when dispatching emails and is never stored on disk or in your database.</p>
            </div>

            <Link
              to="/email?onb_guide=email&onb_step=1&onb_total=6&onb_label=Configure%20your%20Resend%20API%20key#sec-sender"
              className="pv-primary-btn mail-btn"
            >
              Open Sender Setup →
            </Link>
          </>
        ),
      };
    }

    if (activeStep === 2) {
      const isDomDone = isStepDone('email', 'domain');
      return {
        tabName: 'Resend · Domains',
        body: (
          <>
            <div className="pv-header-row" style={{ marginBottom: '12px' }}>
              <div className="pv-icon-title">
                <div className="pv-mail-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="2" y1="12" x2="22" y2="12" />
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                  </svg>
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '14.5px', color: 'var(--ink)' }}>mail.yourdomain.com</div>
                  <div style={{ fontSize: '12px', color: 'var(--mute)' }}>Required to send to external recipients</div>
                </div>
              </div>
              <span className={`pv-pill-status ${isDomDone ? 'connected' : 'mail'}`}>
                {isDomDone ? 'Verified' : 'DNS Pending'}
              </span>
            </div>

            <img
              src="/images/onboarding/email-step2.png"
              alt="Resend domain DNS records"
              style={{ width: '100%', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', cursor: 'zoom-in' }}
              onClick={() => setLightbox({ url: '/images/onboarding/email-step2.png', alt: 'Resend domain DNS records', title: 'Resend · Domains' })}
            />

            <div className="pv-info-box" style={{ marginBottom: '12px' }}>
              <span className="pv-pill-status connected">Verified</span>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <a
                href="https://resend.com/domains"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
                style={{ flex: 1, textAlign: 'center', fontSize: '12.5px', padding: '9px 10px', borderRadius: '999px', textDecoration: 'none' }}
              >
                Open Resend Domains ↗
              </a>
              <Link
                to="/email?onb_guide=email&onb_step=2&onb_total=6&onb_label=Enter%20verified%20From%20email#sec-sender"
                className="pv-primary-btn mail-btn"
                style={{ flex: 1, fontSize: '12.5px', padding: '9px 10px' }}
              >
                Use From Email →
              </Link>
            </div>
          </>
        ),
      };
    }

    if (activeStep === 3) {
      return {
        tabName: 'Resend · Webhooks',
        body: (
          <>
            <img
              src="/images/onboarding/email-step3.png"
              alt="Resend Add webhook modal"
              style={{ width: '100%', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', cursor: 'zoom-in' }}
              onClick={() => setLightbox({ url: '/images/onboarding/email-step3.png', alt: 'Resend Add webhook modal', title: 'Resend · Webhooks' })}
            />
            <label className="pv-label">Your Webhook Endpoint URL</label>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', alignItems: 'stretch' }}>
              <div
                className="pv-input-mock"
                style={{
                  margin: 0,
                  flex: 1,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontFamily: 'monospace',
                  fontSize: '12px',
                  color: 'var(--ink)',
                }}
              >
                {webhookEndpointUrl}
              </div>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: '12px', padding: '0 12px', borderRadius: '10px', whiteSpace: 'nowrap' }}
                onClick={() => {
                  navigator.clipboard?.writeText(webhookEndpointUrl).then(() => {
                    setCopiedWebhook(true);
                    setTimeout(() => setCopiedWebhook(false), 1800);
                  });
                }}
              >
                {copiedWebhook ? 'Copied!' : 'Copy URL'}
              </button>
            </div>

            <div className="pv-info-box" style={{ marginBottom: '12px' }}>
              <strong>{isLocalhost ? 'Local URL note (localhost detected)' : 'Ready to paste in Resend'}</strong>
              <p>
                {isLocalhost
                  ? 'Users on your deployed HTTPS site just copy-paste that HTTPS URL directly (no ngrok needed). For local dev testing only, use ngrok http 3000.'
                  : 'Paste this live HTTPS URL directly into Resend → Webhooks. No ngrok or extra setup is needed.'}
              </p>
            </div>

            <label className="pv-label">Events to subscribe in Resend</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '16px' }}>
              <span className="pv-pill-status mail">email.sent</span>
              <span className="pv-pill-status mail">email.delivered</span>
              <span className="pv-pill-status mail">email.opened</span>
              <span className="pv-pill-status mail">email.clicked</span>
              <span className="pv-pill-status mail">email.complained</span>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <a
                href="https://resend.com/webhooks"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
                style={{ flex: 1, textAlign: 'center', fontSize: '12.5px', padding: '9px 10px', borderRadius: '999px', textDecoration: 'none' }}
              >
                Open Resend Webhooks ↗
              </a>
              <Link
                to="/tracking?onb_guide=email&onb_step=3&onb_total=6&onb_label=Verify%20Resend%20webhook%20tracking"
                className="pv-primary-btn mail-btn"
                style={{ flex: 1, fontSize: '12.5px', padding: '9px 10px' }}
              >
                Open Tracking →
              </Link>
            </div>
          </>
        ),
      };
    }

    if (activeStep === 4 && emailRoute === 'sheet') {
      return {
        tabName: 'Send email · Recipients',
        body: (
          <>
            <img
              src="/images/onboarding/email-step4-sheet.png"
              alt="Send email Recipients upload"
              style={{ width: '100%', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', cursor: 'zoom-in' }}
              onClick={() => setLightbox({ url: '/images/onboarding/email-step4-sheet.png', alt: 'Send email Recipients upload', title: 'Send email · Recipients' })}
            />
            <Link
              to="/email?onb_guide=email&onb_step=4&onb_total=6&onb_label=Load%20your%20recipients#sec-recipients"
              className="pv-primary-btn mail-btn"
            >
              Upload Recipients →
            </Link>
          </>
        ),
      };
    }

    if (activeStep === 4 && emailRoute === 'manual') {
      return {
        tabName: 'Send email · Manual Entry',
        body: (
          <>
            <img
              src="/images/onboarding/email-step4.png"
              alt="Send email manual recipients"
              style={{ width: '100%', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', cursor: 'zoom-in' }}
              onClick={() => setLightbox({ url: '/images/onboarding/email-step4.png', alt: 'Send email manual recipients', title: 'Send email · Manual Entry' })}
            />
            <Link
              to="/email?onb_guide=email&onb_step=4&onb_total=6&onb_label=Load%20your%20recipients#sec-recipients"
              className="pv-primary-btn mail-btn"
            >
              Add Recipients Manually →
            </Link>
          </>
        ),
      };
    }

    if (activeStep === 5) {
      return {
        tabName: 'Send email · Compose',
        body: (
          <>
            <img
              src="/images/onboarding/email-step5.png"
              alt="Send email compose message"
              style={{ width: '100%', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', cursor: 'zoom-in' }}
              onClick={() => setLightbox({ url: '/images/onboarding/email-step5.png', alt: 'Send email compose message', title: 'Send email · Compose' })}
            />
            <Link
              to="/email?onb_guide=email&onb_step=5&onb_total=6&onb_label=Compose%20%26%20send%20emails#sec-content"
              className="pv-primary-btn mail-btn"
            >
              Open Message Composer →
            </Link>
          </>
        ),
      };
    }

    return {
      tabName: 'Email Tracking',
      body: (
        <>
          <img
            src="/images/onboarding/email-step6.png"
            alt="Email Tracking dashboard"
            style={{ width: '100%', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', cursor: 'zoom-in' }}
            onClick={() => setLightbox({ url: '/images/onboarding/email-step6.png', alt: 'Email Tracking dashboard', title: 'Email Tracking' })}
          />
          <Link
            to="/tracking?onb_guide=email&onb_step=6&onb_total=6&onb_label=Track%20opens%2C%20clicks%20%26%20delivery"
            className="pv-primary-btn mail-btn"
          >
            Open Email Tracking →
          </Link>
        </>
      ),
    };
  };

  const preview = renderPreviewContent();

  return (
    <div className="onb-shell">
      {view === 'chooser' ? (
        <section id="onb-chooser-view">
          <div className="onb-chooser-hero">
            <span className="onb-eyebrow">Outreach Hub · Getting Started</span>
            <h1 className="onb-chooser-title">Choose what you want to set up</h1>
            <p className="onb-chooser-sub">
              Pick either LinkedIn Automation or Email Sender to launch its interactive walkthrough. Real progress is detected automatically as you use the app.
            </p>
          </div>

          <div className="onb-option-grid">
            {/* Option 1: LinkedIn Automation */}
            <article className="onb-option-card linkedin-opt">
              <div>
                <div className="onb-opt-top">
                  <div className="onb-opt-icon li" aria-hidden="true">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
                      <rect x="2" y="9" width="4" height="12" />
                      <circle cx="4" cy="4" r="2" />
                    </svg>
                  </div>
                  <span id="opt-badge-linkedin" className={`onb-opt-meta ${liCompleted >= 4 ? 'done' : ''}`}>
                    {liCompleted >= 4 ? '✓ 4 of 4 complete' : liCompleted > 0 ? `${liCompleted} of 4 complete` : '4 steps · ~5 mins'}
                  </span>
                </div>

                <h2 className="onb-opt-title">LinkedIn Automation</h2>
                <p className="onb-opt-desc">
                  Connect your LinkedIn account via Unipile, collect or upload leads, run safe daily outreach queues, and track acceptance.
                </p>

                <ul className="onb-opt-list">
                  <li><span className="onb-opt-bullet">1</span>Connect LinkedIn with your Unipile API key</li>
                  <li><span className="onb-opt-bullet">2</span>Import a CSV/XLSX sheet or find leads from LinkedIn search</li>
                  <li><span className="onb-opt-bullet">3</span>Send manually or start paced queue automation</li>
                  <li><span className="onb-opt-bullet">4</span>Track invites &amp; sync outreach history</li>
                </ul>
              </div>

              <button type="button" className="onb-start-btn li" onClick={() => chooseTrack('linkedin')}>
                <span>
                  {liCompleted >= 4
                    ? 'Review LinkedIn Onboarding →'
                    : liCompleted > 0
                      ? 'Resume LinkedIn Onboarding →'
                      : 'Start LinkedIn Onboarding →'}
                </span>
              </button>
            </article>

            {/* Option 2: Email Sender */}
            <article className="onb-option-card email-opt">
              <div>
                <div className="onb-opt-top">
                  <div className="onb-opt-icon mail" aria-hidden="true">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                      <polyline points="22,6 12,13 2,6" />
                    </svg>
                  </div>
                  <span id="opt-badge-email" className={`onb-opt-meta ${emCompleted >= 6 ? 'done' : ''}`}>
                    {emCompleted >= 6 ? '✓ 6 of 6 complete' : emCompleted > 0 ? `${emCompleted} of 6 complete` : '6 steps · ~5 mins'}
                  </span>
                </div>

                <h2 className="onb-opt-title">Email Sender</h2>
                <p className="onb-opt-desc">
                  Verify your domain and webhook in Resend, upload recipient lists, compose rich HTML emails, and monitor opens &amp; clicks.
                </p>

                <ul className="onb-opt-list">
                  <li><span className="onb-opt-bullet">1</span>Add your Resend API key in Sender setup</li>
                  <li><span className="onb-opt-bullet">2</span>Verify your domain in Resend to send to any email</li>
                  <li><span className="onb-opt-bullet">3</span>Configure your Resend webhook for live tracking</li>
                  <li><span className="onb-opt-bullet">4</span>Load recipients, compose &amp; send, and track results</li>
                </ul>
              </div>

              <button type="button" className="onb-start-btn mail" onClick={() => chooseTrack('email')}>
                <span>
                  {emCompleted >= 6
                    ? 'Review Email Onboarding →'
                    : emCompleted > 0
                      ? 'Resume Email Onboarding →'
                      : 'Start Email Onboarding →'}
                </span>
              </button>
            </article>
          </div>

          <div className="onb-chooser-footer">
            <button type="button" className="onb-skip-btn" onClick={handleSkip}>
              Skip for now
            </button>
            <span>You can resume anytime from the top bar.</span>
          </div>
        </section>
      ) : (
        <section id="onb-workspace-view" data-track={activeTrack}>
          <div className="onb-top-controls">
            <div className="onb-top-left">
              <button type="button" className="onb-back-btn" onClick={backToChooser}>
                <span>← Choose another guide</span>
              </button>
              <button type="button" className="onb-skip-btn" onClick={handleSkip}>
                Skip for now
              </button>
            </div>

            <div className="onb-track-tabs" role="tablist" aria-label="Onboarding tracks">
              <button
                type="button"
                className={`onb-track-pill ${activeTrack === 'linkedin' ? 'active' : ''}`}
                onClick={() => chooseTrack('linkedin')}
              >
                LinkedIn Automation
              </button>
              <button
                type="button"
                className={`onb-track-pill ${activeTrack === 'email' ? 'active' : ''}`}
                onClick={() => chooseTrack('email')}
              >
                Email Sender
              </button>
            </div>
          </div>

          <div className="onb-progress-wrap">
            <div className="onb-progress-meta">
              <span className="onb-progress-label">Your progress</span>
              <span className="onb-progress-count">
                {completedCount} of {totalCount} complete
              </span>
            </div>
            <div className="onb-progress-track">
              <div className="onb-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

          <div className="onb-split">
            <div className="onb-steps-col">
              {activeTrack === 'linkedin' ? (
                <div id="track-steps-linkedin">
                  {/* LinkedIn Step 1 */}
                  <article className={`onb-card ${activeStep === 1 ? 'active' : ''} ${isStepDone('linkedin', 'connect') ? 'done' : ''}`}>
                    <div className="onb-card-head" onClick={() => setActiveStep(1)}>
                      <div className="onb-num-badge">{isStepDone('linkedin', 'connect') ? '✓' : '1'}</div>
                      <div className="onb-head-main">
                        <div className="onb-head-title-row">
                          <h2 className="onb-card-title">Connect your LinkedIn account</h2>
                          <span className="onb-step-status-pill">✓ Done</span>
                        </div>
                        <p className="onb-card-desc">Link LinkedIn through Unipile so Outreach Hub can send requests safely on your behalf.</p>
                      </div>
                    </div>
                    <div className="onb-card-body">
                      <ol className="onb-substeps">
                        <li><span className="onb-sub-circle">1</span>Create a Unipile account (7-day free trial includes full API access for 1 LinkedIn trial connection; a paid plan is needed if a profile already used its trial or for multiple ongoing accounts).</li>
                        <li><span className="onb-sub-circle">2</span>Copy your Unipile API key from your Unipile dashboard.</li>
                        <li><span className="onb-sub-circle">3</span>Click <strong>Connect LinkedIn</strong> in Outreach Hub and enter your API key.</li>
                        <li><span className="onb-sub-circle">4</span>Complete the login wizard; Outreach Hub fetches your Account ID automatically.</li>
                      </ol>
                      <div className="onb-card-actions">
                        <Link to="/linkedin?tab=tab-queue&onb_guide=linkedin&onb_step=1&onb_label=Connect%20your%20LinkedIn%20account" className="onb-open-btn">
                          Open Connection setup →
                        </Link>
                        <button type="button" className="onb-done-btn" onClick={() => handleMarkDone('linkedin', 'connect', 1)}>
                          Mark done
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* LinkedIn Step 2 */}
                  <article className={`onb-card ${activeStep === 2 ? 'active' : ''} ${isStepDone('linkedin', 'leads') ? 'done' : ''}`} style={{ marginTop: '14px' }}>
                    <div className="onb-card-head" onClick={() => setActiveStep(2)}>
                      <div className="onb-num-badge">{isStepDone('linkedin', 'leads') ? '✓' : '2'}</div>
                      <div className="onb-head-main">
                        <div className="onb-head-title-row">
                          <h2 className="onb-card-title">Add your leads</h2>
                          <span className="onb-step-status-pill">✓ Done</span>
                        </div>
                        <p className="onb-card-desc">Pick the route that fits: upload a sheet you already have, or collect new profiles from LinkedIn.</p>
                      </div>
                    </div>
                    <div className="onb-card-body">
                      <div className="onb-route-grid">
                        <button type="button" className={`onb-route-btn ${linkedinRoute === 'sheet' ? 'selected' : ''}`} onClick={() => setLinkedinRoute('sheet')}>
                          <span className="onb-route-title">I already have leads</span>
                          <span className="onb-route-sub">Upload a CSV or XLSX sheet</span>
                        </button>
                        <button type="button" className={`onb-route-btn ${linkedinRoute === 'search' ? 'selected' : ''}`} onClick={() => setLinkedinRoute('search')}>
                          <span className="onb-route-title">I need to find leads</span>
                          <span className="onb-route-sub">Collect them from LinkedIn search</span>
                        </button>
                      </div>

                      {linkedinRoute === 'sheet' ? (
                        <ol className="onb-substeps">
                          <li><span className="onb-sub-circle">1</span>Prepare a CSV or XLSX lead sheet</li>
                          <li><span className="onb-sub-circle">2</span>Click the upload area and select your file</li>
                          <li><span className="onb-sub-circle">3</span>Write your message in the Direct Message field</li>
                          <li><span className="onb-sub-circle">4</span>Click Import Profiles; leads land in the Active Queue</li>
                        </ol>
                      ) : (
                        <ol className="onb-substeps">
                          <li><span className="onb-sub-circle">1</span>Open LinkedIn and search for People, Posts, Companies, or Jobs</li>
                          <li><span className="onb-sub-circle">2</span>Copy the LinkedIn search URL and paste it in Get lead from LinkedIn</li>
                          <li><span className="onb-sub-circle">3</span>Select search type &amp; max leads, then click Find leads</li>
                          <li><span className="onb-sub-circle">4</span>Review discovered leads and click Add selected to queue</li>
                        </ol>
                      )}

                      <div className="onb-card-actions">
                        <Link
                          to={
                            linkedinRoute === 'sheet'
                              ? '/linkedin?tab=tab-queue&onb_guide=linkedin&onb_step=2&onb_label=Import%20your%20leads'
                              : '/lead-finder?tab=tab-linkedin&onb_guide=linkedin&onb_step=2&onb_label=Find%20leads%20on%20LinkedIn'
                          }
                          className="onb-open-btn"
                        >
                          {linkedinRoute === 'sheet' ? 'Open Queue and automation →' : 'Open LinkedIn Lead Search →'}
                        </Link>
                        <button type="button" className="onb-done-btn" onClick={() => handleMarkDone('linkedin', 'leads', 2)}>
                          Mark done
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* LinkedIn Step 3 */}
                  <article className={`onb-card ${activeStep === 3 ? 'active' : ''} ${isStepDone('linkedin', 'send') ? 'done' : ''}`} style={{ marginTop: '14px' }}>
                    <div className="onb-card-head" onClick={() => setActiveStep(3)}>
                      <div className="onb-num-badge">{isStepDone('linkedin', 'send') ? '✓' : '3'}</div>
                      <div className="onb-head-main">
                        <div className="onb-head-title-row">
                          <h2 className="onb-card-title">Run your queue</h2>
                          <span className="onb-step-status-pill">✓ Done</span>
                        </div>
                        <p className="onb-card-desc">Review leads in the Active Queue, then send requests one by one or let automation handle them.</p>
                      </div>
                    </div>
                    <div className="onb-card-body">
                      <ol className="onb-substeps">
                        <li><span className="onb-sub-circle">1</span>Open the <strong>Queue and automation</strong> tab and review your pending leads.</li>
                        <li><span className="onb-sub-circle">2</span><strong>One-by-one manual send:</strong> Each manual <strong>Send request</strong> waits a <strong>5-minute</strong> cooldown before the next request can be sent.</li>
                        <li><span className="onb-sub-circle">3</span><strong>Automated queue:</strong> Sends automatically with <strong>6–12 min</strong> delays (9:00 AM – 7:00 PM) and a safe app cap of <strong>15 requests/day</strong>.</li>
                        <li><span className="onb-sub-circle">4</span><strong>Unipile &amp; LinkedIn limits:</strong> Unipile Free Trial &amp; Paid plans both give full API access (no artificial Unipile daily cap), while LinkedIn itself allows ~<strong>15/day</strong> safely on free LinkedIn (~100–150/wk without notes) vs. up to <strong>80–100/day</strong> (~200/wk) on Paid / Sales Navigator.</li>
                      </ol>
                      <div className="onb-card-actions">
                        <Link to="/linkedin?tab=tab-queue&onb_guide=linkedin&onb_step=3&onb_label=Run%20your%20queue" className="onb-open-btn">
                          Open Queue and automation →
                        </Link>
                        <button type="button" className="onb-done-btn" onClick={() => handleMarkDone('linkedin', 'send', 3)}>
                          Mark done
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* LinkedIn Step 4 */}
                  <article className={`onb-card ${activeStep === 4 ? 'active' : ''} ${isStepDone('linkedin', 'history') ? 'done' : ''}`} style={{ marginTop: '14px' }}>
                    <div className="onb-card-head" onClick={() => setActiveStep(4)}>
                      <div className="onb-num-badge">{isStepDone('linkedin', 'history') ? '✓' : '4'}</div>
                      <div className="onb-head-main">
                        <div className="onb-head-title-row">
                          <h2 className="onb-card-title">Track your outreach</h2>
                          <span className="onb-step-status-pill">✓ Done</span>
                        </div>
                        <p className="onb-card-desc">See every request and message you have sent, and refresh statuses whenever you like.</p>
                      </div>
                    </div>
                    <div className="onb-card-body">
                      <ol className="onb-substeps">
                        <li><span className="onb-sub-circle">1</span>Open the Outreach history tab</li>
                        <li><span className="onb-sub-circle">2</span>View all previously sent connection requests and messages</li>
                        <li><span className="onb-sub-circle">3</span>Search by name, URL, or slug and filter by type &amp; status</li>
                        <li><span className="onb-sub-circle">4</span>Click Sync statuses to refresh accepted invites and read receipts</li>
                      </ol>
                      <div className="onb-card-actions">
                        <Link to="/linkedin?tab=tab-history&onb_guide=linkedin&onb_step=4&onb_label=Track%20your%20outreach" className="onb-open-btn">
                          Open Outreach history →
                        </Link>
                        <button type="button" className="onb-done-btn" onClick={() => handleMarkDone('linkedin', 'history', 4)}>
                          Mark done
                        </button>
                      </div>
                    </div>
                  </article>
                </div>
              ) : (
                <div id="track-steps-email">
                  {/* Email Step 1 */}
                  <article className={`onb-card ${activeStep === 1 ? 'active' : ''} ${isStepDone('email', 'sender') ? 'done' : ''}`}>
                    <div className="onb-card-head" onClick={() => setActiveStep(1)}>
                      <div className="onb-num-badge">{isStepDone('email', 'sender') ? '✓' : '1'}</div>
                      <div className="onb-head-main">
                        <div className="onb-head-title-row">
                          <h2 className="onb-card-title">Configure your Resend API key</h2>
                          <span className="onb-step-status-pill">✓ Done</span>
                        </div>
                        <p className="onb-card-desc">Add your Resend API key and display details so Outreach Hub can dispatch your campaigns.</p>
                      </div>
                    </div>
                    <div className="onb-card-body">
                      <ol className="onb-substeps">
                        <li><span className="onb-sub-circle">1</span>Create a Resend account and generate an API key (re_...)</li>
                        <li><span className="onb-sub-circle">2</span>Paste your Resend API key in the Sender card (never stored server-side)</li>
                        <li><span className="onb-sub-circle">3</span>Enter your From email (use onboarding@resend.dev only for self-testing)</li>
                        <li><span className="onb-sub-circle">4</span>Add your Display name so recipients recognize your brand</li>
                      </ol>
                      <div className="onb-card-actions">
                        <Link to="/email?onb_guide=email&onb_step=1&onb_total=6&onb_label=Configure%20your%20Resend%20API%20key#sec-sender" className="onb-open-btn">
                          Open Sender Setup →
                        </Link>
                        <button type="button" className="onb-done-btn" onClick={() => handleMarkDone('email', 'sender', 1)}>
                          Mark done
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* Email Step 2 */}
                  <article className={`onb-card ${activeStep === 2 ? 'active' : ''} ${isStepDone('email', 'domain') ? 'done' : ''}`} style={{ marginTop: '14px' }}>
                    <div className="onb-card-head" onClick={() => setActiveStep(2)}>
                      <div className="onb-num-badge">{isStepDone('email', 'domain') ? '✓' : '2'}</div>
                      <div className="onb-head-main">
                        <div className="onb-head-title-row">
                          <h2 className="onb-card-title">Verify your domain in Resend</h2>
                          <span className="onb-step-status-pill">✓ Done</span>
                        </div>
                        <p className="onb-card-desc">Resend requires a verified domain before allowing emails to external recipient addresses.</p>
                      </div>
                    </div>
                    <div className="onb-card-body">
                      <ol className="onb-substeps">
                        <li><span className="onb-sub-circle">1</span>Go to <strong>Resend Dashboard → Domains</strong> and click <strong>Add Domain</strong>.</li>
                        <li><span className="onb-sub-circle">2</span>Copy the <strong>DKIM</strong> and <strong>SPF</strong> DNS records generated by Resend.</li>
                        <li><span className="onb-sub-circle">3</span>Add those DNS records in your domain provider (Cloudflare, GoDaddy, Namecheap) and verify.</li>
                        <li><span className="onb-sub-circle">4</span>Once Verified, use an address on that domain (e.g. <code>you@yourdomain.com</code>) as your From email.</li>
                      </ol>
                      <div className="onb-card-actions">
                        <Link to="/email?onb_guide=email&onb_step=2&onb_total=6&onb_label=Enter%20verified%20From%20email#sec-sender" className="onb-open-btn">
                          Set verified From email →
                        </Link>
                        <button type="button" className="onb-done-btn" onClick={() => handleMarkDone('email', 'domain', 2)}>
                          Mark done
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* Email Step 3 */}
                  <article className={`onb-card ${activeStep === 3 ? 'active' : ''} ${isStepDone('email', 'webhook') ? 'done' : ''}`} style={{ marginTop: '14px' }}>
                    <div className="onb-card-head" onClick={() => setActiveStep(3)}>
                      <div className="onb-num-badge">{isStepDone('email', 'webhook') ? '✓' : '3'}</div>
                      <div className="onb-head-main">
                        <div className="onb-head-title-row">
                          <h2 className="onb-card-title">Set up Resend webhook for tracking</h2>
                          <span className="onb-step-status-pill">✓ Done</span>
                        </div>
                        <p className="onb-card-desc">Connect Resend webhooks to Outreach Hub so Delivered, Opened, Clicked, and Complained events sync live.</p>
                      </div>
                    </div>
                    <div className="onb-card-body">
                      <ol className="onb-substeps">
                        <li><span className="onb-sub-circle">1</span>Open <strong>Resend Dashboard → Webhooks</strong> in your Resend account and click <strong>Add Webhook</strong>.</li>
                        <li><span className="onb-sub-circle">2</span>Set the Endpoint URL to your deployed HTTPS URL: <code>/api/webhook</code> (no ngrok is needed once deployed).</li>
                        <li><span className="onb-sub-circle">3</span>Enable events: <strong>email.sent</strong>, <strong>email.delivered</strong>, <strong>email.opened</strong>, <strong>email.clicked</strong>, and <strong>email.complained</strong>.</li>
                        <li><span className="onb-sub-circle">4</span>Save the webhook so Resend sends tracking events automatically (use <code>ngrok http 3000</code> only when testing on localhost).</li>
                      </ol>
                      <div className="onb-card-actions">
                        <Link to="/tracking?onb_guide=email&onb_step=3&onb_total=6&onb_label=Verify%20Resend%20webhook%20tracking" className="onb-open-btn">
                          Open Tracking dashboard →
                        </Link>
                        <button type="button" className="onb-done-btn" onClick={() => handleMarkDone('email', 'webhook', 3)}>
                          Mark done
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* Email Step 4 */}
                  <article className={`onb-card ${activeStep === 4 ? 'active' : ''} ${isStepDone('email', 'recipients') ? 'done' : ''}`} style={{ marginTop: '14px' }}>
                    <div className="onb-card-head" onClick={() => setActiveStep(4)}>
                      <div className="onb-num-badge">{isStepDone('email', 'recipients') ? '✓' : '4'}</div>
                      <div className="onb-head-main">
                        <div className="onb-head-title-row">
                          <h2 className="onb-card-title">Load your recipients</h2>
                          <span className="onb-step-status-pill">✓ Done</span>
                        </div>
                        <p className="onb-card-desc">Upload an Excel/CSV contact sheet or paste recipient email addresses directly.</p>
                      </div>
                    </div>
                    <div className="onb-card-body">
                      <div className="onb-route-grid">
                        <button type="button" className={`onb-route-btn ${emailRoute === 'sheet' ? 'selected' : ''}`} onClick={() => setEmailRoute('sheet')}>
                          <span className="onb-route-title">Upload spreadsheet</span>
                          <span className="onb-route-sub">Excel (.xlsx, .xls) or CSV</span>
                        </button>
                        <button type="button" className={`onb-route-btn ${emailRoute === 'manual' ? 'selected' : ''}`} onClick={() => setEmailRoute('manual')}>
                          <span className="onb-route-title">Manual entry</span>
                          <span className="onb-route-sub">Paste addresses one per line</span>
                        </button>
                      </div>

                      {emailRoute === 'sheet' ? (
                        <ol className="onb-substeps">
                          <li><span className="onb-sub-circle">1</span>Prepare a CSV or Excel sheet containing recipient email addresses</li>
                          <li><span className="onb-sub-circle">2</span>Drag &amp; drop or pick the file in the Upload file dropzone</li>
                          <li><span className="onb-sub-circle">3</span>Review the extracted email tags parsed automatically</li>
                          <li><span className="onb-sub-circle">4</span>Verify your loaded recipient count in the summary bar</li>
                        </ol>
                      ) : (
                        <ol className="onb-substeps">
                          <li><span className="onb-sub-circle">1</span>Click the Manual entry sub-tab under Recipients</li>
                          <li><span className="onb-sub-circle">2</span>Paste email addresses one per line or comma-separated</li>
                          <li><span className="onb-sub-circle">3</span>Click Add to list to validate and queue addresses</li>
                          <li><span className="onb-sub-circle">4</span>Check total recipients loaded before composing</li>
                        </ol>
                      )}

                      <div className="onb-card-actions">
                        <Link to="/email?onb_guide=email&onb_step=4&onb_total=6&onb_label=Load%20your%20recipients#sec-recipients" className="onb-open-btn">
                          Open Recipients →
                        </Link>
                        <button type="button" className="onb-done-btn" onClick={() => handleMarkDone('email', 'recipients', 4)}>
                          Mark done
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* Email Step 5 */}
                  <article className={`onb-card ${activeStep === 5 ? 'active' : ''} ${isStepDone('email', 'compose') ? 'done' : ''}`} style={{ marginTop: '14px' }}>
                    <div className="onb-card-head" onClick={() => setActiveStep(5)}>
                      <div className="onb-num-badge">{isStepDone('email', 'compose') ? '✓' : '5'}</div>
                      <div className="onb-head-main">
                        <div className="onb-head-title-row">
                          <h2 className="onb-card-title">Compose &amp; send emails</h2>
                          <span className="onb-step-status-pill">✓ Done</span>
                        </div>
                        <p className="onb-card-desc">Write your subject and formatted body, toggle HTML source if needed, and launch your send.</p>
                      </div>
                    </div>
                    <div className="onb-card-body">
                      <ol className="onb-substeps">
                        <li><span className="onb-sub-circle">1</span>Enter a clear Subject line in the Message card</li>
                        <li><span className="onb-sub-circle">2</span>Style your email using Bold, Italic, Lists, Links, or &lt;/&gt; HTML mode</li>
                        <li><span className="onb-sub-circle">3</span>Click Send emails to dispatch your bulk campaign via Resend</li>
                        <li><span className="onb-sub-circle">4</span>Inspect live delivery confirmation in the Send results table</li>
                      </ol>
                      <div className="onb-card-actions">
                        <Link to="/email?onb_guide=email&onb_step=5&onb_total=6&onb_label=Compose%20%26%20send%20emails#sec-content" className="onb-open-btn">
                          Open Compose →
                        </Link>
                        <button type="button" className="onb-done-btn" onClick={() => handleMarkDone('email', 'compose', 5)}>
                          Mark done
                        </button>
                      </div>
                    </div>
                  </article>

                  {/* Email Step 6 */}
                  <article className={`onb-card ${activeStep === 6 ? 'active' : ''} ${isStepDone('email', 'tracking') ? 'done' : ''}`} style={{ marginTop: '14px' }}>
                    <div className="onb-card-head" onClick={() => setActiveStep(6)}>
                      <div className="onb-num-badge">{isStepDone('email', 'tracking') ? '✓' : '6'}</div>
                      <div className="onb-head-main">
                        <div className="onb-head-title-row">
                          <h2 className="onb-card-title">Track opens, clicks &amp; delivery</h2>
                          <span className="onb-step-status-pill">✓ Done</span>
                        </div>
                        <p className="onb-card-desc">Monitor real-time campaign stats, filter sent emails, and inspect engagement webhook events.</p>
                      </div>
                    </div>
                    <div className="onb-card-body">
                      <ol className="onb-substeps">
                        <li><span className="onb-sub-circle">1</span>Switch to the Tracking tab inside Send email</li>
                        <li><span className="onb-sub-circle">2</span>Review Total sent, Delivered, Opened, Clicked, and Complained metrics</li>
                        <li><span className="onb-sub-circle">3</span>Filter by status or inspect individual recipient event timelines</li>
                        <li><span className="onb-sub-circle">4</span>Click Refresh anytime to load new webhook tracking updates</li>
                      </ol>
                      <div className="onb-card-actions">
                        <Link to="/tracking?onb_guide=email&onb_step=6&onb_total=6&onb_label=Track%20opens%2C%20clicks%20%26%20delivery" className="onb-open-btn">
                          Open Email Tracking →
                        </Link>
                        <button type="button" className="onb-done-btn" onClick={() => handleMarkDone('email', 'tracking', 6)}>
                          Mark done
                        </button>
                      </div>
                    </div>
                  </article>
                </div>
              )}

              {isTrackComplete && (
                <div className="onb-complete-banner show">
                  <div>
                    <h3 style={{ margin: '0 0 2px', fontSize: '15px', fontWeight: 700, color: 'var(--ink)' }}>
                      You&apos;re all set!
                    </h3>
                    <p style={{ margin: 0, fontSize: '13px', color: 'var(--mute)' }}>
                      {activeTrack === 'linkedin'
                        ? 'Your LinkedIn Automation workspace is ready.'
                        : 'Your Email Sender workspace is ready.'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <button type="button" className="btn-secondary" onClick={() => handleReset(activeTrack)}>
                      Reset
                    </button>
                    <Link
                      to={activeTrack === 'linkedin' ? '/linkedin' : '/email'}
                      className={`btn-primary ${activeTrack === 'linkedin' ? 'btn-linkedin' : 'btn-email'}`}
                      style={{ borderRadius: '999px', textDecoration: 'none' }}
                    >
                      {activeTrack === 'linkedin' ? 'Go to LinkedIn Workspace →' : 'Go to Send Email →'}
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Sticky Live Preview */}
            <aside className="onb-preview-card">
              <div className="onb-preview-bar">
                <div className="onb-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <span className="onb-preview-tab">{preview.tabName}</span>
                <span />
              </div>
              <div className="onb-preview-body">{preview.body}</div>
            </aside>
          </div>
        </section>
      )}

      {/* Screenshot Zoom Lightbox */}
      {lightbox && (
        <div
          id="onb-shot-lightbox"
          className="onb-lightbox open"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightbox(null);
          }}
        >
          <div className="onb-lightbox-inner">
            <div className="onb-lightbox-top">
              <span className="onb-lightbox-title">{lightbox.title}</span>
              <button
                type="button"
                id="onb-lightbox-close"
                className="onb-lightbox-close"
                onClick={() => setLightbox(null)}
              >
                Close ✕
              </button>
            </div>
            <img id="onb-lightbox-img" src={lightbox.url} alt={lightbox.alt} />
          </div>
        </div>
      )}
    </div>
  );
}
