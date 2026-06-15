import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

function initials(name = '') {
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="logo-text">Assicom</div>
          <div className="logo-sub">Shared Expenses</div>
        </div>

        <nav className="sidebar-nav">
          <span className="nav-section-label">Main</span>
          <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            <span className="nav-icon">⊞</span> Dashboard
          </NavLink>

          <span className="nav-section-label">Quick Links</span>
          <NavLink to="/register" className="nav-link" style={{ display: 'none' }}>
            {/* placeholder for dynamic group links */}
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user" onClick={handleLogout} title="Click to log out">
            <div className="avatar">{initials(user?.name)}</div>
            <div className="sidebar-user-info">
              <div className="user-name">{user?.name}</div>
              <div className="user-email">Log out</div>
            </div>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <div className="page">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
