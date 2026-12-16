import { useCallback, useEffect, useState } from 'react';
import { apiRequest, setUnauthorizedHandler } from './api/client';
import Layout from './components/Layout';
import ReceiptModal from './components/ReceiptModal';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import BillingPage from './pages/BillingPage';
import BillsPage from './pages/BillsPage';
import PurchaseReturnPage from './pages/PurchaseReturnPage';
import StockPage from './pages/StockPage';
import CustomersPage from './pages/CustomersPage';
import PerformancePage from './pages/PerformancePage';
import EmployeesPage from './pages/EmployeesPage';
import AuditLogsPage from './pages/AuditLogsPage';
import SettingsPage from './pages/SettingsPage';

function getDefaultViewForUser(user) {
  // Employees start directly on fast barcode billing
  if (user?.role === 'employee') return 'billing';
  return 'dashboard';
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState(null);
  const [settings, setSettings] = useState({});
  const [activeView, setActiveView] = useState('dashboard');
  const [toasts, setToasts] = useState([]);

  const [receiptModal, setReceiptModal] = useState(null); // { title, bill, isReprint }
  const [printNode, setPrintNode] = useState(null);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');

  const notify = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
    });

    apiRequest('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        setSettings(res.settings);
        setActiveView(getDefaultViewForUser(res.user));
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setBooting(false));
  }, []);

  function triggerPrint(node) {
    setPrintNode(node);
    setTimeout(() => {
      window.print();
    }, 60);
  }

  function handleLoginSuccess(loggedInUser, loadedSettings) {
    setUser(loggedInUser);
    setSettings(loadedSettings);
    setActiveView(getDefaultViewForUser(loggedInUser));
    notify(`Welcome, ${loggedInUser.fullName}`);
  }

  async function handleLogout() {
    await apiRequest('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
    setUser(null);
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPass, newPassword: newPass })
      });
      notify('Password updated');
      setPasswordModalOpen(false);
      setCurPass('');
      setNewPass('');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <>
      <div id="toast-container" className="no-print" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            {t.message}
          </div>
        ))}
      </div>

      {booting ? (
        <div className="login-shell">
          <div className="login-card">
            <p className="muted">Loading Vastra Billing...</p>
          </div>
        </div>
      ) : !user ? (
        <LoginPage onLoginSuccess={handleLoginSuccess} />
      ) : (
        <Layout
          user={user}
          settings={settings}
          activeView={activeView}
          onNavigate={setActiveView}
          onLogout={handleLogout}
          onOpenPasswordModal={() => setPasswordModalOpen(true)}
        >
          {activeView === 'dashboard' && (
            <DashboardPage settings={settings} onNavigate={setActiveView} notify={notify} />
          )}
          {activeView === 'billing' && (
            <BillingPage
              user={user}
              settings={settings}
              notify={notify}
              onBillCreated={(bill, nextSettings) => {
                setSettings(nextSettings);
                setReceiptModal({ title: `Bill Saved — ${bill.bill_number}`, bill, isReprint: false });
              }}
            />
          )}
          {activeView === 'bills' && (
            <BillsPage
              settings={settings}
              notify={notify}
              onShowReceipt={(title, bill, isReprint, nextSettings) => {
                if (nextSettings) setSettings(nextSettings);
                setReceiptModal({ title, bill, isReprint });
              }}
            />
          )}
          {activeView === 'returns' && (
            <PurchaseReturnPage settings={settings} onPrintContent={triggerPrint} notify={notify} />
          )}
          {activeView === 'stock' && (
            <StockPage user={user} settings={settings} onPrintContent={triggerPrint} notify={notify} />
          )}
          {activeView === 'customers' && <CustomersPage user={user} settings={settings} notify={notify} />}
          {activeView === 'performance' && <PerformancePage settings={settings} notify={notify} />}
          {activeView === 'employees' && <EmployeesPage notify={notify} />}
          {activeView === 'audit' && <AuditLogsPage notify={notify} />}
          {activeView === 'settings' && (
            <SettingsPage settings={settings} onSettingsSaved={setSettings} notify={notify} />
          )}
        </Layout>
      )}

      {receiptModal && (
        <ReceiptModal
          title={receiptModal.title}
          bill={receiptModal.bill}
          settings={settings}
          isReprint={receiptModal.isReprint}
          notify={notify}
          onClose={() => setReceiptModal(null)}
          onPrint={triggerPrint}
        />
      )}

      {passwordModalOpen && (
        <div
          className="modal-overlay no-print"
          onClick={(e) => e.target === e.currentTarget && setPasswordModalOpen(false)}
        >
          <div className="modal-card">
            <div className="modal-header">
              <h3>Change Password</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPasswordModalOpen(false)}>
                &times;
              </button>
            </div>
            <form className="modal-body stack-md" onSubmit={handleChangePassword}>
              <div className="field">
                <label htmlFor="cp-cur">Current Password</label>
                <input id="cp-cur" type="password" required value={curPass} onChange={(e) => setCurPass(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="cp-new">New Password (min 8 chars)</label>
                <input
                  id="cp-new"
                  type="password"
                  required
                  minLength={8}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary">
                Update Password
              </button>
            </form>
          </div>
        </div>
      )}

      <div className="print-only">{printNode}</div>
    </>
  );
}
