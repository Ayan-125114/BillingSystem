import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { formatCurrency } from '../utils/formatters';

export default function PerformancePage({ settings, notify }) {
  const sym = settings.currency_symbol || '₹';
  const [period, setPeriod] = useState('all');
  const [rows, setRows] = useState([]);

  useEffect(() => {
    apiRequest(`/api/employees/performance?period=${encodeURIComponent(period)}`)
      .then((res) => setRows(res.performance))
      .catch((err) => notify(err.message, 'error'));
  }, [period]);

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Employee Sales Performance</h2>
          <p className="muted">Track bills made, clothes sold, discounts given, and total sales per employee</p>
        </div>
        <select className="compact-input" value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="today">Today</option>
          <option value="month">This Month</option>
          <option value="year">This Year</option>
          <option value="all">All Time</option>
        </select>
      </div>

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Employee</th>
              <th>Username</th>
              <th>Role</th>
              <th>Status</th>
              <th>Bills Made</th>
              <th>Clothes Sold (Pcs)</th>
              <th>Discounts Given</th>
              <th>Total Sales ({sym})</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td>
                  <strong>{e.full_name}</strong>
                </td>
                <td>{e.username}</td>
                <td>
                  <span className="badge badge-blue">{e.role}</span>
                </td>
                <td>
                  {e.is_active ? <span className="badge badge-green">Active</span> : <span className="badge badge-red">Disabled</span>}
                </td>
                <td>{e.bills_count}</td>
                <td>{e.items_sold}</td>
                <td>{formatCurrency(e.total_discounts, sym)}</td>
                <td>
                  <strong>{formatCurrency(e.total_sales, sym)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
