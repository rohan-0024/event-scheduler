// ============================================
// ChronoQ — Queues Page
// ============================================

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { queues as queuesApi, orgs, retryPolicies } from '../api/client.js';

export default function QueuesPage() {
  const [queueList, setQueueList] = useState([]);
  const [projectId, setProjectId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [policies, setPolicies] = useState([]);
  const navigate = useNavigate();

  const fetchQueues = useCallback(async () => {
    try {
      // Get user's org and first project
      const orgsRes = await orgs.list();
      if (orgsRes.data?.length > 0) {
        const org = orgsRes.data[0];
        const projectsRes = await orgs.projects(org.id);
        if (projectsRes.data?.length > 0) {
          const pid = projectsRes.data[0].id;
          setProjectId(pid);
          const res = await queuesApi.list(pid);
          setQueueList(res.data || []);
        }
      }
    } catch (err) {
      console.error('Failed to fetch queues:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchQueues();
    retryPolicies.list().then((r) => setPolicies(r.data || [])).catch(() => {});
  }, [fetchQueues]);

  const handlePauseResume = async (queue) => {
    try {
      if (queue.status === 'active') {
        await queuesApi.pause(queue.id);
      } else {
        await queuesApi.resume(queue.id);
      }
      fetchQueues();
    } catch (err) {
      alert(err.message);
    }
  };

  if (loading) {
    return <div className="loading-container"><div className="spinner spinner-lg" /></div>;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Queue Management</h1>
          <p className="page-subtitle">Configure and monitor your job queues</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
          + Create Queue
        </button>
      </div>

      {queueList.length > 0 ? (
        <div className="worker-grid">
          {queueList.map((q) => (
            <div key={q.id} className="card" style={{ cursor: 'pointer' }} onClick={() => navigate(`/jobs?queueId=${q.id}`)}>
              <div className="card-header">
                <div>
                  <div className="card-title">{q.name}</div>
                  <div className="card-subtitle">Priority: {q.priority} · Concurrency: {q.concurrency_limit}</div>
                </div>
                <span className={`badge badge-${q.status}`}>
                  <span className="badge-dot" />
                  {q.status}
                </span>
              </div>

              {/* Job counts grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '16px' }}>
                <MiniStat label="Queued" value={q.job_counts?.queued || 0} color="var(--color-queued)" />
                <MiniStat label="Running" value={q.job_counts?.running || 0} color="var(--color-running)" />
                <MiniStat label="Done" value={q.job_counts?.completed || 0} color="var(--color-completed)" />
                <MiniStat label="Failed" value={q.job_counts?.failed || 0} color="var(--color-failed)" />
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  className={`btn btn-sm ${q.status === 'active' ? 'btn-secondary' : 'btn-primary'}`}
                  onClick={(e) => { e.stopPropagation(); handlePauseResume(q); }}
                >
                  {q.status === 'active' ? '⏸ Pause' : '▶ Resume'}
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={(e) => { e.stopPropagation(); navigate(`/jobs?queueId=${q.id}`); }}
                >
                  View Jobs →
                </button>
              </div>

              {q.retry_policy_name && (
                <div className="text-xs text-muted" style={{ marginTop: '12px' }}>
                  Retry: {q.retry_policy_name} ({q.retry_strategy})
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon">📋</div>
            <div className="empty-state-title">No queues yet</div>
            <p className="text-sm text-muted">Create your first queue to start scheduling jobs</p>
            <button className="btn btn-primary" style={{ marginTop: '16px' }} onClick={() => setShowCreate(true)}>
              Create Queue
            </button>
          </div>
        </div>
      )}

      {/* Create Queue Modal */}
      {showCreate && (
        <CreateQueueModal
          projectId={projectId}
          policies={policies}
          onClose={() => setShowCreate(false)}
          onCreated={() => { setShowCreate(false); fetchQueues(); }}
        />
      )}
    </div>
  );
}

function MiniStat({ label, value, color }) {
  return (
    <div style={{ textAlign: 'center', padding: '8px', background: 'var(--bg-tertiary)', borderRadius: '8px' }}>
      <div style={{ fontSize: 'var(--font-size-xl)', fontWeight: 700, color }}>{value}</div>
      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{label}</div>
    </div>
  );
}

function CreateQueueModal({ projectId, policies, onClose, onCreated }) {
  const [form, setForm] = useState({
    name: '',
    priority: 5,
    concurrency_limit: 10,
    retry_policy_id: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await queuesApi.create(projectId, {
        ...form,
        retry_policy_id: form.retry_policy_id || undefined,
      });
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Create Queue</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && <div className="form-error">{error}</div>}

            <div className="form-group">
              <label className="form-label" htmlFor="queue-name">Queue Name</label>
              <input id="queue-name" className="form-input" placeholder="e.g., Email Notifications"
                value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label" htmlFor="queue-priority">Priority (0-10)</label>
                <input id="queue-priority" className="form-input" type="number" min="0" max="10"
                  value={form.priority} onChange={(e) => setForm({ ...form, priority: parseInt(e.target.value) })} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="queue-concurrency">Concurrency Limit</label>
                <input id="queue-concurrency" className="form-input" type="number" min="1" max="1000"
                  value={form.concurrency_limit} onChange={(e) => setForm({ ...form, concurrency_limit: parseInt(e.target.value) })} />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="queue-retry">Retry Policy</label>
              <select id="queue-retry" className="form-input"
                value={form.retry_policy_id} onChange={(e) => setForm({ ...form, retry_policy_id: e.target.value })}>
                <option value="">None</option>
                {policies.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.strategy})</option>
                ))}
              </select>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Queue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
