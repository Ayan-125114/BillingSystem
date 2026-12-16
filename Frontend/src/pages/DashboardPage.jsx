import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { formatCurrency } from '../utils/formatters';

export default function DashboardPage({ settings, onNavigate, notify }) {
  const [data, setData] = useState(null);
  const sym = settings.currency_symbol || '₹';

  useEffect(() => {
    apiRequest('/api/dashboard')
      .then(setData)
      .catch((err) => notify(err.message, 'error'));
  }, []);

  if (!data) {
    return <p className="muted">Loading dashboard...</p>;
  }

  const kpis = [
    {
      label: 'Today Sell',
      value: formatCurrency(data.todayStats.today_sales, sym),
      sub: `${data.todayStats.today_bills} bill(s) today`
    },
    {
      label: 'Monthly Sell',
      value: formatCurrency(data.monthStats.month_sales, sym),
      sub: `${data.monthStats.month_bills} bill(s) this month`
    },
    {
      label: 'Yearly Sell',
      value: formatCurrency(data.yearStats.year_sales, sym),
      sub: `${data.yearStats.year_bills} bill(s) this year`
    },
    {
      label: 'All Stock Value',
      value: formatCurrency(data.stockStats.total_stock_value, sym),
      sub: `${data.stockStats.total_items} items | ${data.stockStats.total_units} pcs`
    },
    {
      label: 'Purchase Returns',
      value: formatCurrency(data.returnStats.total_return_value, sym),
      sub: `${data.returnStats.total_returns} return(s) | ${data.returnStats.total_returned_units} pcs`
    }
  ];

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Shop Dashboard &amp; Sales Overview</h2>
          <p className="muted">Today, monthly &amp; yearly sales, all stock value, returns, and employee performance</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => onNavigate('billing')}>
          + New Bill (POS)
        </button>
      </div>

      <div className="kpi-grid">
        {kpis.map((k) => (
          <div className="kpi-card" key={k.label}>
            <div className="kpi-label">{k.label}</div>
            <div className="kpi-value">{k.value}</div>
            <div className="kpi-sub">{k.sub}</div>
          </div>
        ))}
      </div>

      <div className="split-2">
        <div className="card">
          <div className="card-header">
            <h3>Recent Bills</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('bills')}>
              View All
            </button>
          </div>
          {data.recentBills.length ? (
            <table>
              <thead>
                <tr>
                  <th>Bill #</th>
                  <th>Customer</th>
                  <th>Sold By</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {data.recentBills.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <strong>{b.bill_number}</strong>
                    </td>
                    <td>{b.customer_name}</td>
                    <td>{b.sold_by_name}</td>
                    <td>{formatCurrency(b.total_amount, sym)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">No bills created yet.</p>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Low Stock Clothes</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('stock')}>
              All Stock
            </button>
          </div>
          {data.lowStockProducts.length ? (
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Cloth Name</th>
                  <th>Price</th>
                  <th>Stock</th>
                </tr>
              </thead>
              <tbody>
                {data.lowStockProducts.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <code>{p.item_code}</code>
                    </td>
                    <td>{p.name}</td>
                    <td>{formatCurrency(p.unit_price, sym)}</td>
                    <td>
                      <span className={`badge ${p.stock_qty === 0 ? 'badge-red' : 'badge-amber'}`}>{p.stock_qty}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">All cloth items have healthy stock.</p>
          )}
        </div>
      </div>

      <div className="split-2">
        {data.employeePerformance && (
          <div className="card">
            <div className="card-header">
              <h3>Employee Performance</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('performance')}>
                Full Report
              </button>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Bills</th>
                  <th>Pcs Sold</th>
                  <th>Total Sales</th>
                </tr>
              </thead>
              <tbody>
                {data.employeePerformance.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <strong>{e.full_name}</strong>
                    </td>
                    <td>{e.bills_count}</td>
                    <td>{e.items_sold}</td>
                    <td>
                      <strong>{formatCurrency(e.total_sales, sym)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="card">
          <div className="card-header">
            <h3>Top Loyalty Customers</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('customers')}>
              All Customers
            </button>
          </div>
          {data.topCustomers.length ? (
            <table>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Mobile</th>
                  <th>Points</th>
                  <th>Spent</th>
                </tr>
              </thead>
              <tbody>
                {data.topCustomers.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.name}</strong>
                    </td>
                    <td>{c.phone}</td>
                    <td>
                      <span className="badge badge-blue">{c.loyalty_points} pts</span>
                    </td>
                    <td>{formatCurrency(c.total_spent, sym)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">No customers yet.</p>
          )}
        </div>
      </div>
    </section>
  );
}
