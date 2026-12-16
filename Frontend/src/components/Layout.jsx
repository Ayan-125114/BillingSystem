export default function Layout({
  user,
  settings,
  activeView,
  onNavigate,
  onLogout,
  onOpenPasswordModal,
  children
}) {
  const isAdmin = user.role === 'admin';
  const isManagerOrAdmin = user.role === 'admin' || user.role === 'manager';

  const navItems = [
    ...(isManagerOrAdmin ? [{ id: 'dashboard', label: 'Dashboard & Sales' }] : []),
    { id: 'billing', label: 'Fast Billing (Barcode POS)' },
    { id: 'bills', label: 'Bills & Re-Print' },
    { id: 'returns', label: 'Purchase Return (Stock)' },
    { id: 'stock', label: 'All Stock & Barcode Labels' },
    { id: 'customers', label: 'Customers & Loyalty' },
    ...(isManagerOrAdmin ? [{ id: 'performance', label: 'Employee Performance' }] : []),
    ...(isAdmin ? [{ id: 'employees', label: 'Add / Manage Employees' }] : []),
    ...(isManagerOrAdmin ? [{ id: 'audit', label: 'Audit Logs' }] : []),
    ...(isAdmin ? [{ id: 'settings', label: 'Shop Settings' }] : [])
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar no-print">
        <div className="sidebar-brand">
          <div className="brand-badge">VC</div>
          <div>
            <div className="sidebar-title">{settings.store_name || 'Vastra Cloth House'}</div>
            <div className="sidebar-sub">Cloth Shop Billing</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${activeView === item.id ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-pill">
            <div className="user-avatar">{(user.fullName || 'U')[0].toUpperCase()}</div>
            <div>
              <div className="user-name">{user.fullName}</div>
              <div className="role-badge">{user.role}</div>
            </div>
          </div>
          <div className="sidebar-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenPasswordModal}>
              Password
            </button>
            <button type="button" className="btn btn-danger-outline btn-sm" onClick={onLogout}>
              Logout
            </button>
          </div>
        </div>
      </aside>

      <main className="main-content no-print">{children}</main>
    </div>
  );
}
