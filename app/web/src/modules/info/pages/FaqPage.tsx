import { useEffect, useState } from 'react';
import { PublicNavbar } from '@/shared/components/PublicNavbar';
import { InfoFooter } from '@/shared/components/PublicFooter';
import { faqApi, type FaqGroup } from '../faq.api';

export function FaqPage() {
  const [categories, setCategories] = useState<FaqGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    faqApi
      .getFaqs()
      .then((res) => {
        if (!active) return;
        const groups = res.categories || (res as unknown as { faqs?: FaqGroup[] }).faqs || [];
        setCategories(groups);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const totalItems = categories.reduce((sum, g) => sum + (g.items?.length || 0), 0);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PublicNavbar active="faq" />

      <main className="hub-page-container" style={{ flex: 1 }}>
        <div className="faq-body">
          <div className="hub-page-header">
            <h1 className="hub-page-title">Frequently Asked Questions</h1>
            <p className="hub-page-subtitle">Everything you need to know about Outreach Hub.</p>
          </div>

          <div className="faq-meta">
            <span className="faq-badge">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              {totalItems || 12} questions answered
            </span>
            <span className="faq-updated">Last updated: November 2026</span>
          </div>

          <div id="faq-container">
            {loading && (
              <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--mute)', fontSize: '14px' }}>
                Loading FAQs...
              </div>
            )}

            {!loading && error && (
              <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--bad)', fontSize: '14px' }}>
                Failed to load FAQs. Please try refreshing the page.
              </div>
            )}

            {!loading && !error && categories.length === 0 && (
              <p style={{ color: 'var(--mute)', fontSize: '14px' }}>No FAQs available yet.</p>
            )}

            {!loading &&
              !error &&
              categories.map((group) => (
                <div key={group.category}>
                  <div className="faq-category">{group.category}</div>
                  {group.items.map((item, idx) => {
                    const key = item.id || `${group.category}-${idx}`;
                    const isOpen = openKey === key;

                    return (
                      <div key={key} className={`faq-item ${isOpen ? 'open' : ''}`}>
                        <button
                          type="button"
                          className="faq-question"
                          aria-expanded={isOpen}
                          onClick={() => setOpenKey(isOpen ? null : key)}
                        >
                          {item.question}
                          <span className="faq-chevron">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M6 9l6 6 6-6" />
                            </svg>
                          </span>
                        </button>
                        <div className="faq-answer">
                          <p>{item.answer}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
          </div>

          <div className="faq-contact-box">
            <div className="faq-contact-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                <polyline points="22,6 12,13 2,6" />
              </svg>
            </div>
            <div>
              <p className="faq-contact-title">Still have questions?</p>
              <p className="faq-contact-text">
                Can&apos;t find what you&apos;re looking for? Reach out to us at{' '}
                <a href="mailto:contact@mettlebyte.com">contact@mettlebyte.com</a> and we&apos;ll get back to you.
              </p>
            </div>
          </div>
        </div>
      </main>

      <InfoFooter />
    </div>
  );
}
