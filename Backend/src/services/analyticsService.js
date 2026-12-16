function getEmployeePerformance(db, period = 'all') {
  let dateFilter = '';
  if (period === 'today') {
    dateFilter = "AND date(b.created_at) = date('now', 'localtime')";
  } else if (period === 'month') {
    dateFilter = "AND strftime('%Y-%m', b.created_at) = strftime('%Y-%m', 'now', 'localtime')";
  } else if (period === 'year') {
    dateFilter = "AND strftime('%Y', b.created_at) = strftime('%Y', 'now', 'localtime')";
  }

  return db
    .prepare(
      `SELECT u.id, u.username, u.full_name, u.role, u.is_active,
              COUNT(DISTINCT b.id) AS bills_count,
              COALESCE(SUM(b.total_amount), 0) AS total_sales,
              COALESCE(SUM(b.discount_amount), 0) AS total_discounts,
              COALESCE((
                SELECT SUM(bi.quantity)
                FROM bill_items bi
                JOIN bills b2 ON b2.id = bi.bill_id
                WHERE b2.sold_by_id = u.id
                ${dateFilter.replace(/b\./g, 'b2.')}
              ), 0) AS items_sold
       FROM users u
       LEFT JOIN bills b ON b.sold_by_id = u.id ${dateFilter}
       GROUP BY u.id
       ORDER BY total_sales DESC, bills_count DESC, u.full_name ASC`
    )
    .all();
}

function getDashboardSummary(db, userRole) {
  const todayStats = db
    .prepare(
      `SELECT COUNT(*) AS today_bills, COALESCE(SUM(total_amount), 0) AS today_sales
       FROM bills WHERE date(created_at) = date('now', 'localtime')`
    )
    .get();

  const monthStats = db
    .prepare(
      `SELECT COUNT(*) AS month_bills, COALESCE(SUM(total_amount), 0) AS month_sales
       FROM bills WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now', 'localtime')`
    )
    .get();

  const yearStats = db
    .prepare(
      `SELECT COUNT(*) AS year_bills, COALESCE(SUM(total_amount), 0) AS year_sales
       FROM bills WHERE strftime('%Y', created_at) = strftime('%Y', 'now', 'localtime')`
    )
    .get();

  const stockStats = db
    .prepare(
      `SELECT COUNT(*) AS total_items,
              COALESCE(SUM(stock_qty), 0) AS total_units,
              COALESCE(SUM(stock_qty * unit_price), 0) AS total_stock_value
       FROM products WHERE is_active = 1`
    )
    .get();

  const returnStats = db
    .prepare(
      `SELECT COUNT(*) AS total_returns,
              COALESCE(SUM(quantity), 0) AS total_returned_units,
              COALESCE(SUM(total_amount), 0) AS total_return_value
       FROM stock_purchase_returns`
    )
    .get();

  const lowStockProducts = db
    .prepare(
      `SELECT id, item_code, name, category, unit_price, stock_qty, low_stock_threshold
       FROM products WHERE is_active = 1 AND stock_qty <= low_stock_threshold
       ORDER BY stock_qty ASC, name ASC LIMIT 10`
    )
    .all();

  const topCustomers = db
    .prepare(
      `SELECT id, name, phone, loyalty_points, total_spent
       FROM customers ORDER BY loyalty_points DESC, total_spent DESC LIMIT 5`
    )
    .all();

  const recentBills = db
    .prepare(
      `SELECT b.id, b.bill_number, b.total_amount, b.discount_amount, b.payment_method,
              b.reprint_count, b.created_at, su.full_name AS sold_by_name,
              COALESCE(c.name, 'Walk-in') AS customer_name, c.phone AS customer_phone
       FROM bills b
       JOIN users su ON su.id = b.sold_by_id
       LEFT JOIN customers c ON c.id = b.customer_id
       ORDER BY b.id DESC LIMIT 8`
    )
    .all();

  const payload = {
    todayStats,
    monthStats,
    yearStats,
    stockStats,
    returnStats,
    lowStockProducts,
    topCustomers,
    recentBills
  };

  if (userRole === 'admin' || userRole === 'manager') {
    payload.employeePerformance = getEmployeePerformance(db, 'all');
  }

  return payload;
}

module.exports = { getEmployeePerformance, getDashboardSummary };
