import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getTrackingEmails,
  getTrackingStats,
  type TrackedEmailRow,
  type TrackingStatsResponse,
} from '../tracking.api';

interface ExtendedTrackedRow extends TrackedEmailRow {
  delivered?: boolean;
  opened?: boolean;
  opened_at?: string | null;
  clicked?: boolean;
  clicked_at?: string | null;
  complained?: boolean;
  lead_status?: string | null;
}

export function TrackingPage() {
  const [stats, setStats] = useState<TrackingStatsResponse | null>(null);
  const [rows, setRows] = useState<ExtendedTrackedRow[]>([]);
  const [filter, setFilter] = useState<string>('all');

  const loadAll = useCallback(async () => {
    try {
      const [statsRes, emailsRes] = await Promise.all([
        getTrackingStats(),
        getTrackingEmails(),
      ]);
      setStats(statsRes);
      setRows((emailsRes.rows || []) as ExtendedTrackedRow[]);
    } catch {
      // ignore transient polling errors
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const timer = setInterval(() => {
      void loadAll();
    }, 10000);
    return () => clearInterval(timer);
  }, [loadAll]);

  const normalizedRows = useMemo(() => {
    return rows.map((r) => {
      const status = (r.status || '').toLowerCase();
      const delivered =
        r.delivered ??
        (status === 'delivered' || status === 'opened' || status === 'clicked');
      const opened =
        r.opened ??
        (Number(r.opens_count || 0) > 0 || status === 'opened' || status === 'clicked');
      const clicked =
        r.clicked ?? (Number(r.clicks_count || 0) > 0 || status === 'clicked');
      const complained = r.complained ?? status === 'complained';
      return {
        ...r,
        delivered,
        opened,
        clicked,
        complained,
      };
    });
  }, [rows]);

  const filteredRows = useMemo(() => {
    if (filter === 'opened') return normalizedRows.filter((r) => r.opened);
    if (filter === 'delivered') return normalizedRows.filter((r) => r.delivered && !r.opened);
    if (filter === 'complained') return normalizedRows.filter((r) => r.complained);
    if (filter === 'pending') return normalizedRows.filter((r) => !r.delivered && !r.opened);
    return normalizedRows;
  }, [normalizedRows, filter]);

  return (
    <>
      <div className="hub-page-header">
        <h1 className="hub-page-title">Send email</h1>
        <p className="hub-page-subtitle">Bulk email through Resend.</p>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="hub-tabs">
        <Link to="/email" className="hub-tab-btn tab-email">
          Compose
        </Link>
        <button type="button" className="hub-tab-btn active tab-email">
          Email Tracking
        </button>
        <Link to="/campaigns" className="hub-tab-btn tab-email">
          Track Campaign
        </Link>
      </div>

      {/* 5 Stat Cards */}
      <div className="tracking-stats-5">
        <div className="hub-stat-card">
          <div className="hub-stat-num">{stats?.total_sent ?? 0}</div>
          <div className="hub-stat-label">Total sent</div>
        </div>
        <div className="hub-stat-card">
          <div className="hub-stat-num" style={{ color: 'var(--brand)' }}>
            {stats?.total_delivered ?? 0}
          </div>
          <div className="hub-stat-label">Delivered</div>
        </div>
        <div className="hub-stat-card">
          <div className="hub-stat-num" style={{ color: 'var(--ok)' }}>
            {stats?.total_opened ?? 0}
          </div>
          <div className="hub-stat-label">Opened</div>
        </div>
        <div className="hub-stat-card">
          <div className="hub-stat-num" style={{ color: 'var(--mail)' }}>
            {stats?.total_clicked ?? 0}
          </div>
          <div className="hub-stat-label">Clicked</div>
        </div>
        <div className="hub-stat-card">
          <div className="hub-stat-num" style={{ color: 'var(--bad)' }}>
            {stats?.total_complained ?? 0}
          </div>
          <div className="hub-stat-label">Complained</div>
        </div>
      </div>

      {/* Emails Table Card */}
      <div className="hub-card">
        <div className="hub-card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <h2 className="hub-card-title" style={{ margin: 0 }}>
            All emails
          </h2>
          <button
            type="button"
            className="btn-secondary"
            style={{ fontSize: '13px', padding: '7px 14px' }}
            onClick={() => void loadAll()}
          >
            🔄 Refresh
          </button>
        </div>

        <div className="tracking-filter-row">
          <label htmlFor="filterStatus">Filter by status:</label>
          <select
            id="filterStatus"
            className="hub-select"
            style={{ width: 'auto', minWidth: '180px' }}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">All</option>
            <option value="opened">Opened</option>
            <option value="delivered">Delivered (not opened)</option>
            <option value="complained">Complained</option>
            <option value="pending">Pending</option>
          </select>
        </div>

        <div className="hub-table-wrap">
          <table className="hub-table">
            <thead>
              <tr>
                <th>Recipient</th>
                <th>Subject</th>
                <th>Sent At</th>
                <th style={{ textAlign: 'center' }}>Delivered</th>
                <th style={{ textAlign: 'center' }}>Opened</th>
                <th>Opened At</th>
                <th style={{ textAlign: 'center' }}>Clicked</th>
                <th>Clicked At</th>
                <th style={{ textAlign: 'center' }}>Complained</th>
                <th style={{ textAlign: 'center' }}>Lead Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r, idx) => {
                const sentDate = r.sent_at ? new Date(r.sent_at).toLocaleString() : '—';
                const openedAtStr = r.opened_at
                  ? new Date(r.opened_at).toLocaleString()
                  : r.opened && r.last_event_at
                    ? new Date(r.last_event_at).toLocaleString()
                    : '—';
                const clickedAtStr = r.clicked_at ? new Date(r.clicked_at).toLocaleString() : '—';

                return (
                  <tr key={r.id || r.resend_id || `${r.recipient}-${idx}`}>
                    <td>
                      <strong>{r.recipient}</strong>
                    </td>
                    <td
                      style={{
                        color: 'var(--mute)',
                        maxWidth: '240px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {r.subject || '—'}
                    </td>
                    <td>{sentDate}</td>
                    <td style={{ textAlign: 'center' }}>
                      {r.delivered ? (
                        <span className="badge delivered">Yes</span>
                      ) : (
                        <span className="badge pending">No</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {r.opened ? (
                        <span className="badge opened">Yes</span>
                      ) : (
                        <span className="badge pending">No</span>
                      )}
                    </td>
                    <td>{openedAtStr}</td>
                    <td style={{ textAlign: 'center' }}>
                      {r.clicked ? (
                        <span className="badge delivered">Yes</span>
                      ) : (
                        <span className="badge pending">No</span>
                      )}
                    </td>
                    <td>{clickedAtStr}</td>
                    <td style={{ textAlign: 'center' }}>
                      {r.complained ? (
                        <span className="badge complained">⚠️ Yes</span>
                      ) : (
                        <span className="badge pending">No</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {r.lead_status ? (
                        <span className="badge opened">{r.lead_status}</span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredRows.length === 0 && (
          <div className="empty-state">
            No email records found. Send some emails first!
          </div>
        )}
      </div>
    </>
  );
}
