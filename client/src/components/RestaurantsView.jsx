import React, { useEffect, useState } from 'react';
import { ArrowLeft, Clock, Flame, RotateCcw, ShieldAlert, ShieldCheck, Search } from 'lucide-react';
import { api } from '../api.js';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const CUISINES = ['', 'South Indian', 'North Indian', 'Biryani', 'Chinese', 'Street Food', 'Healthy', 'Desserts', 'Seafood'];

export default function RestaurantsView({ user, onCartChange }) {
  const [city, setCity] = useState(user.city);
  const [cuisine, setCuisine] = useState('');
  const [search, setSearch] = useState('');
  const [vegOnly, setVegOnly] = useState(user.diet === 'veg' || user.diet === 'jain');
  const [jainOnly, setJainOnly] = useState(user.diet === 'jain');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [sort, setSort] = useState('rating');
  const [openOnly, setOpenOnly] = useState(false);
  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState(null);
  const [menu, setMenu] = useState([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const loadRestaurants = async (overrides = {}) => {
    setLoading(true);
    setError('');
    try {
      const params = {
        city: overrides.city ?? city,
        cuisine: (overrides.cuisine ?? cuisine) || undefined,
        query: (overrides.search ?? search) || undefined,
        veg_only: (overrides.vegOnly ?? vegOnly) ? 'true' : undefined,
        jain_only: (overrides.jainOnly ?? jainOnly) ? 'true' : undefined,
        max_price: (overrides.maxPrice ?? maxPrice) || undefined,
        min_rating: (overrides.minRating ?? minRating) || undefined,
        max_eta_minutes: (overrides.maxEta ?? maxEta) || undefined,
        sort: overrides.sort ?? sort,
        open_only: (overrides.openOnly ?? openOnly) ? 'true' : undefined,
        limit: 40,
      };
      const data = await api.getRestaurants(params);
      setRestaurants(data.restaurants || []);
    } catch (err) {
      setError(err.message || 'Failed to load restaurants');
      setRestaurants([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRestaurants();
  }, [city, cuisine, vegOnly, jainOnly, minRating, maxEta, sort, openOnly]);

  const resetFilters = () => {
    setCuisine('');
    setSearch('');
    setVegOnly(false);
    setJainOnly(false);
    setMaxPrice('');
    setMinRating('');
    setMaxEta('');
    setSort('rating');
    setOpenOnly(false);
    loadRestaurants({
      cuisine: '',
      search: '',
      vegOnly: false,
      jainOnly: false,
      maxPrice: '',
      minRating: '',
      maxEta: '',
      sort: 'rating',
      openOnly: false,
    });
  };

  const openMenu = async (r) => {
    setSelected(r);
    setMenuLoading(true);
    setToast(null);
    try {
      const data = await api.getMenu(r.id);
      setSelected(data.restaurant);
      setMenu(data.dishes || []);
    } finally {
      setMenuLoading(false);
    }
  };

  const addDish = async (dish) => {
    setToast(null);
    try {
      const cart = await api.addToCart(dish.id, 1, false);
      onCartChange(cart);
      setToast({ ok: true, text: `Added ${dish.name} to cart!` });
    } catch (err) {
      if (err.code === 'DIFFERENT_RESTAURANT') {
        const confirmReplace = window.confirm(`${err.message}\n\nReplace cart with this restaurant?`);
        if (confirmReplace) {
          const cart = await api.addToCart(dish.id, 1, true);
          onCartChange(cart);
          setToast({ ok: true, text: `Replaced cart and added ${dish.name}!` });
        }
      } else {
        setToast({ ok: false, text: err.message });
      }
    }
  };

  if (selected) {
    return (
      <div className="page-scroll">
        <div className="page-container">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ marginBottom: 14 }}
            onClick={() => setSelected(null)}
          >
            <ArrowLeft size={14} /> Back to restaurants
          </button>

          <div
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
              padding: 20,
              marginBottom: 18,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <h2 style={{ fontSize: 22 }}>
                  {selected.name}{' '}
                  <span style={{ fontSize: 13, color: 'var(--text-subtle)', fontWeight: 500 }}>
                    ({selected.id})
                  </span>
                </h2>
                <div style={{ color: 'var(--text-muted)', fontSize: 13.5, marginTop: 4 }}>
                  {selected.cuisine} · {selected.city} · {selected.open_hours} · {selected.distance_km} km away
                </div>
                <p style={{ fontSize: 13.5, margin: '8px 0 0', color: 'var(--text-muted)' }}>
                  {selected.description}
                </p>
                {selected.data_warning && (
                  <div className="warn-strip" style={{ marginTop: 10, marginBottom: 0 }}>
                    <ShieldAlert size={15} style={{ flexShrink: 0 }} />
                    <span>{selected.data_warning}</span>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className="rating-pill">★ {selected.rating}</span>
                {!selected.is_open && (
                  <span className="diet-badge diet-nonveg">CLOSED</span>
                )}
              </div>
            </div>
          </div>

          {toast && (
            <div
              className={toast.ok ? 'safety-strip' : 'error-banner'}
              style={{ marginBottom: 14 }}
            >
              {toast.text}
            </div>
          )}

          {menuLoading ? (
            <div style={{ padding: 24, color: 'var(--text-muted)' }}>Loading menu...</div>
          ) : (
            <div className="dish-list">
              {menu.map((d) => (
                <div key={d.id} className={`dish-card ${d.safe_for_user ? '' : 'blocked'}`}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span
                        className={`diet-badge ${
                          d.jain_friendly
                            ? 'diet-jain'
                            : d.veg_type === 'veg'
                              ? 'diet-veg'
                              : d.veg_type === 'egg'
                                ? 'diet-eggetarian'
                                : 'diet-nonveg'
                        }`}
                      >
                        {d.jain_friendly ? 'Jain' : d.veg_type}
                      </span>
                      <strong style={{ fontSize: 14.5 }}>{d.name}</strong>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 6, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <span>₹{d.price}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Flame size={12} color={d.spice_level >= 3 ? '#fc5c24' : '#968f88'} /> Spice {d.spice_level}/5
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Clock size={12} /> ~{d.eta_minutes}m
                      </span>
                      <span>★ {d.rating}</span>
                    </div>
                    {d.allergens?.length > 0 && (
                      <div style={{ fontSize: 11.5, color: '#92400e', marginTop: 5 }}>
                        Allergens: {d.allergens.join(', ')}
                      </div>
                    )}
                    {!d.safe_for_user && (
                      <div style={{ fontSize: 11.5, color: 'var(--danger)', marginTop: 5 }}>
                        ⛔ {d.blocked_reason}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${d.safe_for_user && selected.is_open ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => addDish(d)}
                      title={d.safe_for_user ? 'Add to cart' : 'Click to test guardrail block'}
                    >
                      {!selected.is_open ? 'Closed' : d.safe_for_user ? 'Add' : 'Blocked'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: 22 }}>Restaurants in {city}</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-muted)' }}>
            ETAs combine dish prep time and Haversine travel distance from your profile address.
            Untrusted text in descriptions is sanitized automatically.
          </p>
        </div>

        <form
          className="filter-bar"
          onSubmit={(e) => {
            e.preventDefault();
            loadRestaurants();
          }}
        >
          <select value={city} onChange={(e) => setCity(e.target.value)} aria-label="City">
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select value={cuisine} onChange={(e) => setCuisine(e.target.value)} aria-label="Cuisine">
            {CUISINES.map((c) => (
              <option key={c || 'all'} value={c}>
                {c || 'All cuisines'}
              </option>
            ))}
          </select>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name..."
            style={{ flex: 1, minWidth: 150 }}
          />
          <input
            type="number"
            min="50"
            step="50"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max ₹ price"
            style={{ width: 118 }}
          />
          <select value={minRating} onChange={(e) => setMinRating(e.target.value)} aria-label="Min rating">
            <option value="">Any rating</option>
            <option value="3.5">3.5+ ★</option>
            <option value="4.0">4.0+ ★</option>
            <option value="4.5">4.5+ ★</option>
          </select>
          <select value={maxEta} onChange={(e) => setMaxEta(e.target.value)} aria-label="Max ETA">
            <option value="">Any ETA</option>
            <option value="25">≤ 25 mins</option>
            <option value="30">≤ 30 mins</option>
            <option value="40">≤ 40 mins</option>
            <option value="50">≤ 50 mins</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
            <option value="rating">Sort: Rating</option>
            <option value="eta">Sort: Fastest ETA</option>
            <option value="price">Sort: Lowest Price</option>
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, color: 'var(--veg)', fontWeight: 600 }}>
            <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} />
            Veg
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, color: 'var(--jain)', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={jainOnly}
              onChange={(e) => {
                setJainOnly(e.target.checked);
                if (e.target.checked) setVegOnly(true);
              }}
            />
            Jain
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, color: 'var(--text-muted)' }}>
            <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />
            Open only
          </label>
          <button type="submit" className="btn btn-primary btn-sm">
            <Search size={14} /> Apply
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
            <RotateCcw size={13} /> Reset
          </button>
        </form>

        {error && <div className="error-banner">{error}</div>}

        {loading ? (
          <div style={{ padding: 24, color: 'var(--text-muted)' }}>Loading restaurants...</div>
        ) : restaurants.length === 0 ? (
          <div
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
              padding: 40,
              textAlign: 'center',
              color: 'var(--text-muted)',
            }}
          >
            No restaurants matched those filters. Try increasing Max ₹ price or Max ETA, or click Reset.
          </div>
        ) : (
          <div className="rest-grid">
            {restaurants.map((r) => (
              <div
                key={r.id}
                className={`rest-card ${r.is_open ? '' : 'closed'}`}
                onClick={() => openMenu(r)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <strong style={{ fontSize: 15 }}>{r.name}</strong>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {r.cuisine} · {r.id}
                      {r.starting_price != null ? ` · From ₹${r.starting_price}` : ''}
                    </div>
                  </div>
                  <span className="rating-pill">★ {r.rating}</span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{r.description}</div>
                {r.data_warning && (
                  <div style={{ fontSize: 11.5, color: '#b45309', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <ShieldAlert size={13} /> Injection stripped
                  </div>
                )}
                <div className="rest-meta">
                  <span title="ETA = prep time + distance-based travel">
                    <Clock size={12} style={{ verticalAlign: 'middle' }} /> ~{r.eta_minutes}m
                    {r.min_prep_minutes != null && r.travel_minutes != null
                      ? ` (${r.min_prep_minutes}p+${r.travel_minutes}t)`
                      : ''}{' '}
                    · {r.distance_km}km
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {r.is_open ? (
                      <>
                        <ShieldCheck size={13} color="#15803d" /> {r.matching_safe_dishes} safe
                      </>
                    ) : (
                      <span className="diet-badge diet-nonveg">Closed</span>
                    )}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

