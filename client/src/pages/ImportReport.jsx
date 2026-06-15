import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../api/client';

export default function ImportReport() {
  const { id, sessionId } = useParams();
  const navigate = useNavigate();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get(`/import/${sessionId}/report`)
      .then(res => setReport(res.data))
      .catch(err => {
        if (err.response?.status === 404) navigate(`/groups/${id}`);
      })
      .finally(() => setLoading(false));
  }, [id, sessionId, navigate]);

  if (loading) return <div className="loading-screen"><div className="spinner" /></div>;
  if (!report) return <div>Report not found</div>;

  const { summary, session, anomalies } = report;

  return (
    <div>
      <div className="page-header" style={{ marginBottom: 24 }}>
        <div className="page-header-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/groups/${id}`)}>← Back to Group</button>
            <span style={{ color: 'var(--text-muted)' }}>/</span>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Import Report</span>
          </div>
          <h1>Import Report</h1>
          <p>Completed on {new Date(session.completed_at + 'Z').toLocaleString('en-IN')}</p>
        </div>
        <div>
          <button className="btn btn-primary" onClick={() => window.print()}>🖨 Print Report</button>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Total Rows Parsed</div>
          <div className="stat-value">{summary.total_rows}</div>
          <div className="stat-sub">from {session.filename}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Expenses Created</div>
          <div className="stat-value" style={{ color: 'var(--green)' }}>{summary.imported}</div>
          <div className="stat-sub">successfully imported</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Rows Skipped</div>
          <div className="stat-value" style={{ color: summary.skipped > 0 ? 'var(--amber)' : 'var(--text-primary)' }}>{summary.skipped}</div>
          <div className="stat-sub">rejected or unresolved</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Anomalies Detected</div>
          <div className="stat-value" style={{ color: summary.anomaly_count > 0 ? 'var(--blue)' : 'var(--text-primary)' }}>{summary.anomaly_count}</div>
          <div className="stat-sub">
             <span style={{ color: 'var(--red)' }}>{summary.by_severity.error}E</span> · 
             <span style={{ color: 'var(--amber)' }}>{summary.by_severity.warn}W</span> · 
             <span style={{ color: 'var(--blue)' }}>{summary.by_severity.info}I</span>
          </div>
        </div>
      </div>

      <h2 style={{ marginTop: 40, marginBottom: 16, fontSize: '1.2rem' }}>Anomaly Resolution Log</h2>
      
      {anomalies.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
          No anomalies detected. The CSV was perfectly clean!
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 60 }}>Row</th>
                <th>Anomaly</th>
                <th>Description</th>
                <th>Action Taken</th>
              </tr>
            </thead>
            <tbody>
              {anomalies.map((a, i) => (
                <tr key={i}>
                  <td style={{ color: 'var(--text-muted)' }}>{a.row}</td>
                  <td>
                    <span className={`badge ${a.severity === 'error' ? 'badge-red' : a.severity === 'warn' ? 'badge-amber' : 'badge-blue'}`}>
                      {a.type}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>{a.description}</div>
                    {a.user_action !== 'approve' && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                        Suggested: {a.suggested_action}
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${a.user_action === 'approve' ? 'badge-green' : a.user_action === 'reject' ? 'badge-red' : 'badge-blue'}`}>
                      {a.user_action.toUpperCase()}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ marginTop: 40, textAlign: 'center' }}>
        <button className="btn btn-secondary" onClick={() => navigate(`/groups/${id}`)}>Go back to group expenses</button>
      </div>
    </div>
  );
}
