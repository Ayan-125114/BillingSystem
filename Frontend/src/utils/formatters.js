export function formatCurrency(amount, symbol = '₹') {
  return `${symbol}${Number(amount || 0).toFixed(2)}`;
}

export function buildWhatsAppBillText(bill, settings = {}) {
  const sym = settings.currency_symbol || '₹';
  const lines = [
    `*${settings.store_name || 'Vastra Cloth House'}*`,
    settings.store_address || '',
    `Bill No: *${bill.bill_number}*${bill.reprint_count > 0 ? ` (REPRINT #${bill.reprint_count})` : ''}`,
    `Date: ${bill.created_at}`,
    `Sold By: ${bill.sold_by_name || bill.cashier_name}`,
    bill.customer_name
      ? `Customer: ${bill.customer_name}${bill.customer_phone ? ` (${bill.customer_phone})` : ''}`
      : '',
    '--------------------------------',
    ...(bill.items || []).map(
      (it) =>
        `${it.product_name_snapshot} (${it.item_code_snapshot}) x${it.quantity} = ${sym}${Number(it.line_total).toFixed(2)}`
    ),
    '--------------------------------',
    `Subtotal: ${sym}${Number(bill.subtotal).toFixed(2)}`
  ];

  if (bill.fixed_discount_amount > 0) {
    lines.push(`Fixed ${bill.fixed_discount_percent}% Discount: -${sym}${Number(bill.fixed_discount_amount).toFixed(2)}`);
  }
  if (bill.family_discount_amount > 0) {
    const famLabel =
      bill.family_discount_type === 'PERCENT'
        ? `Family Discount (${bill.family_discount_value}%)`
        : 'Family Discount (Cash)';
    lines.push(`${famLabel}: -${sym}${Number(bill.family_discount_amount).toFixed(2)}`);
  }
  if (bill.loyalty_points_redeemed > 0) {
    lines.push(
      `Loyalty Redeemed (${bill.loyalty_points_redeemed} pts): -${sym}${Number(bill.loyalty_discount_amount).toFixed(2)}`
    );
  }

  lines.push(`*Total Payable: ${sym}${Number(bill.total_amount).toFixed(2)}*`);
  lines.push(`Payment: ${bill.payment_method}`);
  if (bill.customer_id) {
    lines.push(
      `Loyalty Earned: +${bill.loyalty_points_earned} pts | Balance: ${bill.customer_current_points ?? 0} pts`
    );
  }
  if (settings.receipt_footer) lines.push('', settings.receipt_footer);
  return lines.filter(Boolean).join('\n');
}

export function openWhatsAppForBill(bill, settings = {}) {
  const rawPhone = String(bill.customer_phone || '').replace(/\D/g, '');
  const waPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
  const text = encodeURIComponent(buildWhatsAppBillText(bill, settings));
  const url = waPhone ? `https://wa.me/${waPhone}?text=${text}` : `https://wa.me/?text=${text}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}
