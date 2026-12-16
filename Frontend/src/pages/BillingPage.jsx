import { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../api/client';
import CameraScannerModal from '../components/CameraScannerModal';
import { formatCurrency } from '../utils/formatters';

export default function BillingPage({ user, settings, onBillCreated, notify }) {
  const sym = settings.currency_symbol || '₹';
  const barcodeInputRef = useRef(null);

  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [barcodeInput, setBarcodeInput] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);

  const [soldById, setSoldById] = useState(String(user.id));
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');

  const [applyFixed20, setApplyFixed20] = useState(false);
  const [familyType, setFamilyType] = useState('NONE');
  const [familyValue, setFamilyValue] = useState(0);
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [amountPaid, setAmountPaid] = useState('0.00');
  const [amountEditedManually, setAmountEditedManually] = useState(false);
  const [notes, setNotes] = useState('');

  async function loadPosData() {
    try {
      const [prodRes, custRes, empRes] = await Promise.all([
        apiRequest('/api/products'),
        apiRequest('/api/customers'),
        apiRequest('/api/employees')
      ]);
      setProducts(prodRes.products);
      setCustomers(custRes.customers);
      setEmployees(empRes.employees);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loadPosData();
    barcodeInputRef.current?.focus();
  }, []);

  const matchedCustomer = useMemo(() => {
    const cleanPhone = customerPhone.replace(/\s+/g, '').trim();
    if (!cleanPhone) return null;
    return customers.find((c) => c.phone === cleanPhone) || null;
  }, [customerPhone, customers]);

  useEffect(() => {
    if (matchedCustomer && !customerName && !matchedCustomer.name.startsWith('Customer ')) {
      setCustomerName(matchedCustomer.name);
    }
    if (!matchedCustomer) {
      setRedeemPoints(0);
    }
  }, [matchedCustomer]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let grossLines = 0;
    for (const item of cart) {
      const lineGross = item.unitPrice * item.quantity;
      const lineTax = lineGross * (item.taxRate / 100);
      subtotal += lineGross;
      grossLines += lineGross + lineTax;
    }

    const fixedPct = Number(settings.fixed_discount_percent) || 20;
    const fixedDiscount = applyFixed20 ? Math.round(grossLines * (fixedPct / 100) * 100) / 100 : 0;
    const afterFixed = Math.max(0, grossLines - fixedDiscount);

    const famVal = Math.max(0, Number(familyValue) || 0);
    let familyDiscount = 0;
    if (familyType === 'CASH') familyDiscount = Math.min(afterFixed, famVal);
    if (familyType === 'PERCENT') familyDiscount = Math.round(afterFixed * (Math.min(100, famVal) / 100) * 100) / 100;

    const totalBeforeLoyalty = Math.max(0, Math.round((afterFixed - familyDiscount) * 100) / 100);
    const pointValue = Number(settings.loyalty_point_value) || 1;
    const maxPct = Number(settings.loyalty_max_redeem_percent) || 100;

    let maxRedeemPoints = 0;
    let appliedRedeem = 0;
    let loyaltyDiscount = 0;

    if (matchedCustomer) {
      const maxRedeemAmount = totalBeforeLoyalty * (maxPct / 100);
      maxRedeemPoints = Math.min(matchedCustomer.loyalty_points, Math.floor((maxRedeemAmount + 1e-9) / pointValue));
      appliedRedeem = Math.min(Math.max(0, Math.floor(Number(redeemPoints) || 0)), maxRedeemPoints);
      loyaltyDiscount = Math.min(totalBeforeLoyalty, appliedRedeem * pointValue);
    }

    const grandTotal = Math.max(0, Math.round((totalBeforeLoyalty - loyaltyDiscount) * 100) / 100);
    const earnUnit = Math.max(1, Number(settings.loyalty_earn_spend_unit) || 1000);
    const earnRate = Math.max(0, Number(settings.loyalty_earn_points_per_unit) || 10);
    const estEarn = customerPhone.trim() ? Math.floor(grandTotal / earnUnit) * earnRate : 0;

    return {
      subtotal,
      fixedPct,
      fixedDiscount,
      familyDiscount,
      maxRedeemPoints,
      appliedRedeem,
      loyaltyDiscount,
      grandTotal,
      estEarn
    };
  }, [cart, applyFixed20, familyType, familyValue, matchedCustomer, redeemPoints, customerPhone, settings]);

  useEffect(() => {
    if (!amountEditedManually) {
      setAmountPaid(totals.grandTotal.toFixed(2));
    }
  }, [totals.grandTotal, amountEditedManually]);

  function addProductToCart(product) {
    if (!product || product.stock_qty <= 0) {
      notify('Item is out of stock', 'error');
      return;
    }
    setAmountEditedManually(false);
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === product.id);
      if (existing) {
        if (existing.quantity >= product.stock_qty) {
          notify(`Only ${product.stock_qty} pcs in stock for ${product.name}`, 'error');
          return prev;
        }
        return prev.map((c) => (c.productId === product.id ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [
        ...prev,
        {
          productId: product.id,
          itemCode: product.item_code,
          name: product.name,
          unitPrice: product.unit_price,
          taxRate: product.tax_rate,
          stockQty: product.stock_qty,
          quantity: 1
        }
      ];
    });
  }

  async function processScannedCode(rawCode) {
    const code = String(rawCode || '').trim();
    if (!code) return;

    let found = products.find((p) => p.item_code.toLowerCase() === code.toLowerCase());
    if (!found) {
      try {
        const res = await apiRequest(`/api/products/by-code/${encodeURIComponent(code)}`);
        found = res.product;
      } catch (err) {
        notify(err.message, 'error');
        barcodeInputRef.current?.select();
        return;
      }
    }
    addProductToCart(found);
    setBarcodeInput('');
    barcodeInputRef.current?.focus();
  }

  async function handleBarcodeScan(e) {
    e.preventDefault();
    await processScannedCode(barcodeInput);
  }

  function updateQty(idx, delta) {
    setAmountEditedManually(false);
    setCart((prev) => {
      const item = prev[idx];
      const next = item.quantity + delta;
      if (next <= 0) return prev.filter((_, i) => i !== idx);
      if (next > item.stockQty) {
        notify(`Only ${item.stockQty} pcs available`, 'error');
        return prev;
      }
      return prev.map((c, i) => (i === idx ? { ...c, quantity: next } : c));
    });
  }

  async function handleCompleteBill() {
    if (!cart.length) {
      notify('Scan a barcode or add at least one cloth item', 'error');
      return;
    }
    if (matchedCustomer && Number(redeemPoints) > totals.maxRedeemPoints) {
      notify(`Maximum ${totals.maxRedeemPoints} points can be redeemed`, 'error');
      return;
    }

    try {
      const res = await apiRequest('/api/bills', {
        method: 'POST',
        body: JSON.stringify({
          soldById: Number(soldById) || user.id,
          customerPhone: customerPhone.trim(),
          customerName: customerName.trim(),
          items: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
          applyFixed20,
          familyDiscountType: familyType,
          familyDiscountValue: Number(familyValue) || 0,
          redeemPoints: matchedCustomer ? Math.max(0, Math.floor(Number(redeemPoints) || 0)) : 0,
          paymentMethod,
          amountPaid: Number(amountPaid) || 0,
          notes
        })
      });

      notify(`Bill ${res.bill.bill_number} saved!`);
      setCart([]);
      setCustomerPhone('');
      setCustomerName('');
      setApplyFixed20(false);
      setFamilyType('NONE');
      setFamilyValue(0);
      setRedeemPoints(0);
      setNotes('');
      setAmountEditedManually(false);
      await loadPosData();
      onBillCreated(res.bill, res.settings);
      barcodeInputRef.current?.focus();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.item_code.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  const changeDue = Math.max(0, (Number(amountPaid) || 0) - totals.grandTotal);

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Fast Billing — Barcode POS</h2>
          <p className="muted">Scan barcode for instant auto-pricing, select selling employee, apply discounts, and send bill on WhatsApp</p>
        </div>
      </div>

      <div className="pos-layout">
        <div className="card">
          <form className="barcode-bar" onSubmit={handleBarcodeScan}>
            <div className="field grow">
              <label htmlFor="pos-barcode-input">Scan Barcode / Enter Item Code (Auto-Add &amp; Price)</label>
              <input
                ref={barcodeInputRef}
                id="pos-barcode-input"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Scan barcode or type code (e.g. 1001) & press Enter..."
                autoComplete="off"
              />
            </div>
            <button type="submit" className="btn btn-primary align-end">
              Scan / Add
            </button>
            <button type="button" className="btn btn-secondary align-end" onClick={() => setCameraOpen(true)}>
              Camera Scan
            </button>
          </form>

          <div className="toolbar">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Quick search clothes by name, code, or category..."
            />
          </div>

          <div className="product-grid">
            {filteredProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                className="product-tile"
                disabled={p.stock_qty <= 0}
                onClick={() => addProductToCart(p)}
              >
                <div className="sku">
                  Code: {p.item_code} &bull; {p.category}
                </div>
                <div className="name">{p.name}</div>
                <div className="meta">
                  <strong>{formatCurrency(p.unit_price, sym)}</strong>
                  <span
                    className={`badge ${
                      p.stock_qty <= 0 ? 'badge-red' : p.stock_qty <= p.low_stock_threshold ? 'badge-amber' : 'badge-green'
                    }`}
                  >
                    {p.stock_qty} pcs
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Current Bill</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCart([])}>
              Clear
            </button>
          </div>

          <div className="field" style={{ marginBottom: 10 }}>
            <label htmlFor="pos-sold-by">Sold By Employee</label>
            <select id="pos-sold-by" value={soldById} onChange={(e) => setSoldById(e.target.value)}>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name} ({emp.role})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="field-row">
              <div className="field grow">
                <label htmlFor="pos-cust-phone">Customer Mobile No. (Loyalty &amp; WhatsApp)</label>
                <input
                  id="pos-cust-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                />
              </div>
              <div className="field grow">
                <label htmlFor="pos-cust-name">Customer Name (Optional)</label>
                <input
                  id="pos-cust-name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Optional name"
                />
              </div>
            </div>

            {customerPhone.trim() && (
              <div className="loyalty-banner">
                {matchedCustomer ? (
                  <>
                    Existing Customer: <strong>{matchedCustomer.name}</strong> &bull; Loyalty Balance:{' '}
                    <strong>{matchedCustomer.loyalty_points} pts</strong> ({formatCurrency(matchedCustomer.loyalty_points, sym)})
                  </>
                ) : (
                  <>
                    New mobile <strong>{customerPhone.trim()}</strong> — will auto-save &amp; earn loyalty points!
                  </>
                )}
              </div>
            )}
          </div>

          <div className="cart-list">
            {!cart.length ? (
              <p className="muted" style={{ padding: '14px 4px' }}>
                Scan a barcode or click any cloth item to start billing.
              </p>
            ) : (
              cart.map((item, idx) => (
                <div className="cart-row" key={item.productId}>
                  <div>
                    <strong>{item.name}</strong>
                    <div className="muted tiny">
                      Code: {item.itemCode} &bull; {formatCurrency(item.unitPrice, sym)}
                    </div>
                  </div>
                  <div className="qty-stepper">
                    <button type="button" onClick={() => updateQty(idx, -1)}>
                      -
                    </button>
                    <span>{item.quantity}</span>
                    <button type="button" onClick={() => updateQty(idx, 1)}>
                      +
                    </button>
                  </div>
                  <strong>{formatCurrency(item.unitPrice * item.quantity, sym)}</strong>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => updateQty(idx, -item.quantity)}>
                    &times;
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="checkout-panel">
            <div className="discount-card">
              <label className="checkbox-inline" style={{ fontWeight: 600, color: 'var(--text)' }}>
                <input
                  type="checkbox"
                  checked={applyFixed20}
                  onChange={(e) => {
                    setAmountEditedManually(false);
                    setApplyFixed20(e.target.checked);
                  }}
                />
                Apply Fixed {settings.fixed_discount_percent || 20}% Discount
              </label>

              <div className="field-row" style={{ marginTop: 8 }}>
                <div className="field grow">
                  <label htmlFor="pos-family-type">Family Discount</label>
                  <select
                    id="pos-family-type"
                    value={familyType}
                    onChange={(e) => {
                      setAmountEditedManually(false);
                      setFamilyType(e.target.value);
                      if (e.target.value === 'NONE') setFamilyValue(0);
                    }}
                  >
                    <option value="NONE">No Family Discount</option>
                    <option value="CASH">Family Discount (Cash ₹)</option>
                    <option value="PERCENT">Family Discount (%)</option>
                  </select>
                </div>
                <div className="field" style={{ width: 120 }}>
                  <label htmlFor="pos-family-val">Value</label>
                  <input
                    id="pos-family-val"
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={familyType === 'NONE'}
                    value={familyValue}
                    onChange={(e) => {
                      setAmountEditedManually(false);
                      setFamilyValue(e.target.value);
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="field-row">
              <div className="field grow">
                <label htmlFor="pos-redeem">Redeem Loyalty Points (1 pt = {sym}1)</label>
                <input
                  id="pos-redeem"
                  type="number"
                  min="0"
                  step="1"
                  disabled={!matchedCustomer || matchedCustomer.loyalty_points <= 0}
                  value={redeemPoints}
                  onChange={(e) => {
                    setAmountEditedManually(false);
                    setRedeemPoints(e.target.value);
                  }}
                />
              </div>
              <div className="field grow">
                <label htmlFor="pos-pay-method">Payment Method</label>
                <select id="pos-pay-method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                  <option value="SPLIT">Split</option>
                </select>
              </div>
            </div>

            <div className="muted tiny">
              {matchedCustomer
                ? `Can redeem up to ${totals.maxRedeemPoints} pts (${formatCurrency(totals.maxRedeemPoints, sym)}). Will earn +${totals.estEarn} pts.`
                : customerPhone.trim()
                ? `Customer will earn +${totals.estEarn} pts (${settings.loyalty_earn_points_per_unit || 10} pts per ${sym}${
                    settings.loyalty_earn_spend_unit || 1000
                  }).`
                : 'Enter customer mobile number to earn/redeem loyalty points & send bill on WhatsApp.'}
            </div>

            <div className="totals-box">
              <div className="total-line">
                <span>Subtotal</span>
                <span>{formatCurrency(totals.subtotal, sym)}</span>
              </div>
              {totals.fixedDiscount > 0 && (
                <div className="total-line">
                  <span>Fixed {totals.fixedPct}% Discount</span>
                  <span>-{formatCurrency(totals.fixedDiscount, sym)}</span>
                </div>
              )}
              {totals.familyDiscount > 0 && (
                <div className="total-line">
                  <span>Family Discount</span>
                  <span>-{formatCurrency(totals.familyDiscount, sym)}</span>
                </div>
              )}
              {totals.loyaltyDiscount > 0 && (
                <div className="total-line">
                  <span>Loyalty Points ({totals.appliedRedeem} pts)</span>
                  <span>-{formatCurrency(totals.loyaltyDiscount, sym)}</span>
                </div>
              )}
              <div className="total-line grand">
                <span>Total Payable</span>
                <span>{formatCurrency(totals.grandTotal, sym)}</span>
              </div>
              <div className="total-line tiny muted">
                <span>Change Due</span>
                <span>{formatCurrency(changeDue, sym)}</span>
              </div>
            </div>

            <div className="field-row">
              <div className="field grow">
                <label htmlFor="pos-paid">Amount Received ({sym})</label>
                <input
                  id="pos-paid"
                  type="number"
                  min="0"
                  step="0.01"
                  value={amountPaid}
                  onChange={(e) => {
                    setAmountEditedManually(true);
                    setAmountPaid(e.target.value);
                  }}
                />
              </div>
              <div className="field grow">
                <label htmlFor="pos-notes">Bill Note (Optional)</label>
                <input id="pos-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional note" />
              </div>
            </div>

            <button type="button" className="btn btn-primary btn-block" onClick={handleCompleteBill}>
              Save Bill &amp; Print / WhatsApp
            </button>
          </div>
        </div>
      </div>

      {cameraOpen && (
        <CameraScannerModal
          onClose={() => setCameraOpen(false)}
          onDetected={async (code) => {
            setCameraOpen(false);
            await processScannedCode(code);
            notify(`Scanned barcode: ${code}`);
          }}
        />
      )}
    </section>
  );
}
