import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

export default function SettingsPage({ settings, onSettingsSaved, notify }) {
  const [form, setForm] = useState({ ...settings });

  useEffect(() => {
    apiRequest('/api/settings')
      .then((res) => setForm(res.settings))
      .catch((err) => notify(err.message, 'error'));
  }, []);

  function updateField(key, val) {
    setForm((prev) => ({ ...prev, [key]: val }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(form)
      });
      onSettingsSaved(res.settings);
      notify('Settings saved');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Shop &amp; Loyalty Settings</h2>
          <p className="muted">Configure shop receipt header, fixed discount %, and loyalty rules (10 pts / ₹1000, 1 pt = ₹1)</p>
        </div>
      </div>

      <div className="card narrow-card">
        <form className="stack-md" onSubmit={handleSubmit}>
          <div className="split-2">
            <div className="field">
              <label htmlFor="s-name">Shop Name</label>
              <input id="s-name" required value={form.store_name || ''} onChange={(e) => updateField('store_name', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="s-cur">Currency Symbol</label>
              <input id="s-cur" required maxLength={5} value={form.currency_symbol || '₹'} onChange={(e) => updateField('currency_symbol', e.target.value)} />
            </div>
          </div>

          <div className="split-2">
            <div className="field">
              <label htmlFor="s-phone">Shop Phone</label>
              <input id="s-phone" required value={form.store_phone || ''} onChange={(e) => updateField('store_phone', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="s-tax">GST / Tax ID</label>
              <input id="s-tax" required value={form.store_tax_id || ''} onChange={(e) => updateField('store_tax_id', e.target.value)} />
            </div>
          </div>

          <div className="field">
            <label htmlFor="s-addr">Shop Address</label>
            <input id="s-addr" required value={form.store_address || ''} onChange={(e) => updateField('store_address', e.target.value)} />
          </div>

          <hr />
          <h4>Loyalty &amp; Discount Rules</h4>

          <div className="split-2">
            <div className="field">
              <label htmlFor="s-unit">Spend Amount (₹)</label>
              <input
                id="s-unit"
                type="number"
                min="1"
                step="1"
                required
                value={form.loyalty_earn_spend_unit || '1000'}
                onChange={(e) => updateField('loyalty_earn_spend_unit', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="s-pts">Points Given per Spend Unit</label>
              <input
                id="s-pts"
                type="number"
                min="1"
                step="1"
                required
                value={form.loyalty_earn_points_per_unit || '10'}
                onChange={(e) => updateField('loyalty_earn_points_per_unit', e.target.value)}
              />
            </div>
          </div>

          <div className="split-2">
            <div className="field">
              <label htmlFor="s-val">1 Point Value (₹)</label>
              <input
                id="s-val"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={form.loyalty_point_value || '1'}
                onChange={(e) => updateField('loyalty_point_value', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="s-fix">Fixed Discount (%)</label>
              <input
                id="s-fix"
                type="number"
                min="1"
                max="100"
                step="1"
                required
                value={form.fixed_discount_percent || '20'}
                onChange={(e) => updateField('fixed_discount_percent', e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="s-foot">Receipt Footer Message</label>
            <input id="s-foot" required value={form.receipt_footer || ''} onChange={(e) => updateField('receipt_footer', e.target.value)} />
          </div>

          <button type="submit" className="btn btn-primary">
            Save Settings
          </button>
        </form>
      </div>
    </section>
  );
}
