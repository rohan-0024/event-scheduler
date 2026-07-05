// ============================================
// ChronoQ — Jobs Page (Explorer)
// ============================================

import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { jobs as jobsApi, queues as queuesApi, orgs } from '../api/client.js';
import { useWS } from '../App.jsx';

const STATUS_FILTERS = ['all', 'queued', 'scheduled', 'claimed', 'running', 'completed', 'failed', 'dead', 'cancelled'];

export default function JobsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [jobList, setJobList] = useState([]);
  const [queueList, setQueueList] = useState([]);
  const [selectedQueue, setSelectedQueue] = useState(searchParams.get('queueId') || '');
  const [statusFilter, setStatusFilter] = useState('all');
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [selectedJob, setSelectedJob] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const ws = useWS();

  // Load available queues
  useEffect(() => {
    (async () => {
      try {
        const orgsRes = await orgs.list();
        if (orgsRes.data?.length > 0) {
          const projectsRes = await orgs.projects(orgsRes.data[0].id);
          if (projectsRes.data?.length > 0) {
            const res = await queuesApi.list(projectsRes.data[0].id);
            setQueueList(res.data || []);
            if (!selectedQueue && res.data?.length > 0) {
              setSelectedQueue(res.data[0].id);
            }
          }
        }
      } catch {}
    })();
  }, []);

  const fetchJobs = useCallback(async () => {
    if (!selectedQueue) { setLoading(false); return; }
    try {
      const params = new URLSearchParams();
      params.set('page', pagination.page);
      params.set('limit', '25');
      if (statusFilter !== 'all') params.set('status', statusFilter);
      params.set('sort', 'created_at');
      params.set('order', 'desc');

      const res = await jobsApi.list(selectedQueue, params.toString());
      setJobList(res.data || []);
      setPagination((p) => ({
        ...p,
        total: res.pagination?.total || 0,
        totalPages: res.pagination?.totalPages || 0,
      }));
    } catch (err) {
      console.error('Failed to fetch jobs:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedQueue, statusFilter, pagination.page]);

  useEffect(() => { fetchJobs(); }, [fetchJobs]);

  // WebSocket live updates
  useEffect(() => {
    if (!ws) return;
    return ws.subscribe('*', () => fetchJobs());
  }, [ws, fetchJobs]);

  const handleRetry = async (jobId) => {
    try {
      await jobsApi.retry(jobId);
      fetchJobs();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleCancel = async (jobId) => {
    try {
      await jobsApi.cancel(jobId);
      fetchJobs();
    } catch (err) {
      alert(err.message);
    }
  };

  const viewJobDetail = async (jobId) => {
    try {
      const res = await jobsApi.get(jobId);
      setSelectedJob(res.data);
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Job Explorer</h1>
          <p className="page-subtitle">Browse, filter, and manage jobs across all queues</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="btn btn-primary" onClick={() => setShowCreate(true)} disabled={!selectedQueue}>
            + Create Job
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="filters-bar">
        <select
          className="form-input"
          style={{ width: '240px' }}
          value={selectedQueue}
          onChange={(e) => { setSelectedQueue(e.target.value); setPagination((p) => ({ ...p, page: 1 })); }}
        >
          <option value="">Select Queue</option>
          {queueList.map((q) => (
            <option key={q.id} value={q.id}>{q.name}</option>
          ))}
        </select>

        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              className={`filter-chip ${statusFilter === s ? 'active' : ''}`}
              onClick={() => { setStatusFilter(s); setPagination((p) => ({ ...p, page: 1 })); }}
            >
              {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Jobs Table */}
      {loading ? (
        <div className="loading-container"><div className="spinner spinner-lg" /></div>
      ) : jobList.length > 0 ? (
        <>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Job ID</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Attempts</th>
                  <th>Created</th>
                  <th>Duration</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {jobList.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <span
                        className="td-id"
                        style={{ cursor: 'pointer', color: 'var(--accent-primary)' }}
                        onClick={() => viewJobDetail(job.id)}
                      >
                        {job.id.substring(0, 8)}...
                      </span>
                    </td>
                    <td><span className="badge badge-scheduled" style={{ textTransform: 'none' }}>{job.type}</span></td>
                    <td><span className={`badge badge-${job.status}`}><span className="badge-dot" />{job.status}</span></td>
                    <td>{job.priority}</td>
                    <td>{job.attempt_number} / {job.max_retries}</td>
                    <td className="text-xs text-muted">{new Date(job.created_at).toLocaleString()}</td>
                    <td className="text-xs">
                      {job.completed_at && job.started_at
                        ? `${new Date(job.completed_at) - new Date(job.started_at)}ms`
                        : '—'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        {['failed', 'dead', 'cancelled'].includes(job.status) && (
                          <button className="btn btn-sm btn-secondary" onClick={() => handleRetry(job.id)}>↻ Retry</button>
                        )}
                        {['queued', 'scheduled'].includes(job.status) && (
                          <button className="btn btn-sm btn-danger" onClick={() => handleCancel(job.id)}>✕ Cancel</button>
                        )}
                        <button className="btn btn-sm btn-ghost" onClick={() => viewJobDetail(job.id)}>Detail</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="pagination">
            <span>Showing {jobList.length} of {pagination.total} jobs</span>
            <div className="pagination-buttons">
              <button
                className="btn btn-sm btn-secondary"
                disabled={pagination.page <= 1}
                onClick={() => setPagination((p) => ({ ...p, page: p.page - 1 }))}
              >← Prev</button>
              <span className="text-sm" style={{ padding: '4px 12px' }}>
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                className="btn btn-sm btn-secondary"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPagination((p) => ({ ...p, page: p.page + 1 }))}
              >Next →</button>
            </div>
          </div>
        </>
      ) : (
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon">⚡</div>
            <div className="empty-state-title">No jobs found</div>
            <p className="text-sm text-muted">
              {selectedQueue ? 'Create your first job or change the filter' : 'Select a queue to view jobs'}
            </p>
          </div>
        </div>
      )}

      {/* Job Detail Modal */}
      {selectedJob && (
        <JobDetailModal job={selectedJob} onClose={() => setSelectedJob(null)} onRetry={handleRetry} />
      )}

      {/* Create Job Modal */}
      {showCreate && selectedQueue && (
        <CreateJobModal queueId={selectedQueue} onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); fetchJobs(); }} />
      )}
    </div>
  );
}

function JobDetailModal({ job, onClose, onRetry }) {
  const [logs, setLogs] = useState([]);
  const [executions, setExecutions] = useState([]);
  const [tab, setTab] = useState('detail');

  useEffect(() => {
    if (job) {
      jobsApi.logs(job.id).then((r) => setLogs(r.data || [])).catch(() => {});
      setExecutions(job.executions || []);
    }
  }, [job]);

  const payload = typeof job.payload === 'string' ? JSON.parse(job.payload) : job.payload;
  const result = job.result ? (typeof job.result === 'string' ? JSON.parse(job.result) : job.result) : null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: '720px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Job Detail</h2>
            <div className="text-xs text-mono text-muted">{job.id}</div>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span className={`badge badge-${job.status}`}><span className="badge-dot" />{job.status}</span>
            <button className="btn btn-ghost btn-icon" onClick={onClose}>✕</button>
          </div>
        </div>

        <div className="tabs" style={{ paddingLeft: '24px' }}>
          {['detail', 'logs', 'executions'].map((t) => (
            <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        <div className="modal-body" style={{ maxHeight: '500px', overflowY: 'auto' }}>
          {tab === 'detail' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' }}>
                <InfoRow label="Type" value={job.type} />
                <InfoRow label="Queue" value={job.queue_name || job.queue_id?.substring(0, 8)} />
                <InfoRow label="Priority" value={job.priority} />
                <InfoRow label="Attempts" value={`${job.attempt_number} / ${job.max_retries}`} />
                <InfoRow label="Created" value={new Date(job.created_at).toLocaleString()} />
                <InfoRow label="Started" value={job.started_at ? new Date(job.started_at).toLocaleString() : '—'} />
                <InfoRow label="Completed" value={job.completed_at ? new Date(job.completed_at).toLocaleString() : '—'} />
                {job.idempotency_key && <InfoRow label="Idempotency Key" value={job.idempotency_key} />}
              </div>

              <h4 style={{ marginBottom: '8px', fontSize: 'var(--font-size-sm)' }}>Payload</h4>
              <pre style={{
                background: 'var(--bg-primary)', padding: '12px', borderRadius: '8px',
                fontSize: 'var(--font-size-xs)', overflow: 'auto', maxHeight: '200px',
                fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)'
              }}>
                {JSON.stringify(payload, null, 2)}
              </pre>

              {result && (
                <>
                  <h4 style={{ marginBottom: '8px', marginTop: '16px', fontSize: 'var(--font-size-sm)' }}>Result</h4>
                  <pre style={{
                    background: 'var(--bg-primary)', padding: '12px', borderRadius: '8px',
                    fontSize: 'var(--font-size-xs)', overflow: 'auto', maxHeight: '200px',
                    fontFamily: 'var(--font-mono)', color: 'var(--color-success)'
                  }}>
                    {JSON.stringify(result, null, 2)}
                  </pre>
                </>
              )}
            </div>
          )}

          {tab === 'logs' && (
            <div className="timeline">
              {logs.length > 0 ? logs.map((log) => (
                <div key={log.id} className="timeline-item">
                  <div className={`timeline-dot ${log.level === 'error' ? 'error' : log.level === 'warn' ? 'warning' : 'success'}`} />
                  <div className="timeline-time">{new Date(log.created_at).toLocaleString()} · {log.level.toUpperCase()}</div>
                  <div className="timeline-message">{log.message}</div>
                </div>
              )) : (
                <div className="text-sm text-muted">No logs available</div>
              )}
            </div>
          )}

          {tab === 'executions' && (
            <div>
              {executions.length > 0 ? (
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Attempt</th>
                        <th>Status</th>
                        <th>Worker</th>
                        <th>Duration</th>
                        <th>Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {executions.map((e) => (
                        <tr key={e.id}>
                          <td>#{e.attempt_number}</td>
                          <td><span className={`badge badge-${e.status}`}>{e.status}</span></td>
                          <td className="text-xs">{e.worker_hostname || e.worker_id?.substring(0, 8) || '—'}</td>
                          <td>{e.duration_ms ? `${e.duration_ms}ms` : '—'}</td>
                          <td className="text-xs text-error truncate" style={{ maxWidth: '200px' }}>
                            {e.error_message || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-sm text-muted">No executions yet</div>
              )}
            </div>
          )}
        </div>

        {['failed', 'dead', 'cancelled'].includes(job.status) && (
          <div className="modal-footer">
            <button className="btn btn-primary" onClick={() => { onRetry(job.id); onClose(); }}>
              ↻ Retry Job
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className="text-sm" style={{ fontWeight: 500 }}>{value}</div>
    </div>
  );
}

function CreateJobModal({ queueId, onClose, onCreated }) {
  const [form, setForm] = useState({
    type: 'default',
    priority: 5,
    payload: '{\n  "message": "Hello from ChronoQ!",\n  "duration_ms": 2000\n}',
    scheduled_at: '',
    max_retries: 3,
  });
  const [mode, setMode] = useState('immediate');
  const [batchCount, setBatchCount] = useState(5);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      let payload;
      try { payload = JSON.parse(form.payload); } catch { throw new Error('Invalid JSON payload'); }

      if (mode === 'batch') {
        const batchJobs = Array.from({ length: batchCount }, (_, i) => ({
          type: form.type,
          priority: form.priority,
          payload: { ...payload, batch_index: i },
          max_retries: form.max_retries,
        }));
        await jobsApi.createBatch(queueId, { jobs: batchJobs });
      } else {
        await jobsApi.create(queueId, {
          type: form.type,
          priority: form.priority,
          payload,
          max_retries: form.max_retries,
          scheduled_at: mode === 'scheduled' && form.scheduled_at ? form.scheduled_at : undefined,
        });
      }
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: '600px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Create Job</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && <div className="form-error">{error}</div>}

            {/* Mode tabs */}
            <div className="tabs" style={{ marginBottom: '20px' }}>
              {['immediate', 'scheduled', 'batch'].map((m) => (
                <button key={m} type="button" className={`tab ${mode === m ? 'active' : ''}`} onClick={() => setMode(m)}>
                  {m.charAt(0).toUpperCase() + m.slice(1)}
                </button>
              ))}
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label" htmlFor="job-type">Job Type</label>
                <select id="job-type" className="form-input" value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  <option value="default">Default</option>
                  <option value="http_webhook">HTTP Webhook</option>
                  <option value="compute">Compute</option>
                  <option value="email">Email</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="job-priority">Priority</label>
                <input id="job-priority" className="form-input" type="number" min="0" max="10"
                  value={form.priority} onChange={(e) => setForm({ ...form, priority: parseInt(e.target.value) })} />
              </div>
            </div>

            {mode === 'scheduled' && (
              <div className="form-group">
                <label className="form-label" htmlFor="job-scheduled">Schedule At</label>
                <input id="job-scheduled" className="form-input" type="datetime-local"
                  value={form.scheduled_at} onChange={(e) => setForm({ ...form, scheduled_at: e.target.value })} />
              </div>
            )}

            {mode === 'batch' && (
              <div className="form-group">
                <label className="form-label" htmlFor="batch-count">Batch Size</label>
                <input id="batch-count" className="form-input" type="number" min="1" max="100"
                  value={batchCount} onChange={(e) => setBatchCount(parseInt(e.target.value))} />
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="job-payload">Payload (JSON)</label>
              <textarea
                id="job-payload"
                className="form-input"
                rows="5"
                style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--font-size-xs)' }}
                value={form.payload}
                onChange={(e) => setForm({ ...form, payload: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="job-retries">Max Retries</label>
              <input id="job-retries" className="form-input" type="number" min="0" max="50"
                value={form.max_retries} onChange={(e) => setForm({ ...form, max_retries: parseInt(e.target.value) })} />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating...' : mode === 'batch' ? `Create ${batchCount} Jobs` : 'Create Job'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
