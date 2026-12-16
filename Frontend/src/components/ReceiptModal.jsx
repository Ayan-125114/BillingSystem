import { buildWhatsAppBillText, formatCurrency, openWhatsAppForBill } from '../utils/formatters';

export function BillReceiptContent({ bill, settings, isReprint }) {
  const sym = settings.currency_symbol || '₹';
  return (
    <div className="receipt-box">
      <div className="receipt-center">
        <strong>{settings.store_name || 'Vastra Cloth House'}</strong>
        <br />
        <span>{settings.store_address || ''}</span>
        <br />
        <span>
          Tel: {settings.store_phone || ''} | {settings.store_tax_id || ''}
        </span>
        {(isReprint || bill.reprint_count > 0) && (
          <div>
            <span className="receipt-reprint-banner">REPRINT #{bill.reprint_count}</span>
          </div>
        )}
      </div>

      <div className="receipt-divider" />
      <div className="receipt-row">
        <span>Bill No:</span>
        <strong>{bill.bill_number}</strong>
      </div>
      <div className="receipt-row">
        <span>Date:</span>
        <span>{bill.created_at}</span>
      </div>
      <div className="receipt-row">
        <span>Sold By:</span>
        <span>{bill.sold_by_name || bill.cashier_name}</span>
      </div>
      <div className="receipt-row">
        <span>Customer:</span>
        <span>
          {bill.customer_name || 'Walk-in'}
          {bill.customer_phone ? ` (${bill.customer_phone})` : ''}
        </span>
      </div>

      <div className="receipt-divider" />
      {(bill.items || []).map((it) => (
        <div key={it.id} style={{ marginBottom: 4 }}>
          <div className="receipt-row">
            <span>
              {it.product_name_snapshot} x{it.quantity}
            </span>
            <span>{formatCurrency(it.line_total, sym)}</span>
          </div>
          <div className="muted tiny">
            Code: {it.item_code_snapshot} @ {formatCurrency(it.unit_price, sym)}
          </div>
        </div>
      ))}

      <div className="receipt-divider" />
      <div className="receipt-row">
        <span>Subtotal:</span>
        <span>{formatCurrency(bill.subtotal, sym)}</span>
      </div>
      {bill.fixed_discount_amount > 0 && (
        <div className="receipt-row">
          <span>Fixed {bill.fixed_discount_percent}% Disc:</span>
          <span>-{formatCurrency(bill.fixed_discount_amount, sym)}</span>
        </div>
      )}
      {bill.family_discount_amount > 0 && (
        <div className="receipt-row">
          <span>
            Family Disc ({bill.family_discount_type === 'PERCENT' ? `${bill.family_discount_value}%` : 'Cash'}):
          </span>
          <span>-{formatCurrency(bill.family_discount_amount, sym)}</span>
        </div>
      )}
      {bill.loyalty_points_redeemed > 0 && (
        <div className="receipt-row">
          <span>Loyalty ({bill.loyalty_points_redeemed} pts):</span>
          <span>-{formatCurrency(bill.loyalty_discount_amount, sym)}</span>
        </div>
      )}
      <div className="receipt-row">
        <strong>TOTAL:</strong>
        <strong>{formatCurrency(bill.total_amount, sym)}</strong>
      </div>
      <div className="receipt-row">
        <span>Paid ({bill.payment_method}):</span>
        <span>{formatCurrency(bill.amount_paid, sym)}</span>
      </div>
      <div className="receipt-row">
        <span>Change:</span>
        <span>{formatCurrency(bill.change_given, sym)}</span>
      </div>

      {bill.customer_id && (
        <>
          <div className="receipt-divider" />
          <div className="receipt-row">
            <span>Loyalty Earned:</span>
            <span>+{bill.loyalty_points_earned} pts</span>
          </div>
          <div className="receipt-row">
            <span>Points Balance:</span>
            <span>
              {bill.customer_current_points ?? 0} pts ({sym}
              {bill.customer_current_points ?? 0})
            </span>
          </div>
        </>
      )}

      <div className="receipt-divider" />
      <div className="receipt-center tiny">{settings.receipt_footer || ''}</div>
    </div>
  );
}

export default function ReceiptModal({ title, bill, settings, isReprint = false, onClose, onPrint, notify }) {
  async function copyText() {
    try {
      await navigator.clipboard.writeText(buildWhatsAppBillText(bill, settings));
      notify('Bill text copied for WhatsApp');
    } catch {
      notify('Could not copy automatically', 'error');
    }
  }

  return (
    <div className="modal-overlay no-print" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card">
        <div className="modal-header">
          <h3>{title}</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            &times;
          </button>
        </div>
        <div className="modal-body">
          <BillReceiptContent bill={bill} settings={settings} isReprint={isReprint} />
          <div className="field-row" style={{ marginTop: 14, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" onClick={copyText}>
              Copy Text
            </button>
            <button type="button" className="btn btn-whatsapp" onClick={() => openWhatsAppForBill(bill, settings)}>
              Send on WhatsApp
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onPrint(<BillReceiptContent bill={bill} settings={settings} isReprint={isReprint} />)}
            >
              Print Bill
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
