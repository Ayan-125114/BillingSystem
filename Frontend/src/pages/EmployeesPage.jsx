import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

export default function EmployeesPage({ notify }) {
  const [users, setUsers] = useState([]);
  const [modalMode, setModalMode] = useState(null); // null | { mode: 'create'|'edit', user? }
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('employee');
  const [isActive, setIsActive] = useState('1');
  const [password, setPassword] = useState('');

  async function loadUsers() {
    try {
      const res = await apiRequest('/api/users');
      setUsers(res.users);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  function openForm(existing = null) {
    setModalMode(existing ? { mode: 'edit', user: existing } : { mode: 'create' });
    setUsername(existing?.username || '');
    setFullName(existing?.full_name || '');
    setPhone(existing?.phone || '');
    setRole(existing?.role || 'employee');
    setIsActive(existing ? (existing.is_active ? '1' : '0') : '1');
    setPassword('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    try {
      if (modalMode.mode === 'edit') {
        const payload = {
          fullName: fullName.trim(),
          phone: phone.trim(),
          role,
          isActive: isActive === '1'
        };
        if (password) payload.newPassword = password;
        await apiRequest(`/api/users/${modalMode.user.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload)
        });
        notify('Employee updated');
      } else {
        await apiRequest('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            username: username.trim(),
            fullName: fullName.trim(),
            phone: phone.trim(),
            role,
            password
          })
        });
        notify('Employee added');
      }
      setModalMode(null);
      loadUsers();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Add &amp; Manage Employees (Admin)</h2>
          <p className="muted">Add shop employees, assign roles (admin, manager, employee), or reset passwords</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openForm(null)}>
          + Add Employee
        </button>
      </div>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Username</th>
              <th>Full Name</th>
              <th>Phone</th>
              <th>Role</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <strong>{u.username}</strong>
                </td>
                <td>{u.full_name}</td>
                <td>{u.phone || '-'}</td>
                <td>
                  <span className="badge badge-blue">{u.role}</span>
                </td>
                <td>
                  {u.is_active ? <span className="badge badge-green">Active</span> : <span className="badge badge-red">Disabled</span>}
                </td>
                <td>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openForm(u)}>
                    Edit / Reset Password
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalMode && (
        <div className="modal-overlay no-print" onClick={(e) => e.target === e.currentTarget && setModalMode(null)}>
          <div className="modal-card">
            <div className="modal-header">
              <h3>{modalMode.mode === 'edit' ? `Edit Employee — ${modalMode.user.username}` : 'Add New Employee'}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalMode(null)}>
                &times;
              </button>
            </div>
            <form className="modal-body stack-md" onSubmit={handleSubmit}>
              {modalMode.mode === 'create' && (
                <div className="field">
                  <label htmlFor="emp-u">Username</label>
                  <input id="emp-u" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. anita" />
                </div>
              )}
              <div className="split-2">
                <div className="field">
                  <label htmlFor="emp-fn">Full Name</label>
                  <input id="emp-fn" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="emp-ph">Phone (Optional)</label>
                  <input id="emp-ph" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
              </div>
              <div className="split-2">
                <div className="field">
                  <label htmlFor="emp-role">Role</label>
                  <select id="emp-role" value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="employee">employee (Starts on Billing)</option>
                    <option value="manager">manager</option>
                    <option value="admin">admin (Owner)</option>
                  </select>
                </div>
                {modalMode.mode === 'edit' && (
                  <div className="field">
                    <label htmlFor="emp-active">Status</label>
                    <select id="emp-active" value={isActive} onChange={(e) => setIsActive(e.target.value)}>
                      <option value="1">Active</option>
                      <option value="0">Disabled</option>
                    </select>
                  </div>
                )}
              </div>
              <div className="field">
                <label htmlFor="emp-pw">
                  {modalMode.mode === 'edit' ? 'Reset Password (leave blank to keep)' : 'Password (min 8 chars)'}
                </label>
                <input
                  id="emp-pw"
                  type="password"
                  required={modalMode.mode === 'create'}
                  minLength={modalMode.mode === 'create' ? 8 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary">
                {modalMode.mode === 'edit' ? 'Save Employee' : 'Add Employee'}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
