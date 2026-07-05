// ============================================
// ChronoQ — Workers Page
// ============================================

import React, { useState, useEffect, useCallback } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { workers as workersApi } from '../api/client.js';
import { useWS } from '../App.jsx';

export default function WorkersPage() {
  const [workerData, setWorkerData] = useState(null);
  const [selectedWorker, setSelectedWorker] = useState(null);
  const [loading, setLoading] = useState(true);
  const ws = useWS();

  const fetchWorkers = useCallback(async () => {
    try {
      const res = await workersApi.overview();
      setWorkerData(res.data);
    } catch (err) {
      console.error('Failed to fetch workers:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWorkers();
    const interval = setInterval(fetchWorkers, 10000);
    return () => clearInterval(interval);
  }, [fetchWorkers]);

  useEffect(() => {
    if (!ws) return;
    return ws.subscribe('*', fetchWorkers);
  }, [ws, fetchWorkers]);

  const viewWorkerDetail = async (workerId) => {
    try {
      const res = await workersApi.get(workerId);
      setSelectedWorker(res.data);
    } catch (err) {
      alert(err.message);
    }
  };

  if (loading) {
    return <div className="loading-container"><div className="spinner spinner-lg" /></div>;
  }

  const { workers = [], summary = {} } = workerData || {};

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Worker Monitoring</h1>
          <p className="page-subtitle">Monitor your distributed worker fleet in real-time</p>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="stats-grid">
        <div className="stat-card green">
          <div className="stat-label">Online Workers</div>
          <div className="stat-value">{summary.online || 0}</div>
          <div className="stat-detail">of {summary.total || 0} total</div>
        </div>
        <div className="stat-card purple">
          <div className="stat-label">Active Jobs</div>
          <div className="stat-value">{summary.total_active_jobs || 0}</div>
          <div className="stat-detail">across all workers</div>
        </div>
        <div className="stat-card cyan">
          <div className="stat-label">Total Capacity</div>
          <div className="stat-value">{summary.total_concurrency || 0}</div>
          <div className="stat-detail">concurrent job slots</div>
        </div>
        <div className="stat-card amber">
          <div className="stat-label">Utilization</div>
          <div className="stat-value">
            {summary.total_concurrency
              ? `${Math.round((summary.total_active_jobs / summary.total_concurrency) * 100)}%`
              : '0%'}
          </div>
          <div className="stat-detail">worker capacity used</div>
        </div>
      </div>

      {/* Worker Grid */}
      {workers.length > 0 ? (
        <div className="worker-grid">
          {workers.map((w) => (
            <div key={w.id} className="worker-card" onClick={() => viewWorkerDetail(w.id)} style={{ cursor: 'pointer' }}>
              <div className="worker-card-header">
                <span className="worker-hostname">{w.hostname}</span>
                <span className={`badge badge-${w.status}`}>
                  <span className="badge-dot" />
                  {w.status}
                </span>
              </div>

              <div className="worker-meta">
                <div>
                  <div className="worker-meta-label">PID</div>
                  <div className="worker-meta-value">{w.pid}</div>
                </div>
                <div>
                  <div className="worker-meta-label">Active / Capacity</div>
                  <div className="worker-meta-value">{w.active_jobs} / {w.concurrency}</div>
                </div>
                <div>
                  <div className="worker-meta-label">Last Heartbeat</div>
                  <div className="worker-meta-value">{timeAgo(w.last_heartbeat_at)}</div>
                </div>
                <div>
                  <div className="worker-meta-label">Registered</div>
                  <div className="worker-meta-value">{timeAgo(w.registered_at)}</div>
                </div>
              </div>

              {/* Utilization bar */}
              <div style={{ marginTop: '12px' }}>
                <div style={{
                  height: '4px',
                  background: 'var(--bg-tertiary)',
                  borderRadius: '2px',
                  overflow: 'hidden',
                }}>
                  <div style={{
                    height: '100%',
                    width: `${w.concurrency ? (w.active_jobs / w.concurrency) * 100 : 0}%`,
                    background: w.active_jobs / w.concurrency > 0.8 ? 'var(--color-warning)' : 'var(--accent-primary)',
                    borderRadius: '2px',
                    transition: 'width 0.3s ease',
                  }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon">🖥️</div>
            <div className="empty-state-title">No workers registered</div>
            <p className="text-sm text-muted">
              Start a worker instance:<br />
              <code style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-primary)' }}>
                npm run dev:worker
              </code>
            </p>
          </div>
        </div>
      )}

      {/* Worker Detail Modal */}
      {selectedWorker && (
        <WorkerDetailModal worker={selectedWorker} onClose={() => setSelectedWorker(null)} />
      )}
    </div>
  );
}

function WorkerDetailModal({ worker, onClose }) {
  const heartbeats = (worker.heartbeats || []).slice(0, 30).reverse();

  const chartData = heartbeats.map((h) => ({
    time: new Date(h.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    active_jobs: h.active_jobs,
    cpu: h.cpu_usage,
    memory: h.memory_usage,
  }));

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: '720px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">{worker.hostname}</h2>
            <div className="text-xs text-mono text-muted">PID: {worker.pid} · ID: {worker.id.substring(0, 12)}...</div>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span className={`badge badge-${worker.status}`}><span className="badge-dot" />{worker.status}</span>
            <button className="btn btn-ghost btn-icon" onClick={onClose}>✕</button>
          </div>
        </div>

        <div className="modal-body">
          {/* Resource usage chart */}
          {chartData.length > 0 && (
            <div style={{ marginBottom: '24px' }}>
              <h4 style={{ fontSize: 'var(--font-size-sm)', marginBottom: '12px' }}>Resource Usage (Recent Heartbeats)</h4>
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="time" tick={{ fill: '#64748b', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                    }}
                  />
                  <Line type="monotone" dataKey="active_jobs" stroke="#06b6d4" strokeWidth={2} dot={false} name="Active Jobs" />
                  <Line type="monotone" dataKey="cpu" stroke="#f59e0b" strokeWidth={2} dot={false} name="CPU Load" />
                  <Line type="monotone" dataKey="memory" stroke="#8b5cf6" strokeWidth={2} dot={false} name="Memory %" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Active Jobs */}
          {worker.active_jobs_detail?.length > 0 && (
            <div>
              <h4 style={{ fontSize: 'var(--font-size-sm)', marginBottom: '12px' }}>Currently Running Jobs</h4>
              <div className="table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Job ID</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Started</th>
                    </tr>
                  </thead>
                  <tbody>
                    {worker.active_jobs_detail.map((j) => (
                      <tr key={j.id}>
                        <td className="td-id">{j.id.substring(0, 8)}...</td>
                        <td>{j.type}</td>
                        <td><span className={`badge badge-${j.status}`}>{j.status}</span></td>
                        <td className="text-xs">{j.started_at ? new Date(j.started_at).toLocaleTimeString() : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function timeAgo(dateStr) {
  if (!dateStr) return 'N/A';
  const diff = Date.now() - new Date(dateStr).getTime();
  if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  return `${Math.floor(diff / 3600000)}h ago`;
}
