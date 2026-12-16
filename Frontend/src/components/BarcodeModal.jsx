import { useState } from 'react';
import BarcodeSvg from './BarcodeSvg';
import { formatCurrency } from '../utils/formatters';

export default function BarcodeModal({ product, settings, onClose, onPrintLabels }) {
  const [copies, setCopies] = useState(Math.min(24, Math.max(1, product.stock_qty || 1)));
  const [showPrice, setShowPrice] = useState(true);
  const sym = settings.currency_symbol || '₹';

  const labels = Array.from({ length: Math.min(100, Math.max(1, Number(copies) || 1)) });

  function renderLabel(key) {
    return (
      <div className="barcode-sticker" key={key}>
        <div className="sticker-store">{settings.store_name || 'Vastra Cloth House'}</div>
        <div className="sticker-name">{product.name}</div>
        <div className="sticker-svg-wrap">
          <BarcodeSvg value={product.item_code} height={38} />
        </div>
        <div className="sticker-footer">
          <span className="sticker-code">{product.item_code}</span>
          {showPrice && <strong className="sticker-price">{formatCurrency(product.unit_price, sym)}</strong>}
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay no-print" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card modal-wide">
        <div className="modal-header">
          <h3>Barcode Generator &amp; Print Stickers — {product.item_code}</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            &times;
          </button>
        </div>

        <div className="modal-body stack-md">
          <div className="field-row">
            <div className="field" style={{ width: 150 }}>
              <label htmlFor="bc-copies">Number of Labels</label>
              <input
                id="bc-copies"
                type="number"
                min="1"
                max="100"
                value={copies}
                onChange={(e) => setCopies(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm align-end"
              onClick={() => setCopies(Math.max(1, product.stock_qty || 1))}
            >
              Match Stock ({product.stock_qty})
            </button>
            <label className="checkbox-inline align-end" style={{ paddingBottom: 8 }}>
              <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
              Show Price ({formatCurrency(product.unit_price, sym)})
            </label>
          </div>

          <div className="barcode-sheet-preview">
            {labels.slice(0, 12).map((_, idx) => renderLabel(idx))}
          </div>
          {labels.length > 12 && (
            <p className="muted tiny">Showing first 12 labels in preview. All {labels.length} labels will print.</p>
          )}

          <div className="field-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                onPrintLabels(
                  <div className="barcode-print-sheet">
                    {labels.map((_, idx) => renderLabel(idx))}
                  </div>
                )
              }
            >
              Print {labels.length} Barcode Label{labels.length > 1 ? 's' : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
