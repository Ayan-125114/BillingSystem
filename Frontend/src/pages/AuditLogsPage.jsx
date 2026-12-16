import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

export default function AuditLogsPage({ notify }) {
  const [logs, setLogs] = useState([]);

  async function loadLogs() {
    try {
      const res = await apiRequest('/api/audit-logs?limit=150');
      setLogs(res.logs);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loadLogs();
  }, []);

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Security &amp; Audit Logs</h2>
          <p className="muted">Complete log of logins, bills, reprints, stock additions, purchase returns, and access denials</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={loadLogs}>
          Refresh
        </button>
      </div>

      <div className="card">
        {!logs.length ? (
          <p className="muted">No audit logs found.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>User</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="tiny">{l.created_at}</td>
                  <td>{l.username || '-'}</td>
                  <td>
                    <span
                      className={`badge ${
                        l.action.includes('FAIL') || l.action.includes('DENIED') ? 'badge-red' : 'badge-slate'
                      }`}
                    >
                      {l.action}
                    </span>
                  </td>
                  <td>
                    {l.entity_type} {l.entity_id ? `#${l.entity_id}` : ''}
                  </td>
                  <td className="tiny">
                    <code>{l.details || ''}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
