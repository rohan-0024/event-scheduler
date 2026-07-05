// ============================================
// ChronoQ — App Component (Root)
// ============================================

import React, { useState, useEffect, createContext, useContext } from 'react';
import { BrowserRouter, Routes, Route, Navigate, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { auth, isAuthenticated, setToken, setRefreshToken, clearAuth } from './api/client.js';
import { useWebSocket } from './hooks/useWebSocket.js';

import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import QueuesPage from './pages/QueuesPage.jsx';
import JobsPage from './pages/JobsPage.jsx';
import WorkersPage from './pages/WorkersPage.jsx';

// ── Auth Context ────────────────────────────
const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

// ── WebSocket Context ───────────────────────
const WSContext = createContext(null);
export const useWS = () => useContext(WSContext);

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isAuthenticated()) {
      auth.me()
        .then(({ data }) => setUser(data))
        .catch(() => clearAuth())
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (credentials) => {
    const { data } = await auth.login(credentials);
    setToken(data.accessToken);
    setRefreshToken(data.refreshToken);
    setUser(data.user);
    return data;
  };

  const register = async (credentials) => {
    const { data } = await auth.register(credentials);
    setToken(data.accessToken);
    setRefreshToken(data.refreshToken);
    setUser(data.user);
    return data;
  };

  const logout = async () => {
    try { await auth.logout(); } catch {}
    clearAuth();
    setUser(null);
  };

  if (loading) {
    return (
      <div className="loading-container" style={{ minHeight: '100vh' }}>
        <div className="spinner spinner-lg" />
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, login, register, logout }}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={user ? <Navigate to="/" /> : <LoginPage />} />
          <Route path="/*" element={user ? <AuthenticatedApp /> : <Navigate to="/login" />} />
        </Routes>
      </BrowserRouter>
    </AuthContext.Provider>
  );
}

function AuthenticatedApp() {
  const wsUrl = `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`;
  const ws = useWebSocket(wsUrl);

  return (
    <WSContext.Provider value={ws}>
      <div className="app-layout">
        <Sidebar />
        <Header connected={ws.connected} />
        <main className="main-content">
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/queues" element={<QueuesPage />} />
            <Route path="/jobs" element={<JobsPage />} />
            <Route path="/jobs/:queueId" element={<JobsPage />} />
            <Route path="/workers" element={<WorkersPage />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </WSContext.Provider>
  );
}

function Sidebar() {
  const { user, logout } = useAuth();
  const location = useLocation();

  const navItems = [
    { path: '/', icon: '📊', label: 'Dashboard' },
    { path: '/queues', icon: '📋', label: 'Queues' },
    { path: '/jobs', icon: '⚡', label: 'Jobs' },
    { path: '/workers', icon: '🖥️', label: 'Workers' },
  ];

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="sidebar-logo-icon">⏱️</div>
        <span className="sidebar-logo">ChronoQ</span>
      </div>

      <nav className="sidebar-nav">
        <div className="sidebar-section-label">Navigation</div>
        {navItems.map(({ path, icon, label }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              `nav-item ${isActive && (path === '/' ? location.pathname === '/' : true) ? 'active' : ''}`
            }
            end={path === '/'}
          >
            <span className="nav-item-icon">{icon}</span>
            {label}
          </NavLink>
        ))}

        <div className="sidebar-section-label" style={{ marginTop: 'auto' }}>System</div>
        <a href="/api/health" target="_blank" rel="noopener" className="nav-item">
          <span className="nav-item-icon">🏥</span>
          Health Check
        </a>
      </nav>

      <div className="sidebar-footer">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 500 }}>{user?.name}</div>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{user?.email}</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={logout} title="Logout">🚪</button>
        </div>
      </div>
    </aside>
  );
}

function Header({ connected }) {
  const location = useLocation();

  const titles = {
    '/': 'Dashboard',
    '/queues': 'Queue Management',
    '/jobs': 'Job Explorer',
    '/workers': 'Worker Monitoring',
  };

  const title = titles[location.pathname] || 'ChronoQ';

  return (
    <header className="header">
      <h1 className="header-title">{title}</h1>
      <div className="header-actions">
        <div className={`connection-status ${connected ? 'connected' : 'disconnected'}`}>
          <span className="connection-dot" />
          {connected ? 'Live' : 'Disconnected'}
        </div>
      </div>
    </header>
  );
}

export default App;
