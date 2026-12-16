import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { formatCurrency, openWhatsAppForBill } from '../utils/formatters';

export default function BillsPage({ settings, onShowReceipt, notify }) {
  const sym = settings.currency_symbol || '₹';
  const [bills, setBills] = useState([]);
  const [search, setSearch] = useState('');
  const [reprintBill, setReprintBill] = useState(null);
  const [applyFixed20, setApplyFixed20] = useState(false);
  const [familyType, setFamilyType] = useState('NONE');
  const [familyVal, setFamilyVal] = useState(0);

  async function loadBills(q = search) {
    try {
      const qs = q.trim() ? `?search=${encodeURIComponent(q.trim())}` : '';
      const res = await apiRequest(`/api/bills${qs}`);
      setBills(res.bills);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loadBills('');
  }, []);

  async function handleViewBill(billId) {
    try {
      const res = await apiRequest(`/api/bills/${billId}`);
      onShowReceipt(`Bill ${res.bill.bill_number}`, res.bill, false, res.settings);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleOpenReprint(billId) {
    try {
      const res = await apiRequest(`/api/bills/${billId}`);
      const b = res.bill;
      setReprintBill(b);
      setApplyFixed20(b.fixed_discount_applied === 1);
      setFamilyType(b.family_discount_type || 'NONE');
      setFamilyVal(b.family_discount_value || 0);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleWhatsApp(billId) {
    try {
      const res = await apiRequest(`/api/bills/${billId}`);
      openWhatsAppForBill(res.bill, res.settings);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function submitReprint(updateDiscount) {
    try {
      const res = await apiRequest(`/api/bills/${reprintBill.id}/reprint`, {
        method: 'POST',
        body: JSON.stringify(
          updateDiscount
            ? {
                updateDiscount: true,
                applyFixed20,
                familyDiscountType: familyType,
                familyDiscountValue: Number(familyVal) || 0
              }
            : { updateDiscount: false }
        )
      });
      notify(`Re-print #${res.bill.reprint_count} logged for ${res.bill.bill_number}`);
      setReprintBill(null);
      loadBills(search);
      onShowReceipt(`Re-Print ${res.bill.bill_number} (#${res.bill.reprint_count})`, res.bill, true, res.settings);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  const fixedPct = Number(settings.fixed_discount_percent) || 20;
  let previewTotal = 0;
  let previewFixedAmt = 0;
  let previewFamAmt = 0;

  if (reprintBill) {
    const gross = (reprintBill.items || []).reduce((acc, it) => acc + it.line_total, 0);
    previewFixedAmt = applyFixed20 ? Math.round(gross * (fixedPct / 100) * 100) / 100 : 0;
    const afterFixed = Math.max(0, gross - previewFixedAmt);
    const val = familyType === 'NONE' ? 0 : Math.max(0, Number(familyVal) || 0);
    if (familyType === 'CASH') previewFamAmt = Math.min(afterFixed, val);
    if (familyType === 'PERCENT') previewFamAmt = Math.round(afterFixed * (Math.min(100, val) / 100) * 100) / 100;
    previewTotal = Math.max(0, Math.round((afterFixed - previewFamAmt - reprintBill.loyalty_discount_amount) * 100) / 100);
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Saved Bills &amp; Re-Print</h2>
          <p className="muted">Re-print any bill with optional Fixed {fixedPct}% or Family Discount (Cash / %) adjustment, or share on WhatsApp</p>
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              loadBills(e.target.value);
            }}
            placeholder="Search by Bill #, customer mobile/name, or employee..."
          />
        </div>

        {!bills.length ? (
          <p className="muted">No saved bills found.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Bill #</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Sold By</th>
                <th>Subtotal</th>
                <th>Discount</th>
                <th>Total</th>
                <th>Reprints</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {bills.map((b) => (
                <tr key={b.id}>
                  <td>
                    <strong>{b.bill_number}</strong>
                  </td>
                  <td className="tiny">{b.created_at}</td>
                  <td>
                    {b.customer_name}
                    {b.customer_phone && <div className="tiny muted">{b.customer_phone}</div>}
                  </td>
                  <td>{b.sold_by_name}</td>
                  <td>{formatCurrency(b.subtotal, sym)}</td>
                  <td>{formatCurrency(b.discount_amount, sym)}</td>
                  <td>
                    <strong>{formatCurrency(b.total_amount, sym)}</strong>
                  </td>
                  <td>{b.reprint_count}</td>
                  <td className="actions-cell">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleViewBill(b.id)}>
                      View
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => handleOpenReprint(b.id)}>
                      Re-Print / Discount
                    </button>
                    <button type="button" className="btn btn-whatsapp btn-sm" onClick={() => handleWhatsApp(b.id)}>
                      WhatsApp
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {reprintBill && (
        <div className="modal-overlay no-print" onClick={(e) => e.target === e.currentTarget && setReprintBill(null)}>
          <div className="modal-card">
            <div className="modal-header">
              <h3>Re-Print &amp; Extra Discount — {reprintBill.bill_number}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReprintBill(null)}>
                &times;
              </button>
            </div>
            <div className="modal-body stack-md">
              <div className="loyalty-banner" style={{ marginTop: 0 }}>
                Customer: <strong>{reprintBill.customer_name || 'Walk-in'}</strong> &bull; Subtotal:{' '}
                <strong>{formatCurrency(reprintBill.subtotal, sym)}</strong> &bull; Current Total:{' '}
                <strong>{formatCurrency(reprintBill.total_amount, sym)}</strong>
              </div>

              <div className="discount-card">
                <label className="checkbox-inline" style={{ fontWeight: 600, color: 'var(--text)' }}>
                  <input
                    type="checkbox"
                    checked={applyFixed20}
                    onChange={(e) => setApplyFixed20(e.target.checked)}
                  />
                  Apply Fixed {fixedPct}% Discount
                </label>

                <div className="field-row" style={{ marginTop: 10 }}>
                  <div className="field grow">
                    <label htmlFor="rep-fam-type">Family Discount</label>
                    <select
                      id="rep-fam-type"
                      value={familyType}
                      onChange={(e) => {
                        setFamilyType(e.target.value);
                        if (e.target.value === 'NONE') setFamilyVal(0);
                      }}
                    >
                      <option value="NONE">None</option>
                      <option value="CASH">Cash ({sym})</option>
                      <option value="PERCENT">Percentage (%)</option>
                    </select>
                  </div>
                  <div className="field" style={{ width: 140 }}>
                    <label htmlFor="rep-fam-val">Value</label>
                    <input
                      id="rep-fam-val"
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={familyType === 'NONE'}
                      value={familyVal}
                      onChange={(e) => setFamilyVal(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="totals-box">
                <div className="total-line">
                  <span>Fixed {fixedPct}% Discount</span>
                  <span>-{formatCurrency(previewFixedAmt, sym)}</span>
                </div>
                <div className="total-line">
                  <span>Family Discount</span>
                  <span>-{formatCurrency(previewFamAmt, sym)}</span>
                </div>
                <div className="total-line grand">
                  <span>Updated Bill Total</span>
                  <span>{formatCurrency(previewTotal, sym)}</span>
                </div>
              </div>

              <div className="field-row" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary" onClick={() => submitReprint(false)}>
                  Plain Re-Print (No Change)
                </button>
                <button type="button" className="btn btn-primary" onClick={() => submitReprint(true)}>
                  Save Discount &amp; Re-Print
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
