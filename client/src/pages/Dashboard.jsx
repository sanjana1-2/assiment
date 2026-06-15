import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';

function initials(name = '') {
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

function CreateGroupModal({ onClose, onCreated, allUsers }) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [joinedAt, setJoinedAt] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const toggle = (id) => setSelectedIds(prev =>
    prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setError('Group name is required'); return; }
    setLoading(true); setError('');
    try {
      const { data } = await api.post('/groups', {
        name, description: desc,
        member_ids: selectedIds,
        joined_at: joinedAt
      });
      onCreated(data.group);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create group');
    } finally { setLoading(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h2>Create New Group</h2>
          <button className="modal-close btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        {error && <div className="alert alert-error">⚠ {error}</div>}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="form-group">
            <label className="form-label">Group Name *</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Flat A Expenses" autoFocus required />
          </div>
          <div className="form-group">
            <label className="form-label">Description</label>
            <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Monthly shared costs" />
          </div>
          <div className="form-group">
            <label className="form-label">Start Date (when members join)</label>
            <input type="date" value={joinedAt} onChange={e => setJoinedAt(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Add Members</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 180, overflowY: 'auto', padding: '4px 0' }}>
              {allUsers.filter(u => u.id !== user.id).map(u => (
                <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '6px 8px', borderRadius: 6, background: selectedIds.includes(u.id) ? 'var(--accent-dim)' : 'transparent', transition: 'background 0.15s' }}>
                  <input type="checkbox" checked={selectedIds.includes(u.id)} onChange={() => toggle(u.id)} style={{ width: 'auto', accentColor: 'var(--accent)' }} />
                  <div className="avatar" style={{ width: 28, height: 28, fontSize: 11 }}>{initials(u.name)}</div>
                  <span style={{ fontSize: 14 }}>{u.name}</span>
                </label>
              ))}
              {allUsers.filter(u => u.id !== user.id).length === 0 && (
                <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No other registered users yet. They can register and you can add them later.</p>
              )}
            </div>
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Creating…' : '✓ Create Group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate  = useNavigate();
  const [groups, setGroups]     = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    Promise.all([api.get('/groups'), api.get('/auth/users')])
      .then(([gRes, uRes]) => {
        setGroups(gRes.data.groups);
        setAllUsers(uRes.data.users);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleCreated = (group) => {
    setGroups(prev => [group, ...prev]);
    setShowCreate(false);
    navigate(`/groups/${group.id}`);
  };

  if (loading) return (
    <div className="loading-screen" style={{ minHeight: 'auto', padding: 60 }}>
      <div className="spinner" />
    </div>
  );

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <h1>👋 Welcome, {user?.name?.split(' ')[0]}</h1>
          <p>Manage your shared expenses and settle up with your group.</p>
        </div>
        <button className="btn btn-primary" id="create-group-btn" onClick={() => setShowCreate(true)}>
          + New Group
        </button>
      </div>

      {groups.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '60px 20px' }}>
          <div style={{ fontSize: '3rem', marginBottom: 16 }}>🏠</div>
          <h2 style={{ marginBottom: 8 }}>No groups yet</h2>
          <p style={{ marginBottom: 24, maxWidth: 340, margin: '0 auto 24px' }}>
            Create your first group to start tracking shared expenses with your flatmates.
          </p>
          <button className="btn btn-primary" onClick={() => setShowCreate(true)}>Create a Group</button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
          {groups.map((group, index) => (
            <div key={`${group.id}-${index}`} className="card card-hover" onClick={() => navigate(`/groups/${group.id}`)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--accent-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>
                  🏠
                </div>
                <span className="badge badge-purple">{group.active_member_count} members</span>
              </div>
              <h3 style={{ marginBottom: 4 }}>{group.name}</h3>
              {group.description && <p style={{ fontSize: 13, marginBottom: 12, color: 'var(--text-muted)' }}>{group.description}</p>}
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                Created {new Date(group.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <CreateGroupModal
          onClose={() => setShowCreate(false)}
          onCreated={handleCreated}
          allUsers={allUsers}
        />
      )}
    </div>
  );
}
