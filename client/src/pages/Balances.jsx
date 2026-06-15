import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../api/client';

function fmt(amount) {
  return `₹${Math.abs(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function initials(name = '') {
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

export default function Balances() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [balances, setBalances] = useState(null);
  const [breakdown, setBreakdown] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [group, setGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [breakdownLoading, setBreakdownLoading] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get(`/balances?group_id=${id}`),
      api.get(`/groups/${id}`)
    ]).then(([bRes, gRes]) => {
      setBalances(bRes.data);
      setGroup(gRes.data.group);
    }).finally(() => setLoading(false));
  }, [id]);

  const loadBreakdown = async (userId) => {
    setSelectedUser(userId);
    setBreakdownLoading(true);
    try {
      const { data } = await api.get(`/balances/breakdown?group_id=${id}&user_id=${userId}`);
      setBreakdown(data);
    } finally { setBreakdownLoading(false); }
  };

  if (loading) return <div className="loading-screen" style={{ minHeight: 'auto', padding: 60 }}><div className="spinner" /></div>;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/groups/${id}`)}>← Back</button>
            <span style={{ color: 'var(--text-muted)' }}>/</span>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{group?.name}</span>
          </div>
          <h1>⚖ Balances</h1>
          <p>Who owes whom, and by exactly how much.</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: breakdown ? '1fr 1fr' : '1fr', gap: 24 }}>
        <div>
          {/* Summary Cards */}
          <h2 style={{ marginBottom: 16, fontSize: '1rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Net Balances</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 28 }}>
            {balances?.summary?.map(m => (
              <div key={m.user_id}
                className="card card-sm card-hover"
                style={{ display: 'flex', alignItems: 'center', gap: 14, border: selectedUser === m.user_id ? '1px solid var(--accent)' : undefined }}
                onClick={() => loadBreakdown(m.user_id)}
                title="Click to see expense breakdown"
              >
                <div className="avatar lg">{initials(m.name)}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600 }}>{m.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {m.net_balance > 0.005 ? 'is owed' : m.net_balance < -0.005 ? 'owes' : 'settled up'}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className={`stat-value ${m.net_balance > 0.005 ? 'amount-positive' : m.net_balance < -0.005 ? 'amount-negative' : 'amount-neutral'}`}
                    style={{ fontSize: '1.2rem' }}>
                    {m.net_balance > 0.005 ? '+' : ''}{fmt(m.net_balance)}
                  </div>
                  {Math.abs(m.net_balance) > 0.005 && (
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>click for breakdown</div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Simplified Debts */}
          {balances?.simplified_debts?.length > 0 && (
            <>
              <h2 style={{ marginBottom: 16, fontSize: '1rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Settle Up — Minimum Transactions
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {balances.simplified_debts.map((t, i) => (
                  <div key={i} className="card card-sm" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div className="avatar" style={{ background: 'var(--red-dim)' }}>{initials(t.from_name)}</div>
                    <div style={{ flex: 1 }}>
                      <span style={{ fontWeight: 600, color: 'var(--red)' }}>{t.from_name}</span>
                      <span style={{ color: 'var(--text-muted)', margin: '0 8px' }}>pays</span>
                      <span style={{ fontWeight: 600, color: 'var(--green)' }}>{t.to_name}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--amber)' }}>{fmt(t.amount)}</div>
                  </div>
                ))}
              </div>
            </>
          )}

          {balances?.simplified_debts?.length === 0 && (
            <div className="card" style={{ textAlign: 'center', padding: '32px', marginTop: 8 }}>
              <div style={{ fontSize: '2rem', marginBottom: 8 }}>✅</div>
              <h3>All settled up!</h3>
              <p style={{ fontSize: 14 }}>No outstanding balances.</p>
            </div>
          )}
        </div>

        {/* Expense Breakdown Panel — Rohan's requirement */}
        {selectedUser && (
          <div>
            <h2 style={{ marginBottom: 16, fontSize: '1rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Expense Breakdown
            </h2>
            {breakdownLoading ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><div className="spinner" /></div>
            ) : breakdown ? (
              <div>
                <div className="card card-sm" style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div className="avatar lg">{initials(breakdown.user?.name)}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{breakdown.user?.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {breakdown.net_balance > 0.005 ? 'Is owed' : breakdown.net_balance < -0.005 ? 'Owes' : 'Settled'}
                    </div>
                  </div>
                  <div className={breakdown.net_balance > 0.005 ? 'amount-positive' : breakdown.net_balance < -0.005 ? 'amount-negative' : 'amount-neutral'}
                    style={{ fontFamily: 'var(--font-display)', fontSize: '1.3rem', fontWeight: 700 }}>
                    {breakdown.net_balance > 0.005 ? '+' : ''}{fmt(breakdown.net_balance)}
                  </div>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Date</th><th>Expense</th><th>Role</th><th>Contribution</th></tr></thead>
                    <tbody>
                      {breakdown.breakdown?.map((item, i) => (
                        <tr key={i} style={{ cursor: 'pointer' }} onClick={() => navigate(`/expenses/${item.id}`)}>
                          <td style={{ color: 'var(--text-muted)', fontSize: 12, whiteSpace: 'nowrap' }}>
                            {new Date(item.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                          </td>
                          <td>
                            <div style={{ fontSize: 13, fontWeight: 500 }}>{item.description}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {item.role === 'paid' ? `paid by ${breakdown.user?.name}` : `paid by ${item.paid_by_name}`}
                            </div>
                          </td>
                          <td>
                            <span className={`badge ${item.role === 'paid' ? 'badge-green' : 'badge-red'}`}>
                              {item.role === 'paid' ? 'paid' : 'owes'}
                            </span>
                          </td>
                          <td className={item.contribution > 0 ? 'amount-positive' : 'amount-negative'} style={{ fontWeight: 700 }}>
                            {item.contribution > 0 ? '+' : ''}{fmt(item.contribution)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
