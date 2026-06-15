import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../api/client';

function fmt(amount) {
  return `₹${Math.abs(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function initials(name = '') {
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

export default function ExpenseDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [expense, setExpense] = useState(null);
  const [splits, setSplits] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get(`/expenses/${id}`)
      .then(res => {
        setExpense(res.data.expense);
        setSplits(res.data.splits);
      })
      .catch(err => {
        if (err.response?.status === 404 || err.response?.status === 403) navigate('/');
      })
      .finally(() => setLoading(false));
  }, [id, navigate]);

  const handleDelete = async () => {
    if (!window.confirm('Are you sure you want to delete this expense? This will update balances for everyone involved.')) return;
    try {
      await api.delete(`/expenses/${id}`);
      navigate(`/groups/${expense.group_id}`);
    } catch (err) {
      alert('Failed to delete expense');
    }
  };

  if (loading) return <div className="loading-screen" style={{ minHeight: 'auto', padding: 60 }}><div className="spinner" /></div>;
  if (!expense) return <div>Expense not found</div>;

  return (
    <div>
      <div className="page-header" style={{ marginBottom: 16 }}>
        <div className="page-header-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/groups/${expense.group_id}`)}>← Back to Group</button>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        <div className="card" style={{ marginBottom: 24, padding: '32px 40px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
            <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
              <div style={{ width: 56, height: 56, borderRadius: 16, background: 'var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, border: '1px solid var(--border)' }}>
                🧾
              </div>
              <div>
                <h1 style={{ fontSize: '1.6rem', marginBottom: 6 }}>{expense.description}</h1>
                <div style={{ fontSize: 14, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span>{new Date(expense.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  <span>•</span>
                  <span>Paid by <strong style={{ color: 'var(--text-secondary)' }}>{expense.paid_by_name}</strong></span>
                </div>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', fontWeight: 700, color: 'var(--accent-light)' }}>
                {fmt(expense.amount)}
              </div>
              {expense.original_currency !== 'INR' && (
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                  Originally {expense.original_currency} {expense.original_amount}
                  <br />(Rate: {expense.exchange_rate})
                </div>
              )}
            </div>
          </div>

          {expense.notes && (
            <div style={{ background: 'var(--bg-base)', padding: '12px 16px', borderRadius: 8, fontSize: 14, color: 'var(--text-secondary)', marginBottom: 24, borderLeft: '3px solid var(--border-strong)' }}>
              {expense.notes}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-danger btn-sm" onClick={handleDelete}>Delete Expense</button>
          </div>
        </div>

        <h3 style={{ marginBottom: 16, fontSize: '1rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>Split Breakdown</h3>
        <div className="card card-sm">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, paddingBottom: 16, borderBottom: '1px solid var(--border)' }}>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Split Type:</span>
            <span className="badge badge-purple">{expense.split_type}</span>
          </div>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {splits.map(s => (
              <div key={s.user_id} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div className="avatar" style={{ width: 36, height: 36, fontSize: 13 }}>{initials(s.name)}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600 }}>{s.name}</div>
                  {s.share_raw && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Share: {s.share_raw}</div>}
                </div>
                <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                  {fmt(s.share_amount)}
                </div>
              </div>
            ))}
          </div>
        </div>
        
        <div style={{ marginTop: 24, fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
          Added by {expense.created_by_name} on {new Date(expense.created_at).toLocaleDateString('en-IN')}
          {expense.import_session_id && <span> • Imported via CSV</span>}
        </div>
      </div>
    </div>
  );
}
