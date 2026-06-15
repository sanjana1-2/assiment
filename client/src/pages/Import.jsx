import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../api/client';

export default function ImportPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [session, setSession] = useState(null);
  const [anomalies, setAnomalies] = useState([]);
  const [staged, setStaged] = useState([]);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState('');

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true); setError('');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('group_id', id);

    try {
      const { data } = await api.post('/import/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      loadSession(data.session_id);
    } catch (err) {
      setError(err.response?.data?.error || 'Upload failed');
      setUploading(false);
    }
  };

  const loadSession = async (sessionId) => {
    setLoading(true);
    try {
      const { data } = await api.get(`/import/${sessionId}`);
      setSession(data.session);
      setAnomalies(data.anomalies);
      setStaged(data.staged);
    } catch (err) {
      setError('Failed to load import session');
    } finally {
      setLoading(false);
      setUploading(false);
    }
  };

  const resolveAnomaly = async (anomalyId, action, modifiedData = null) => {
    try {
      await api.patch(`/import/${session.id}/anomalies/${anomalyId}`, {
        user_action: action,
        modified_data: modifiedData
      });
      // Refresh session
      loadSession(session.id);
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to resolve anomaly');
    }
  };

  const commitImport = async () => {
    const unresolvedErrors = anomalies.filter(a => a.severity === 'error' && !a.resolved_at);
    if (unresolvedErrors.length > 0) {
      alert(`Please resolve ${unresolvedErrors.length} remaining errors before committing.`);
      return;
    }
    
    if (!window.confirm('Are you sure you want to commit these expenses?')) return;
    
    setCommitting(true);
    try {
      await api.post(`/import/${session.id}/commit`);
      navigate(`/groups/${id}/import/${session.id}/report`);
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to commit import');
      setCommitting(false);
    }
  };

  if (loading) return <div className="loading-screen"><div className="spinner" /></div>;

  if (!session) {
    return (
      <div style={{ maxWidth: 600, margin: '0 auto', padding: '40px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/groups/${id}`)}>← Back to Group</button>
        </div>
        <div className="card" style={{ textAlign: 'center', padding: '60px 40px' }}>
          <div style={{ fontSize: '3rem', marginBottom: 16 }}>📥</div>
          <h2 style={{ marginBottom: 12 }}>Import Expenses CSV</h2>
          <p style={{ marginBottom: 32 }}>Upload a CSV file containing your expenses. We will automatically detect anomalies like duplicates, currency mismatches, or missing members.</p>
          
          {error && <div className="alert alert-error" style={{ textAlign: 'left' }}>⚠ {error}</div>}
          
          <form onSubmit={handleUpload}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center' }}>
              <input type="file" accept=".csv" onChange={e => setFile(e.target.files[0])} style={{ background: 'transparent', border: '1px dashed var(--border-strong)', padding: 20, cursor: 'pointer' }} />
              <button type="submit" className="btn btn-primary btn-lg" disabled={!file || uploading}>
                {uploading ? 'Uploading & Parsing…' : 'Upload CSV'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const unresolved = anomalies.filter(a => !a.resolved_at);
  const resolved = anomalies.filter(a => a.resolved_at);
  const errors = unresolved.filter(a => a.severity === 'error');
  const warnings = unresolved.filter(a => a.severity === 'warn');
  const infos = unresolved.filter(a => a.severity === 'info');

  return (
    <div>
      <div className="page-header" style={{ marginBottom: 24 }}>
        <div className="page-header-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/groups/${id}`)}>← Back to Group</button>
            <span style={{ color: 'var(--text-muted)' }}>/</span>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Review Import</span>
          </div>
          <h1>Review Import Anomalies</h1>
          <p>File: <strong style={{ color: 'var(--text-primary)' }}>{session.filename}</strong> • {session.total_rows} rows found</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ textAlign: 'right', fontSize: 13 }}>
            <div style={{ color: errors.length > 0 ? 'var(--red)' : 'var(--text-secondary)' }}>{errors.length} errors remaining</div>
            <div style={{ color: 'var(--text-muted)' }}>{unresolved.length} total anomalies to review</div>
          </div>
          <button className="btn btn-primary" onClick={commitImport} disabled={committing || errors.length > 0}>
            {committing ? 'Committing…' : 'Commit Import'}
          </button>
        </div>
      </div>

      {unresolved.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '60px 20px', marginBottom: 24 }}>
          <div style={{ fontSize: '3rem', marginBottom: 16 }}>✨</div>
          <h2 style={{ marginBottom: 8 }}>All anomalies resolved!</h2>
          <p style={{ marginBottom: 24 }}>You can now commit the import to add these expenses to the group.</p>
          <button className="btn btn-primary btn-lg" onClick={commitImport} disabled={committing}>
            Commit {staged.filter(s => s.status === 'approved').length} Expenses
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 32 }}>
          <h3 style={{ fontSize: '1rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>Action Required ({unresolved.length})</h3>
          
          {errors.map(a => (
            <AnomalyCard key={a.id} anomaly={a} onResolve={resolveAnomaly} />
          ))}
          {warnings.map(a => (
            <AnomalyCard key={a.id} anomaly={a} onResolve={resolveAnomaly} />
          ))}
          {infos.map(a => (
            <AnomalyCard key={a.id} anomaly={a} onResolve={resolveAnomaly} />
          ))}
        </div>
      )}

      {resolved.length > 0 && (
        <div style={{ opacity: 0.8 }}>
          <h3 style={{ fontSize: '1rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)', marginBottom: 16 }}>Resolved ({resolved.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {resolved.map(a => (
               <div key={a.id} className="card card-sm" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                 <div>
                   <span style={{ fontSize: 12, color: 'var(--text-muted)', marginRight: 12 }}>Row {a.row_number}</span>
                   <span style={{ fontSize: 13 }}>{a.description}</span>
                 </div>
                 <span className={`badge ${a.user_action === 'approve' ? 'badge-green' : a.user_action === 'reject' ? 'badge-red' : 'badge-blue'}`}>
                   {a.user_action.toUpperCase()}
                 </span>
               </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AnomalyCard({ anomaly, onResolve }) {
  const isError = anomaly.severity === 'error';
  const isWarn = anomaly.severity === 'warn';
  const isInfo = anomaly.severity === 'info';
  
  const rawData = anomaly.original_data ? JSON.parse(anomaly.original_data) : {};

  return (
    <div className="card" style={{ borderLeft: `4px solid var(--${isError ? 'red' : isWarn ? 'amber' : 'blue'})`, padding: '20px 24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span className={`badge ${isError ? 'badge-red' : isWarn ? 'badge-amber' : 'badge-blue'}`}>{anomaly.anomaly_type}</span>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>ROW {anomaly.row_number}</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => onResolve(anomaly.id, 'reject')} title="Skip this row">Reject Row</button>
          {!isError && (
             <button className="btn btn-secondary btn-sm" style={{ borderColor: 'var(--accent)', color: 'var(--accent-light)' }} onClick={() => onResolve(anomaly.id, 'approve')}>
               Approve
             </button>
          )}
          {/* Modify would ideally open a modal to edit the JSON, keeping it simple for now */}
        </div>
      </div>
      
      <p style={{ fontSize: 15, fontWeight: 500, marginBottom: 8 }}>{anomaly.description}</p>
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>Suggestion: {anomaly.suggested_action}</p>
      
      <div style={{ background: 'var(--bg-base)', padding: '10px 14px', borderRadius: 6, fontSize: 12, fontFamily: 'monospace', color: 'var(--text-muted)', overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
        {JSON.stringify(rawData, null, 2)}
      </div>
    </div>
  );
}
