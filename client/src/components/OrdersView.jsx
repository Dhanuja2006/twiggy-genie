import React, { useState } from 'react';
import { Package, XCircle } from 'lucide-react';
import { api } from '../api.js';

const STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export default function OrdersView({ orders, onOrderUpdate }) {
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const handleCancel = async (orderId) => {
    setBusyId(orderId);
    setError('');
    try {
      const updated = await api.cancelOrder(orderId, 'Cancelled from Orders view');
      onOrderUpdate(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="page-scroll">
      <div className="page-container" style={{ maxWidth: 860 }}>
        <div style={{ marginBottom: 18 }}>
          <h2 style={{ fontSize: 22 }}>Your Orders</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-muted)' }}>
            Order status updates automatically via our live backend simulator (SSE): PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED.
          </p>
        </div>

        {error && <div className="error-banner">{error}</div>}

        {orders.length === 0 ? (
          <div
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
              padding: 48,
              textAlign: 'center',
              color: 'var(--text-muted)',
            }}
          >
            <Package size={36} style={{ opacity: 0.4, marginBottom: 10 }} />
            <div style={{ fontWeight: 600 }}>No orders placed yet</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              Place an order with Genie or from your cart to watch the live tracker!
            </div>
          </div>
        ) : (
          orders.map((o) => {
            const currentIdx = STEPS.indexOf(o.status);
            const canCancel = !['DELIVERED', 'OUT_FOR_DELIVERY', 'CANCELLED'].includes(o.status);
            const isLive = !['DELIVERED', 'CANCELLED'].includes(o.status);

            return (
              <div key={o.order_id} className="order-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 16 }}>{o.restaurant_name}</strong>
                      <code style={{ fontSize: 11.5, color: 'var(--text-subtle)' }}>{o.order_id}</code>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 3 }}>
                      Deliver to: {o.delivery_address} · ETA ~{o.eta_minutes}m
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span
                      className={`diet-badge ${
                        o.status === 'CANCELLED'
                          ? 'diet-nonveg'
                          : o.status === 'DELIVERED'
                            ? 'diet-veg'
                            : 'diet-jain'
                      }`}
                    >
                      {o.status}
                    </span>
                    <div style={{ fontWeight: 700, marginTop: 4 }}>₹{o.total}</div>
                  </div>
                </div>

                {o.status !== 'CANCELLED' && (
                  <div className="stepper">
                    {STEPS.map((st, idx) => (
                      <div
                        key={st}
                        className={`step ${idx < currentIdx ? 'done' : idx === currentIdx ? 'active' : ''}`}
                      >
                        <div className="step-bar" />
                        <span>{st.replace(/_/g, ' ')}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>
                  {o.items.map((it) => `${it.quantity}× ${it.name}`).join(', ')}
                </div>

                {Array.isArray(o.timeline) && o.timeline.length > 0 && (
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--text-subtle)',
                      background: 'var(--bg)',
                      borderRadius: 8,
                      padding: '8px 10px',
                      marginBottom: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    {o.timeline.map((t, i) => (
                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                        <span>
                          <strong style={{ color: 'var(--text-muted)' }}>{t.status}</strong> — {t.note}
                        </span>
                        <span style={{ whiteSpace: 'nowrap' }}>
                          {t.timestamp ? new Date(t.timestamp).toLocaleTimeString() : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  {isLive ? (
                    <span className="agent-status" style={{ fontSize: 12 }}>
                      <span className="dot-live" />
                      Auto-updating via simulator
                    </span>
                  ) : (
                    <span />
                  )}
                  {canCancel && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busyId === o.order_id}
                      onClick={() => handleCancel(o.order_id)}
                    >
                      <XCircle size={13} /> Cancel order
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

