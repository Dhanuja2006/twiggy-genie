import React, { useState } from 'react';
import { ShieldCheck, Sparkles, Terminal, Zap } from 'lucide-react';
import { api, setToken } from '../api.js';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export default function AuthView({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState('veg');
  const [allergens, setAllergens] = useState([]);
  const [budget, setBudget] = useState(500);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const toggleAllergen = (a) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({
              name,
              email,
              password,
              city,
              address,
              diet,
              allergens,
              budget: Number(budget) || 500,
            });
      setToken(data.token);
      onAuth(data.user, data.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = () => {
    setMode('login');
    setEmail('demo@twiggy.in');
    setPassword('demo1234');
    setError('');
  };

  return (
    <div className="auth-shell">
      <section className="auth-hero">
        <div className="hero-brand brand-font">
          <div className="hero-logo">
            <Sparkles size={22} />
          </div>
          Twiggy Genie
        </div>

        <div className="hero-copy">
          <h1>
            Order food with AI — <span>safely, every single time.</span>
          </h1>
          <p>
            One commerce backend, one remote MCP server at <code>/mcp</code>, and Genie — our
            streaming AI assistant with code-enforced diet, allergen, budget, and confirmation
            guardrails across 120 restaurants and 3,000 dishes.
          </p>
          <div className="hero-pills">
            <div className="hero-pill">
              <ShieldCheck size={16} color="#4ade80" /> Hard allergen &amp; diet guardrails
            </div>
            <div className="hero-pill">
              <Terminal size={16} color="#fdba74" /> Streamable HTTP MCP server
            </div>
            <div className="hero-pill">
              <Zap size={16} color="#fde047" /> Live order tracking via SSE
            </div>
          </div>
        </div>

        <div className="hero-footer">
          India AI Open · 6 Cities · Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="auth-tabs">
            <button
              type="button"
              className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              Create account
            </button>
          </div>

          {error && <div className="error-banner">{error}</div>}

          <form onSubmit={handleSubmit}>
            {mode === 'register' && (
              <div className="field">
                <label>Full name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Priya Sharma"
                />
              </div>
            )}

            <div className="field">
              <label>Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>

            <div className="field">
              <label>Password</label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 6 characters' : '••••••••'}
              />
            </div>

            {mode === 'register' && (
              <>
                <div className="field-row">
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
                  <div className="field">
                    <label>Diet preference</label>
                    <select value={diet} onChange={(e) => setDiet(e.target.value)}>
                      <option value="veg">Vegetarian</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="nonveg">Non-Veg</option>
                    </select>
                  </div>
                </div>

                <div className="field-row">
                  <div className="field">
                    <label>Default budget (₹)</label>
                    <input
                      type="number"
                      min="100"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Delivery address</label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Optional street address"
                    />
                  </div>
                </div>

                <div className="field">
                  <label>Allergens to strictly block</label>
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
              </>
            )}

            <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign in to Twiggy' : 'Create account'}
            </button>
          </form>

          <div className="demo-hint">
            <span>Demo user: demo@twiggy.in / demo1234</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={fillDemo}>
              Fill demo
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

