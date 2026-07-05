// ============================================
// ChronoQ — Dashboard Page
// ============================================

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { metrics, workers as workersApi } from '../api/client.js';
import { useWS } from '../App.jsx';

export default function DashboardPage() {
  const [overview, setOverview] = useState(null);
  const [throughput, setThroughput] = useState([]);
  const [workerData, setWorkerData] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const ws = useWS();

  const fetchData = useCallback(async () => {
    try {
      const [overviewRes, throughputRes, workersRes] = await Promise.all([
        metrics.overview(),
        metrics.throughput(24, 'hour'),
        workersApi.overview(),
      ]);
      setOverview(overviewRes.data);
      setThroughput(throughputRes.data.map((d) => ({
        ...d,
        time: new Date(d.time_bucket).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        completed: parseInt(d.completed),
        failed: parseInt(d.failed),
      })));
      setWorkerData(workersRes.data);
    } catch (err) {
      console.error('Dashboard fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 15000); // Refresh every 15s
    return () => clearInterval(interval);
  }, [fetchData]);

  // Listen for WebSocket events to trigger refresh
  useEffect(() => {
    if (!ws) return;
    const unsub = ws.subscribe('*', () => {
      // Debounced refresh on any event
      fetchData();
    });
    return unsub;
  }, [ws, fetchData]);

  if (loading) {
    return <div className="loading-container"><div className="spinner spinner-lg" /></div>;
  }

  const statCards = [
    { label: 'Total Jobs', value: overview?.total_jobs?.toLocaleString() || '0', color: 'cyan', detail: `${overview?.total_executions_24h || 0} executions (24h)` },
    { label: 'Success Rate', value: `${overview?.success_rate || 100}%`, color: 'green', detail: `${overview?.completed_today || 0} completed today` },
    { label: 'Active Queues', value: overview?.active_queues || '0', color: 'purple', detail: `${overview?.failed_today || 0} failed today` },
    { label: 'Online Workers', value: workerData?.summary?.online || '0', color: 'blue', detail: `${workerData?.summary?.total_active_jobs || 0} active jobs` },
    { label: 'Avg Execution', value: `${overview?.avg_execution_ms || 0}ms`, color: 'amber', detail: 'Last 24 hours' },
    { label: 'DLQ Pending', value: overview?.dlq_pending || '0', color: 'red', detail: 'Needs attention' },
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Real-time overview of your job scheduling platform</p>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="stats-grid">
        {statCards.map((card) => (
          <div key={card.label} className={`stat-card ${card.color}`}>
            <div className="stat-label">{card.label}</div>
            <div className="stat-value">{card.value}</div>
            <div className="stat-detail">{card.detail}</div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid-2" style={{ marginBottom: 'var(--space-8)' }}>
        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">Job Throughput</div>
              <div className="card-subtitle">Completed vs failed jobs (last 24h)</div>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={throughput}>
              <defs>
                <linearGradient id="colorCompleted" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorFailed" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
              <XAxis dataKey="time" tick={{ fill: '#64748b', fontSize: 11 }} />
              <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
              <Tooltip content={<CustomTooltip />} />
              <Legend />
              <Area type="monotone" dataKey="completed" stroke="#10b981" fill="url(#colorCompleted)" strokeWidth={2} name="Completed" />
              <Area type="monotone" dataKey="failed" stroke="#ef4444" fill="url(#colorFailed)" strokeWidth={2} name="Failed" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">Job Status Distribution</div>
              <div className="card-subtitle">Current job counts by status</div>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={formatStatusData(overview?.jobs_by_status)}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
              <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 11 }} />
              <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="count" radius={[4, 4, 0, 0]} name="Jobs">
                {formatStatusData(overview?.jobs_by_status).map((entry, i) => (
                  <rect key={i} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Workers Quick View */}
      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">Worker Fleet</div>
            <div className="card-subtitle">
              {workerData?.summary?.online || 0} online · {workerData?.summary?.total_active_jobs || 0} active jobs · {workerData?.summary?.total_concurrency || 0} total capacity
            </div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/workers')}>View All</button>
        </div>

        {workerData?.workers?.length > 0 ? (
          <div className="worker-grid">
            {workerData.workers.slice(0, 6).map((w) => (
              <div key={w.id} className="worker-card">
                <div className="worker-card-header">
                  <span className="worker-hostname">{w.hostname}</span>
                  <span className={`badge badge-${w.status}`}>
                    <span className="badge-dot" />
                    {w.status}
                  </span>
                </div>
                <div className="worker-meta">
                  <div>
                    <div className="worker-meta-label">Active Jobs</div>
                    <div className="worker-meta-value">{w.active_jobs} / {w.concurrency}</div>
                  </div>
                  <div>
                    <div className="worker-meta-label">Last Heartbeat</div>
                    <div className="worker-meta-value">{timeAgo(w.last_heartbeat_at)}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-state-icon">🖥️</div>
            <div className="empty-state-title">No workers registered</div>
            <p className="text-sm text-muted">Start a worker with: npm run dev:worker</p>
          </div>
        )}
      </div>
    </div>
  );
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload) return null;
  return (
    <div className="custom-tooltip">
      <div className="custom-tooltip-label">{label}</div>
      {payload.map((p, i) => (
        <div key={i} className="custom-tooltip-item" style={{ color: p.color }}>
          {p.name}: {p.value}
        </div>
      ))}
    </div>
  );
}

function formatStatusData(statusObj) {
  if (!statusObj) return [];
  const colors = {
    queued: '#06b6d4', scheduled: '#f59e0b', claimed: '#6366f1',
    running: '#8b5cf6', completed: '#10b981', failed: '#ef4444',
    dead: '#dc2626', cancelled: '#78716c',
  };
  return Object.entries(statusObj).map(([name, count]) => ({
    name, count, color: colors[name] || '#64748b',
  }));
}

function timeAgo(dateStr) {
  if (!dateStr) return 'N/A';
  const diff = Date.now() - new Date(dateStr).getTime();
  if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  return `${Math.floor(diff / 3600000)}h ago`;
}
