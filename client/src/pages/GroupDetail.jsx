import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';

const SPLIT_TYPES = ['equal', 'exact', 'percent', 'shares'];

function fmt(amount) {
  return `₹${Math.abs(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function initials(name = '') {
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

/* ── Add Expense Modal ───────────────────────────────────────── */
function AddExpenseModal({ groupId, members, activeMembers, onClose, onAdded }) {
  const { user } = useAuth();
  const [form, setForm] = useState({
    description: '', amount: '', currency: 'INR', exchange_rate: '',
    date: new Date().toISOString().slice(0, 10),
    split_type: 'equal', paid_by: String(user.id), notes: ''
  });
  const [splits, setSplits] = useState([]);
  const [error, setError]   = useState('');
  const [loading, setLoading] = useState(false);

  // Build default splits when split type or active members change
  useEffect(() => {
    if (['exact', 'percent', 'shares'].includes(form.split_type)) {
      setSplits(activeMembers.map(m => ({ user_id: m.user_id, name: m.name, amount: '', percent: '', shares: '' })));
    }
  }, [form.split_type, activeMembers]);

  const updateSplit = (uid, field, val) => {
    setSplits(prev => prev.map(s => s.user_id === uid ? { ...s, [field]: val } : s));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const payload = { ...form, group_id: groupId };
      if (form.split_type !== 'equal') {
        payload.splits = splits.map(s => ({
          user_id: s.user_id,
          amount: parseFloat(s.amount) || 0,
          percent: parseFloat(s.percent) || 0,
          shares: parseFloat(s.shares) || 1,
        }));
      }
      const { data } = await api.post('/expenses', payload);
      onAdded(data.expense);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to add expense');
    } finally { setLoading(false); }
  };

  const showSplitDetail = ['exact', 'percent', 'shares'].includes(form.split_type);

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-lg">
        <div className="modal-header">
          <h2>Add Expense</h2>
          <button className="modal-close btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        {error && <div className="alert alert-error">⚠ {error}</div>}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="form-group">
            <label className="form-label">Description *</label>
            <input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              placeholder="Electricity bill, groceries, dinner…" required autoFocus />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Amount *</label>
              <input type="number" step="0.01" min="0.01" value={form.amount}
                onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} placeholder="0.00" required />
            </div>
            <div className="form-group">
              <label className="form-label">Currency</label>
              <select value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}>
                <option value="INR">INR ₹</option>
                <option value="USD">USD $ (→ ₹83.50)</option>
                <option value="EUR">EUR € (→ ₹89.80)</option>
                <option value="GBP">GBP £ (→ ₹105.20)</option>
              </select>
            </div>
          </div>
          {form.currency !== 'INR' && (
            <div className="form-group">
              <label className="form-label">Exchange Rate (1 {form.currency} = ? INR)</label>
              <input type="number" step="0.01" value={form.exchange_rate}
                placeholder={form.currency === 'USD' ? '83.50' : form.currency === 'EUR' ? '89.80' : '105.20'}
                onChange={e => setForm(f => ({ ...f, exchange_rate: e.target.value }))} />
              <span className="form-hint">Leave blank to use default rate</span>
            </div>
          )}
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Date *</label>
              <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} required />
            </div>
            <div className="form-group">
              <label className="form-label">Paid by *</label>
              <select value={form.paid_by} onChange={e => setForm(f => ({ ...f, paid_by: e.target.value }))}>
                {members.filter(m => m.is_active || m.user_id === parseInt(form.paid_by)).map(m => (
                  <option key={m.user_id} value={m.user_id}>{m.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Split Type</label>
            <div style={{ display: 'flex', gap: 8 }}>
              {SPLIT_TYPES.map(t => (
                <button key={t} type="button"
                  className={`btn btn-sm ${form.split_type === t ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setForm(f => ({ ...f, split_type: t }))}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
            <span className="form-hint">
              {form.split_type === 'equal' && `Divided equally among ${activeMembers.length} active members on this date`}
              {form.split_type === 'exact' && 'Specify the exact INR amount each person owes'}
              {form.split_type === 'percent' && 'Specify % for each person — must sum to 100'}
              {form.split_type === 'shares' && 'Specify share counts — proportionally divided'}
            </span>
          </div>
          {showSplitDetail && (
            <div style={{ background: 'var(--bg-elevated)', borderRadius: 8, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span className="form-label">Split details</span>
              {splits.map(s => (
                <div key={s.user_id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="avatar" style={{ width: 28, height: 28, fontSize: 11, flexShrink: 0 }}>{initials(s.name)}</div>
                  <span style={{ fontSize: 13, width: 90, flexShrink: 0 }}>{s.name}</span>
                  {form.split_type === 'exact' && (
                    <input type="number" step="0.01" placeholder="Amount ₹"
                      value={s.amount} onChange={e => updateSplit(s.user_id, 'amount', e.target.value)} />
                  )}
                  {form.split_type === 'percent' && (
                    <input type="number" step="0.01" placeholder="% share"
                      value={s.percent} onChange={e => updateSplit(s.user_id, 'percent', e.target.value)} />
                  )}
                  {form.split_type === 'shares' && (
                    <input type="number" step="1" placeholder="Shares"
                      value={s.shares} onChange={e => updateSplit(s.user_id, 'shares', e.target.value)} />
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="form-group">
            <label className="form-label">Notes</label>
            <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional note…" />
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Saving…' : '✓ Add Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Add Member Modal ────────────────────────────────────────── */
function AddMemberModal({ groupId, onClose, onAdded }) {
  const [allUsers, setAllUsers] = useState([]);
  const [userId, setUserId]     = useState('');
  const [joinedAt, setJoinedAt] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  useEffect(() => {
    api.get('/auth/users').then(r => setAllUsers(r.data.users));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!userId) { setError('Select a user'); return; }
    setLoading(true); setError('');
    try {
      await api.post(`/groups/${groupId}/members`, { user_id: parseInt(userId), joined_at: joinedAt });
      onAdded();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to add member');
    } finally { setLoading(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h2>Add Member</h2>
          <button className="modal-close btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        {error && <div className="alert alert-error">⚠ {error}</div>}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="form-group">
            <label className="form-label">User *</label>
            <select value={userId} onChange={e => setUserId(e.target.value)} required>
              <option value="">— Select a user —</option>
              {allUsers.map(u => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Join Date *</label>
            <input type="date" value={joinedAt} onChange={e => setJoinedAt(e.target.value)} required />
            <span className="form-hint">Only expenses on or after this date will include them</span>
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Adding…' : '+ Add Member'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Record Settlement Modal ─────────────────────────────────── */
function SettlementModal({ groupId, members, onClose, onAdded }) {
  const [form, setForm] = useState({ payer_id: '', payee_id: '', amount: '', date: new Date().toISOString().slice(0, 10), notes: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const { data } = await api.post('/settlements', { ...form, group_id: groupId });
      onAdded(data.settlement);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to record settlement');
    } finally { setLoading(false); }
  };

  const activeMembers = members.filter(m => m.is_active);

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h2>Record Settlement</h2>
          <button className="modal-close btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        {error && <div className="alert alert-error">⚠ {error}</div>}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Who paid *</label>
              <select value={form.payer_id} onChange={e => setForm(f => ({ ...f, payer_id: e.target.value }))} required>
                <option value="">— Payer —</option>
                {members.map(m => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Who received *</label>
              <select value={form.payee_id} onChange={e => setForm(f => ({ ...f, payee_id: e.target.value }))} required>
                <option value="">— Payee —</option>
                {members.filter(m => m.user_id !== parseInt(form.payer_id)).map(m => (
                  <option key={m.user_id} value={m.user_id}>{m.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Amount (₹) *</label>
              <input type="number" step="0.01" min="0.01" value={form.amount}
                onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} placeholder="0.00" required />
            </div>
            <div className="form-group">
              <label className="form-label">Date *</label>
              <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} required />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Notes</label>
            <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="UPI ref, cash, etc." />
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Saving…' : '✓ Record Payment'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Main GroupDetail Page ────────────────────────────────────── */
export default function GroupDetail() {
  const { id }    = useParams();
  const navigate  = useNavigate();
  const { user }  = useAuth();

  const [group, setGroup]           = useState(null);
  const [members, setMembers]       = useState([]);
  const [expenses, setExpenses]     = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [tab, setTab]               = useState('expenses');

  const [showAddExp, setShowAddExp]   = useState(false);
  const [showAddMem, setShowAddMem]   = useState(false);
  const [showSettle, setShowSettle]   = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [gRes, eRes, sRes] = await Promise.all([
        api.get(`/groups/${id}`),
        api.get(`/expenses?group_id=${id}`),
        api.get(`/settlements?group_id=${id}`)
      ]);
      setGroup(gRes.data.group);
      setMembers(gRes.data.members);
      setExpenses(eRes.data.expenses);
      setSettlements(sRes.data.settlements);
    } catch (err) {
      if (err.response?.status === 403) navigate('/');
    } finally { setLoading(false); }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const activeMembers = members.filter(m => m.is_active);
  const totalSpent = expenses.reduce((s, e) => s + e.amount, 0);

  if (loading) return <div className="loading-screen" style={{ minHeight: 'auto', padding: 60 }}><div className="spinner" /></div>;
  if (!group) return <div>Group not found.</div>;

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div className="page-header-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/')}>← Back</button>
            <span style={{ color: 'var(--text-muted)' }}>/</span>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{group.name}</span>
          </div>
          <h1>{group.name}</h1>
          {group.description && <p>{group.description}</p>}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/groups/${id}/balances`)}>⚖ Balances</button>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/groups/${id}/import`)}>📥 Import CSV</button>
          <button className="btn btn-secondary btn-sm" onClick={() => setShowSettle(true)}>💸 Settle</button>
          <button className="btn btn-primary btn-sm" id="add-expense-btn" onClick={() => setShowAddExp(true)}>+ Expense</button>
        </div>
      </div>

      {/* Stats */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Total Spent</div>
          <div className="stat-value" style={{ color: 'var(--accent-light)' }}>₹{totalSpent.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
          <div className="stat-sub">{expenses.length} expense{expenses.length !== 1 ? 's' : ''}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Active Members</div>
          <div className="stat-value">{activeMembers.length}</div>
          <div className="stat-sub">{members.length} total (incl. past)</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Settlements</div>
          <div className="stat-value">{settlements.length}</div>
          <div className="stat-sub">recorded payments</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Avg per Member</div>
          <div className="stat-value" style={{ fontSize: '1.4rem' }}>
            {activeMembers.length > 0 ? `₹${Math.round(totalSpent / activeMembers.length).toLocaleString('en-IN')}` : '—'}
          </div>
          <div className="stat-sub">per active member</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs">
        {['expenses', 'settlements', 'members'].map(t => (
          <button key={t} className={`tab-btn ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* Expenses Tab */}
      {tab === 'expenses' && (
        expenses.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🧾</div>
            <h3>No expenses yet</h3>
            <p>Add your first shared expense to get started.</p>
            <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setShowAddExp(true)}>+ Add Expense</button>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th><th>Description</th><th>Paid by</th><th>Split</th><th>Amount</th><th></th>
                </tr>
              </thead>
              <tbody>
                {expenses.map(exp => (
                  <tr key={exp.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/expenses/${exp.id}`)}>
                    <td style={{ color: 'var(--text-muted)', fontSize: 13 }}>{new Date(exp.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{exp.description}</div>
                      {exp.notes && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{exp.notes}</div>}
                      {exp.original_currency !== 'INR' && (
                        <span className="badge badge-blue" style={{ marginTop: 3 }}>{exp.original_currency} {exp.original_amount}</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <div className="avatar" style={{ width: 24, height: 24, fontSize: 10 }}>{initials(exp.paid_by_name)}</div>
                        <span style={{ fontSize: 13 }}>{exp.paid_by_name}</span>
                      </div>
                    </td>
                    <td><span className="badge badge-purple">{exp.split_type}</span></td>
                    <td style={{ fontWeight: 700, color: 'var(--accent-light)' }}>{fmt(exp.amount)}</td>
                    <td>→</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Settlements Tab */}
      {tab === 'settlements' && (
        settlements.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">💸</div>
            <h3>No settlements recorded</h3>
            <p>Record payments when someone settles their debt.</p>
            <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setShowSettle(true)}>Record Settlement</button>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Payer</th><th>Receiver</th><th>Amount</th><th>Notes</th></tr></thead>
              <tbody>
                {settlements.map(s => (
                  <tr key={s.id}>
                    <td style={{ color: 'var(--text-muted)', fontSize: 13 }}>{new Date(s.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td>
                    <td><div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><div className="avatar" style={{ width: 24, height: 24, fontSize: 10 }}>{initials(s.payer_name)}</div>{s.payer_name}</div></td>
                    <td><div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><div className="avatar" style={{ width: 24, height: 24, fontSize: 10 }}>{initials(s.payee_name)}</div>{s.payee_name}</div></td>
                    <td style={{ fontWeight: 700, color: 'var(--green)' }}>{fmt(s.amount)}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: 13 }}>{s.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Members Tab */}
      {tab === 'members' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-secondary btn-sm" onClick={() => setShowAddMem(true)}>+ Add Member</button>
          </div>
          {members.map(m => (
            <div key={m.id} className="card card-sm" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div className="avatar lg">{initials(m.name)}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600 }}>{m.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{m.email}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Joined: {new Date(m.joined_at + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  {m.left_at && ` · Left: ${new Date(m.left_at + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`}
                </div>
              </div>
              {m.is_active ? (
                <span className="badge badge-green">Active</span>
              ) : (
                <span className="badge badge-red">Left</span>
              )}
            </div>
          ))}
        </div>
      )}

      {showAddExp && <AddExpenseModal groupId={id} members={members} activeMembers={activeMembers} onClose={() => setShowAddExp(false)} onAdded={e => { setExpenses(p => [e, ...p]); }} />}
      {showAddMem && <AddMemberModal groupId={id} onClose={() => setShowAddMem(false)} onAdded={() => { setShowAddMem(false); load(); }} />}
      {showSettle && <SettlementModal groupId={id} members={members} onClose={() => setShowSettle(false)} onAdded={s => setSettlements(p => [s, ...p])} />}
    </div>
  );
}
