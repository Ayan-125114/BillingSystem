import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { formatCurrency } from '../utils/formatters';

export default function CustomersPage({ user, settings, notify }) {
  const sym = settings.currency_symbol || '₹';
  const canAdjust = user.role === 'admin' || user.role === 'manager';

  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [ledgerData, setLedgerData] = useState(null);
  const [editModal, setEditModal] = useState(null); // null | { mode: 'create'|'edit', customer? }
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');

  const [adjTarget, setAdjTarget] = useState(null);
  const [adjPoints, setAdjPoints] = useState('');
  const [adjReason, setAdjReason] = useState('');

  async function loadCustomers(q = search) {
    try {
      const qs = q.trim() ? `?search=${encodeURIComponent(q.trim())}` : '';
      const res = await apiRequest(`/api/customers${qs}`);
      setCustomers(res.customers);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loadCustomers('');
  }, []);

  async function openLedger(id) {
    try {
      const res = await apiRequest(`/api/customers/${id}`);
      setLedgerData(res);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  function openCustomerForm(existing = null) {
    setEditModal(existing ? { mode: 'edit', customer: existing } : { mode: 'create' });
    setPhone(existing?.phone || '');
    setName(existing?.name || '');
  }

  async function submitCustomer(e) {
    e.preventDefault();
    try {
      if (editModal.mode === 'edit') {
        await apiRequest(`/api/customers/${editModal.customer.id}`, {
          method: 'PUT',
          body: JSON.stringify({ phone: phone.trim(), name: name.trim() })
        });
        notify('Customer updated');
      } else {
        await apiRequest('/api/customers', {
          method: 'POST',
          body: JSON.stringify({ phone: phone.trim(), name: name.trim() })
        });
        notify('Customer added');
      }
      setEditModal(null);
      loadCustomers(search);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function submitAdjust(e) {
    e.preventDefault();
    try {
      await apiRequest(`/api/customers/${adjTarget.id}/loyalty-adjust`, {
        method: 'POST',
        body: JSON.stringify({ points: Number(adjPoints), reason: adjReason.trim() })
      });
      notify('Loyalty points adjusted');
      setAdjTarget(null);
      setAdjPoints('');
      setAdjReason('');
      loadCustomers(search);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Customers &amp; Loyalty Points</h2>
          <p className="muted">Earn 10 points per {sym}1,000 shopping (1 point = {sym}1 discount). Mobile number required, name optional.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openCustomerForm(null)}>
          + Add Customer
        </button>
      </div>

      <div className="card">
        <div className="toolbar">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              loadCustomers(e.target.value);
            }}
            placeholder="Search by mobile number or customer name..."
          />
        </div>

        {!customers.length ? (
          <p className="muted">No customers found.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Mobile No.</th>
                <th>Name</th>
                <th>Loyalty Points (1 pt = {sym}1)</th>
                <th>Total Spent</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.phone}</strong>
                  </td>
                  <td>{c.name}</td>
                  <td>
                    <span className="badge badge-blue">
                      {c.loyalty_points} pts ({sym}
                      {c.loyalty_points})
                    </span>
                  </td>
                  <td>{formatCurrency(c.total_spent, sym)}</td>
                  <td className="actions-cell">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openLedger(c.id)}>
                      Loyalty History
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => openCustomerForm(c)}>
                      Edit
                    </button>
                    {canAdjust && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdjTarget(c)}>
                        Adjust Pts
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {ledgerData && (
        <div className="modal-overlay no-print" onClick={(e) => e.target === e.currentTarget && setLedgerData(null)}>
          <div className="modal-card modal-wide">
            <div className="modal-header">
              <h3>
                Loyalty History — {ledgerData.customer.name} ({ledgerData.customer.phone})
              </h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLedgerData(null)}>
                &times;
              </button>
            </div>
            <div className="modal-body stack-md">
              <div className="loyalty-banner" style={{ marginTop: 0 }}>
                Balance: <strong>{ledgerData.customer.loyalty_points} pts</strong> ({sym}
                {ledgerData.customer.loyalty_points}) &bull; Total Shopping:{' '}
                <strong>{formatCurrency(ledgerData.customer.total_spent, sym)}</strong>
              </div>

              <h4>Point Transactions</h4>
              {ledgerData.loyaltyHistory.length ? (
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Points</th>
                      <th>Balance</th>
                      <th>Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledgerData.loyaltyHistory.map((lt) => (
                      <tr key={lt.id}>
                        <td className="tiny">{lt.created_at}</td>
                        <td>
                          <span className="badge badge-slate">{lt.type}</span>
                        </td>
                        <td>
                          <strong style={{ color: lt.points >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                            {lt.points >= 0 ? '+' : ''}
                            {lt.points}
                          </strong>
                        </td>
                        <td>{lt.balance_after}</td>
                        <td className="tiny">{lt.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="muted">No loyalty transactions yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {editModal && (
        <div className="modal-overlay no-print" onClick={(e) => e.target === e.currentTarget && setEditModal(null)}>
          <div className="modal-card">
            <div className="modal-header">
              <h3>{editModal.mode === 'edit' ? 'Edit Customer' : 'Add Customer'}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditModal(null)}>
                &times;
              </button>
            </div>
            <form className="modal-body stack-md" onSubmit={submitCustomer}>
              <div className="field">
                <label htmlFor="c-phone">Mobile Number (Required)</label>
                <input id="c-phone" required value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="c-name">Customer Name (Optional)</label>
                <input id="c-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" />
              </div>
              <button type="submit" className="btn btn-primary">
                {editModal.mode === 'edit' ? 'Save Changes' : 'Add Customer'}
              </button>
            </form>
          </div>
        </div>
      )}

      {adjTarget && (
        <div className="modal-overlay no-print" onClick={(e) => e.target === e.currentTarget && setAdjTarget(null)}>
          <div className="modal-card">
            <div className="modal-header">
              <h3>Adjust Loyalty Points — {adjTarget.name}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdjTarget(null)}>
                &times;
              </button>
            </div>
            <form className="modal-body stack-md" onSubmit={submitAdjust}>
              <p className="muted">
                Current balance: <strong>{adjTarget.loyalty_points} pts</strong>.
              </p>
              <div className="field">
                <label htmlFor="adj-pts">Points (+ or -)</label>
                <input id="adj-pts" type="number" step="1" required value={adjPoints} onChange={(e) => setAdjPoints(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="adj-rsn">Reason</label>
                <input id="adj-rsn" required value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="e.g. Festival bonus" />
              </div>
              <button type="submit" className="btn btn-primary">
                Apply
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
