import React, { useEffect, useState } from 'react';
import { Package, Sparkles, Store, Terminal, User } from 'lucide-react';
import { api, getToken, setToken } from './api.js';
import AuthView from './components/AuthView.jsx';
import GenieChat from './components/GenieChat.jsx';
import CartPanel from './components/CartPanel.jsx';
import RestaurantsView from './components/RestaurantsView.jsx';
import OrdersView from './components/OrdersView.jsx';
import ProfileModal from './components/ProfileModal.jsx';

export default function App() {
  const [token, setTokenState] = useState(() => getToken());
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(Boolean(getToken()));
  const [tab, setTab] = useState('genie');
  const [cart, setCart] = useState(null);
  const [orders, setOrders] = useState([]);
  const [showProfile, setShowProfile] = useState(false);

  const loadWorkspaceData = async () => {
    const [cartData, ordersData] = await Promise.all([api.getCart(), api.getOrders()]);
    setCart(cartData);
    setOrders(ordersData.orders || []);
  };

  useEffect(() => {
    if (!token) {
      setBooting(false);
      return;
    }
    api
      .getProfile()
      .then(async (data) => {
        setUser(data.user);
        await loadWorkspaceData();
      })
      .catch(() => {
        setToken('');
        setTokenState('');
        setUser(null);
      })
      .finally(() => setBooting(false));
  }, [token]);

  // Live SSE order tracking subscription (G3)
  useEffect(() => {
    if (!user || !token) return;
    return api.subscribeOrderStream((updated) => {
      setOrders((prev) => {
        const exists = prev.some((o) => o.order_id === updated.order_id);
        if (exists) return prev.map((o) => (o.order_id === updated.order_id ? updated : o));
        return [updated, ...prev];
      });
    });
  }, [user, token]);

  // Serverless fallback: poll active orders every 5s so time-based simulator updates show smoothly even after SSE timeout
  const hasActiveOrder = orders.some((o) => !['DELIVERED', 'CANCELLED'].includes(o.status));
  useEffect(() => {
    if (!user || !token || !hasActiveOrder) return;
    const id = setInterval(() => {
      api
        .getOrders()
        .then((data) => {
          if (Array.isArray(data.orders)) setOrders(data.orders);
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(id);
  }, [user, token, hasActiveOrder]);

  const handleAuth = (newUser, newToken) => {
    setTokenState(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    setToken('');
    setTokenState('');
    setUser(null);
    setShowProfile(false);
  };

  const upsertOrder = (order) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.order_id === order.order_id);
      if (exists) return prev.map((o) => (o.order_id === order.order_id ? order : o));
      return [order, ...prev];
    });
  };

  if (booting) {
    return (
      <div style={{ height: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!user) {
    return <AuthView onAuth={handleAuth} />;
  }

  const activeOrderCount = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Sparkles size={18} />
          </div>
          <div>
            <div className="brand-text brand-font">Twiggy Genie</div>
            <div className="brand-sub">{user.city} · Safe MCP Ordering</div>
          </div>
        </div>

        <nav className="nav-tabs">
          <button
            type="button"
            className={`nav-tab ${tab === 'genie' ? 'active' : ''}`}
            onClick={() => setTab('genie')}
          >
            <Sparkles size={14} /> Genie Chat
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'restaurants' ? 'active' : ''}`}
            onClick={() => setTab('restaurants')}
          >
            <Store size={14} /> Restaurants
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'orders' ? 'active' : ''}`}
            onClick={() => setTab('orders')}
          >
            <Package size={14} /> Orders
            {activeOrderCount > 0 && <span className="nav-badge">{activeOrderCount}</span>}
          </button>
        </nav>

        <div className="topbar-right">
          <button type="button" className="profile-pill" onClick={() => setShowProfile(true)}>
            <Terminal size={13} color="#fc5c24" />
            MCP
          </button>
          <button type="button" className="profile-pill" onClick={() => setShowProfile(true)}>
            <span className={`diet-badge diet-${user.diet}`}>{user.diet}</span>
            <User size={14} />
            <span>{user.name.split(' ')[0]}</span>
          </button>
        </div>
      </header>

      {tab === 'genie' && (
        <main className="genie-workspace">
          <GenieChat
            user={user}
            orders={orders}
            onCartRefresh={async () => setCart(await api.getCart())}
            onOrderPlaced={(o) => upsertOrder(o)}
          />
          <CartPanel
            cart={cart}
            user={user}
            onCartChange={setCart}
            onOrderPlaced={(o) => {
              upsertOrder(o);
              setTab('orders');
            }}
          />
        </main>
      )}

      {tab === 'restaurants' && (
        <RestaurantsView user={user} onCartChange={setCart} />
      )}

      {tab === 'orders' && (
        <OrdersView orders={orders} onOrderUpdate={upsertOrder} />
      )}

      {showProfile && (
        <ProfileModal
          user={user}
          token={token}
          onClose={() => setShowProfile(false)}
          onSaved={(u) => setUser(u)}
          onLogout={handleLogout}
        />
      )}
    </div>
  );
}

