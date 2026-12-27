import React, { useState } from 'react';
import { Check, Copy, LogOut, X } from 'lucide-react';
import { api } from '../api.js';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export default function ProfileModal({ user, token, onClose, onSaved, onLogout }) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState(user.diet);
  const [allergens, setAllergens] = useState(user.allergens || []);
  const [budget, setBudget] = useState(user.budget || 500);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');

  const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
  const isLocalDev =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const mcpUrl = apiBase
    ? `${apiBase}/mcp`
    : isLocalDev
      ? `${window.location.protocol}//${window.location.hostname}:4000/mcp`
      : `${window.location.origin}/mcp`;
  const mcpConfig = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const toggleAllergen = (a) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const copy = (label, text) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(''), 1800);
    });
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await api.updateProfile({
        name,
        city,
        address,
        diet,
        allergens,
        budget: Number(budget) || 500,
      });
      onSaved(res.user);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ fontSize: 18 }}>Profile &amp; MCP Connection</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <form onSubmit={save}>
          <div className="field-row">
            <div className="field">
              <label>Name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label>City</label>
              <select value={city} onChange={(e) => setCity(e.target.value)}>
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label>Delivery address</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>

          <div className="field-row">
            <div className="field">
              <label>Diet</label>
              <select value={diet} onChange={(e) => setDiet(e.target.value)}>
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
            <div className="field">
              <label>Default budget (₹)</label>
              <input type="number" min="0" value={budget} onChange={(e) => setBudget(e.target.value)} />
            </div>
          </div>

          <div className="field">
            <label>Allergens strictly blocked in code</label>
            <div className="chip-grid">
              {ALLERGENS.map((a) => (
                <button
                  key={a}
                  type="button"
                  className={`chip-toggle ${allergens.includes(a) ? 'selected' : ''}`}
                  onClick={() => toggleAllergen(a)}
                >
                  {a.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, gap: 8 }}>
            <button type="button" className="btn btn-danger btn-sm" onClick={onLogout}>
              <LogOut size={14} /> Sign out
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? 'Saving...' : 'Save profile'}
            </button>
          </div>
        </form>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '20px 0' }} />

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ fontSize: 13.5 }}>Connect Claude Desktop / Cursor / MCP Inspector</strong>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => copy('config', mcpConfig)}
            >
              {copied === 'config' ? <Check size={13} /> : <Copy size={13} />}
              {copied === 'config' ? 'Copied' : 'Copy JSON'}
            </button>
          </div>
          <div className="code-box">{mcpConfig}</div>
        </div>
      </div>
    </div>
  );
}

