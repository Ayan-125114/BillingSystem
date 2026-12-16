import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { formatCurrency } from '../utils/formatters';

export default function PurchaseReturnPage({ settings, onPrintContent, notify }) {
  const sym = settings.currency_symbol || '₹';
  const [products, setProducts] = useState([]);
  const [returns, setReturns] = useState([]);
  const [search, setSearch] = useState('');

  const [itemCode, setItemCode] = useState('');
  const [selectedProdId, setSelectedProdId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [reason, setReason] = useState('');
  const [slipModal, setSlipModal] = useState(null);

  async function loadAll(q = search) {
    try {
      const qs = q.trim() ? `?search=${encodeURIComponent(q.trim())}` : '';
      const [prodRes, retRes] = await Promise.all([apiRequest('/api/products'), apiRequest(`/api/returns${qs}`)]);
      setProducts(prodRes.products);
      setReturns(retRes.returns);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loadAll('');
  }, []);

  const selectedProduct = products.find((p) => String(p.id) === String(selectedProdId)) || null;

  function selectProduct(prod) {
    if (!prod) {
      setSelectedProdId('');
      setUnitPrice('');
      return;
    }
    setSelectedProdId(String(prod.id));
    setItemCode(prod.item_code);
    setUnitPrice(String(prod.unit_price));
  }

  function handleCodeLookup() {
    const code = itemCode.trim().toLowerCase();
    const found = products.find((p) => p.item_code.toLowerCase() === code);
    if (!found) {
      notify(`Item code "${itemCode}" not found`, 'error');
      return;
    }
    selectProduct(found);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selectedProduct && !itemCode.trim()) {
      notify('Select a cloth item or enter item code', 'error');
      return;
    }
    try {
      const res = await apiRequest('/api/returns', {
        method: 'POST',
        body: JSON.stringify({
          productId: selectedProduct ? selectedProduct.id : undefined,
          itemCode: itemCode.trim() || undefined,
          quantity: Number(quantity),
          unitPrice: Number(unitPrice),
          supplierName: supplierName.trim(),
          reason: reason.trim()
        })
      });
      notify(`Return ${res.stockReturn.return_number} saved — Stock & Total updated!`);
      setReason('');
      setQuantity(1);
      setSlipModal(res.stockReturn);
      await loadAll(search);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  function renderSlipContent(ret) {
    return (
      <div className="receipt-box">
        <div className="receipt-center">
          <strong>{settings.store_name || 'Vastra Cloth House'}</strong>
          <br />
          <span className="receipt-reprint-banner">STOCK PURCHASE RETURN</span>
        </div>
        <div className="receipt-divider" />
        <div className="receipt-row">
          <span>Return No:</span>
          <strong>{ret.return_number}</strong>
        </div>
        <div className="receipt-row">
          <span>Date:</span>
          <span>{ret.created_at}</span>
        </div>
        <div className="receipt-row">
          <span>Processed By:</span>
          <span>{ret.processed_by_name}</span>
        </div>
        {ret.supplier_name && (
          <div className="receipt-row">
            <span>Supplier:</span>
            <span>{ret.supplier_name}</span>
          </div>
        )}
        <div className="receipt-divider" />
        <div className="receipt-row">
          <span>Item Code:</span>
          <span>{ret.item_code_snapshot}</span>
        </div>
        <div className="receipt-row">
          <span>Cloth Name:</span>
          <span>{ret.item_name_snapshot}</span>
        </div>
        <div className="receipt-row">
          <span>Qty Removed:</span>
          <strong>-{ret.quantity}</strong>
        </div>
        <div className="receipt-row">
          <span>Unit Price:</span>
          <span>{formatCurrency(ret.unit_price, sym)}</span>
        </div>
        <div className="receipt-divider" />
        <div className="receipt-row">
          <strong>Total Decreased:</strong>
          <strong>-{formatCurrency(ret.total_amount, sym)}</strong>
        </div>
        <div className="receipt-row">
          <span>Remaining Stock:</span>
          <span>{ret.current_stock_qty} pcs</span>
        </div>
        <div className="receipt-divider" />
        <div className="tiny">Reason: {ret.reason}</div>
      </div>
    );
  }

  const decTotal = (Number(quantity) || 0) * (Number(unitPrice) || 0);
  const remStock = selectedProduct ? selectedProduct.stock_qty - (Number(quantity) || 0) : 0;

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Purchase Return (Remove Item from Stock &amp; Decrease Total)</h2>
          <p className="muted">Return damaged or unsold clothes from inventory — removes returned quantity from stock and reduces total stock value</p>
        </div>
      </div>

      <div className="split-2-asym">
        <div className="card">
          <h3>Return Stock Item</h3>
          <form className="stack-md" onSubmit={handleSubmit}>
            <div className="field-row">
              <div className="field grow">
                <label htmlFor="ret-code">Scan / Enter Item Code</label>
                <input id="ret-code" value={itemCode} onChange={(e) => setItemCode(e.target.value)} placeholder="e.g. 1001" />
              </div>
              <button type="button" className="btn btn-secondary align-end" onClick={handleCodeLookup}>
                Lookup
              </button>
            </div>

            <div className="field">
              <label htmlFor="ret-select">Or Select Cloth Item from Stock</label>
              <select
                id="ret-select"
                value={selectedProdId}
                onChange={(e) => selectProduct(products.find((p) => String(p.id) === e.target.value) || null)}
              >
                <option value="">-- Select Cloth Item --</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.item_code} — {p.name} (Stock: {p.stock_qty}, {formatCurrency(p.unit_price, sym)})
                  </option>
                ))}
              </select>
            </div>

            {selectedProduct && (
              <div className="loyalty-banner" style={{ marginTop: 0 }}>
                Selected: <strong>{selectedProduct.name}</strong> &bull; Current Stock:{' '}
                <strong>{selectedProduct.stock_qty} pcs</strong> &bull; Stock Value:{' '}
                <strong>{formatCurrency(selectedProduct.stock_qty * selectedProduct.unit_price, sym)}</strong>
              </div>
            )}

            <div className="split-2">
              <div className="field">
                <label htmlFor="ret-qty">Return Quantity</label>
                <input
                  id="ret-qty"
                  type="number"
                  min="1"
                  max={selectedProduct ? selectedProduct.stock_qty : undefined}
                  step="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="ret-price">Unit Price ({sym})</label>
                <input
                  id="ret-price"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                />
              </div>
            </div>

            {selectedProduct && (
              <div className="totals-box">
                <div className="total-line">
                  <span>Stock After Return</span>
                  <strong>{remStock} pcs</strong>
                </div>
                <div className="total-line grand">
                  <span>Total Decreased</span>
                  <span>-{formatCurrency(decTotal, sym)}</span>
                </div>
              </div>
            )}

            <div className="split-2">
              <div className="field">
                <label htmlFor="ret-sup">Supplier (Optional)</label>
                <input id="ret-sup" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder="e.g. Surat Textiles" />
              </div>
              <div className="field">
                <label htmlFor="ret-reason">Return Reason</label>
                <input id="ret-reason" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Damaged piece" />
              </div>
            </div>

            <button type="submit" className="btn btn-primary">
              Confirm Purchase Return (Update Stock &amp; Total)
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Purchase Return History</h3>
            <input
              type="search"
              className="compact-input"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                loadAll(e.target.value);
              }}
              placeholder="Filter returns..."
            />
          </div>

          {!returns.length ? (
            <p className="muted">No stock purchase returns recorded yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Return #</th>
                  <th>Item</th>
                  <th>Qty Removed</th>
                  <th>Total Decreased</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {returns.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.return_number}</strong>
                    </td>
                    <td>
                      {r.item_name_snapshot}
                      <div className="tiny muted">Code: {r.item_code_snapshot}</div>
                    </td>
                    <td>
                      <span className="badge badge-red">-{r.quantity}</span>
                    </td>
                    <td>
                      <strong>-{formatCurrency(r.total_amount, sym)}</strong>
                    </td>
                    <td className="tiny">{r.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {slipModal && (
        <div className="modal-overlay no-print" onClick={(e) => e.target === e.currentTarget && setSlipModal(null)}>
          <div className="modal-card">
            <div className="modal-header">
              <h3>Stock Return {slipModal.return_number}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSlipModal(null)}>
                &times;
              </button>
            </div>
            <div className="modal-body">
              {renderSlipContent(slipModal)}
              <div className="field-row" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setSlipModal(null)}>
                  Close
                </button>
                <button type="button" className="btn btn-primary" onClick={() => onPrintContent(renderSlipContent(slipModal))}>
                  Print Return Slip
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
