import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';

import Login        from './pages/Login';
import Register     from './pages/Register';
import Dashboard    from './pages/Dashboard';
import GroupDetail  from './pages/GroupDetail';
import Balances     from './pages/Balances';
import ImportPage   from './pages/Import';
import ImportReport from './pages/ImportReport';
import ExpenseDetail from './pages/ExpenseDetail';
import AppShell     from './components/AppShell';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return (
    <div className="loading-screen">
      <div className="spinner" />
      <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Loading…</p>
    </div>
  );
  return user ? children : <Navigate to="/login" replace />;
}

function PublicRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? <Navigate to="/" replace /> : children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          {/* Public */}
          <Route path="/login"    element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />

          {/* Protected — wrapped in AppShell (sidebar + layout) */}
          <Route path="/" element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
            <Route index                    element={<Dashboard />} />
            <Route path="groups/:id"        element={<GroupDetail />} />
            <Route path="groups/:id/balances" element={<Balances />} />
            <Route path="groups/:id/import" element={<ImportPage />} />
            <Route path="groups/:id/import/:sessionId/report" element={<ImportReport />} />
            <Route path="expenses/:id"      element={<ExpenseDetail />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
