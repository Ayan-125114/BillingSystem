import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../api/client';
import BarcodeModal from '../components/BarcodeModal';
import BarcodeSvg from '../components/BarcodeSvg';
import { formatCurrency } from '../utils/formatters';

export default function StockPage({ user, settings, onPrintContent, notify }) {
  const sym = settings.currency_symbol || '₹';
  const canManage = user.role === 'admin' || user.role === 'manager';

  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);

  // Add / Restock / Edit Modal State
  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [itemCode, setItemCode] = useState('');
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('Clothes');
  const [threshold, setThreshold] = useState('5');

  // Barcode Print Modal State
  const [barcodeProduct, setBarcodeProduct] = useState(null);

  async function loadProducts() {
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (includeInactive && canManage) qs.set('includeInactive', '1');
      const res = await apiRequest(`/api/products?${qs.toString()}`);
      setProducts(res.products);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loadProducts();
  }, [search, includeInactive]);

  const activeProducts = useMemo(() => products.filter((p) => p.is_active === 1), [products]);
  const totalUnits = useMemo(() => activeProducts.reduce((acc, p) => acc + p.stock_qty, 0), [activeProducts]);
  const totalValue = useMemo(
    () => activeProducts.reduce((acc, p) => acc + p.stock_qty * p.unit_price, 0),
    [activeProducts]
  );

  // Detect if entered itemCode already exists when adding stock
  const matchedExisting = useMemo(() => {
    if (editTarget) return null;
    const clean = itemCode.trim().toLowerCase();
    if (!clean) return null;
    return products.find((p) => p.item_code.toLowerCase() === clean) || null;
  }, [itemCode, products, editTarget]);

  function handleItemCodeChange(val) {
    setItemCode(val);
    if (!editTarget) {
      const clean = val.trim().toLowerCase();
      const found = products.find((p) => p.item_code.toLowerCase() === clean);
      if (found) {
        setName(found.name);
        setPrice(String(found.unit_price));
        setCategory(found.category);
        setThreshold(String(found.low_stock_threshold));
      }
    }
  }

  async function openAddStockModal() {
    setEditTarget(null);
    setItemCode('');
    setName('');
    setQuantity('10');
    setPrice('');
    setCategory('Clothes');
    setThreshold('5');
    setFormOpen(true);
  }

  function openEditModal(product) {
    setEditTarget(product);
    setItemCode(product.item_code);
    setName(product.name);
    setQuantity(String(product.stock_qty));
    setPrice(String(product.unit_price));
    setCategory(product.category);
    setThreshold(String(product.low_stock_threshold));
    setFormOpen(true);
  }

  async function generateNewCode() {
    try {
      const res = await apiRequest('/api/products/next-code');
      setItemCode(res.nextCode);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    try {
      if (editTarget) {
        await apiRequest(`/api/products/${editTarget.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            itemCode: itemCode.trim(),
            name: name.trim(),
            quantity: Number(quantity),
            price: Number(price),
            category: category.trim() || 'Clothes',
            lowStockThreshold: Number(threshold) || 5
          })
        });
        notify('Cloth item updated');
      } else {
        const res = await apiRequest('/api/products/add-stock', {
          method: 'POST',
          body: JSON.stringify({
            itemCode: itemCode.trim(),
            name: name.trim(),
            quantity: Number(quantity),
            price: Number(price),
            category: category.trim() || 'Clothes',
            lowStockThreshold: Number(threshold) || 5
          })
        });
        if (res.restocked) {
          notify(`Added +${res.addedQty} pcs to ${res.product.name} (New stock: ${res.product.stock_qty} pcs)`);
        } else {
          notify(`New cloth item "${res.product.name}" added to stock!`);
        }
      }
      setFormOpen(false);
      loadProducts();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function toggleActive(p, active) {
    try {
      if (active) {
        await apiRequest(`/api/products/${p.id}`, { method: 'PUT', body: JSON.stringify({ isActive: true }) });
        notify('Item activated');
      } else {
        await apiRequest(`/api/products/${p.id}`, { method: 'DELETE', body: '{}' });
        notify('Item deactivated');
      }
      loadProducts();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>All Stock &amp; Barcode Generator</h2>
          <p className="muted">Add new clothes or scan an existing item code to auto-fill details &amp; add stock, plus print barcode labels</p>
        </div>
        {canManage && (
          <button type="button" className="btn btn-primary" onClick={openAddStockModal}>
            + Add Stock / Clothes
          </button>
        )}
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Active Cloth Items</div>
          <div className="kpi-value">{activeProducts.length}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Total Stock Quantity</div>
          <div className="kpi-value">{totalUnits} pcs</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Total Stock Value</div>
          <div className="kpi-value">{formatCurrency(totalValue, sym)}</div>
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Item Code, Cloth Name, or Category..."
          />
          {canManage && (
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
              />
              Show deactivated
            </label>
          )}
        </div>

        {!products.length ? (
          <p className="muted">No clothes found.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Item Code</th>
                <th>Item Name</th>
                <th>Category</th>
                <th>Price ({sym})</th>
                <th>Quantity</th>
                <th>Stock Value</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td>
                    <code>{p.item_code}</code>
                  </td>
                  <td>
                    <strong>{p.name}</strong>
                  </td>
                  <td>{p.category}</td>
                  <td>{formatCurrency(p.unit_price, sym)}</td>
                  <td>
                    <span
                      className={`badge ${
                        p.stock_qty === 0 ? 'badge-red' : p.stock_qty <= p.low_stock_threshold ? 'badge-amber' : 'badge-green'
                      }`}
                    >
                      {p.stock_qty}
                    </span>
                  </td>
                  <td>{formatCurrency(p.stock_qty * p.unit_price, sym)}</td>
                  <td>
                    {p.is_active ? <span className="badge badge-green">Active</span> : <span className="badge badge-slate">Inactive</span>}
                  </td>
                  <td className="actions-cell">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBarcodeProduct(p)}>
                      Print Barcode
                    </button>
                    {canManage && (
                      <>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEditModal(p)}>
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => toggleActive(p, !p.is_active)}
                        >
                          {p.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {formOpen && (
        <div className="modal-overlay no-print" onClick={(e) => e.target === e.currentTarget && setFormOpen(false)}>
          <div className="modal-card">
            <div className="modal-header">
              <h3>{editTarget ? `Edit Cloth Item — ${editTarget.item_code}` : 'Add Stock / Add Clothes'}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFormOpen(false)}>
                &times;
              </button>
            </div>
            <form className="modal-body stack-md" onSubmit={handleSaveProduct}>
              <div className="field-row">
                <div className="field grow">
                  <label htmlFor="st-code">Item Code (Scan existing to auto-fill &amp; restock)</label>
                  <input
                    id="st-code"
                    required
                    value={itemCode}
                    onChange={(e) => handleItemCodeChange(e.target.value)}
                    placeholder="e.g. 1001 or click Generate Code"
                  />
                </div>
                {!editTarget && (
                  <button type="button" className="btn btn-secondary align-end" onClick={generateNewCode}>
                    Generate Code
                  </button>
                )}
              </div>

              {matchedExisting && (
                <div className="loyalty-banner" style={{ marginTop: 0 }}>
                  Existing cloth found: <strong>{matchedExisting.name}</strong> (Current Stock:{' '}
                  <strong>{matchedExisting.stock_qty} pcs</strong>). Submitting will <strong>add +{Number(quantity) || 0} pcs</strong>{' '}
                  (New total: <strong>{matchedExisting.stock_qty + (Number(quantity) || 0)} pcs</strong>).
                </div>
              )}

              <div className="field">
                <label htmlFor="st-name">Item Name</label>
                <input id="st-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Cotton Kurta" />
              </div>

              <div className="split-2">
                <div className="field">
                  <label htmlFor="st-qty">{matchedExisting ? 'Quantity to Add (+)' : editTarget ? 'Total Quantity' : 'Quantity'}</label>
                  <input
                    id="st-qty"
                    type="number"
                    min={matchedExisting ? '1' : '0'}
                    step="1"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="st-price">Price ({sym})</label>
                  <input
                    id="st-price"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                  />
                </div>
              </div>

              <div className="split-2">
                <div className="field">
                  <label htmlFor="st-cat">Category</label>
                  <input id="st-cat" value={category} onChange={(e) => setCategory(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="st-thresh">Low Stock Alert Level</label>
                  <input id="st-thresh" type="number" min="0" step="1" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
                </div>
              </div>

              {itemCode.trim() && (
                <div className="barcode-preview-inline">
                  <div className="tiny muted" style={{ marginBottom: 4 }}>
                    Live Barcode Preview ({itemCode.trim()})
                  </div>
                  <div style={{ maxWidth: 220 }}>
                    <BarcodeSvg value={itemCode.trim()} height={36} />
                  </div>
                </div>
              )}

              <button type="submit" className="btn btn-primary">
                {editTarget
                  ? 'Save Changes'
                  : matchedExisting
                  ? `Add +${Number(quantity) || 0} pcs to Existing Stock`
                  : 'Save New Cloth Item'}
              </button>
            </form>
          </div>
        </div>
      )}

      {barcodeProduct && (
        <BarcodeModal
          product={barcodeProduct}
          settings={settings}
          onClose={() => setBarcodeProduct(null)}
          onPrintLabels={(node) => onPrintContent(node)}
        />
      )}
    </section>
  );
}
