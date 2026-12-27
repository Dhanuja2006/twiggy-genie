import React, { useState } from 'react';
import { AlertTriangle, Clock, ShieldCheck, ShoppingBag, Trash2 } from 'lucide-react';
import { api } from '../api.js';

export default function CartPanel({ cart, user, onCartChange, onOrderPlaced }) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [highValueStep, setHighValueStep] = useState(false);
  const [error, setError] = useState('');

  const updateQty = async (dishId, nextQty) => {
    setBusy(true);
    setError('');
    setPreview(null);
    setHighValueStep(false);
    try {
      const updated = await api.updateCartItem(dishId, nextQty);
      onCartChange(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const clearAll = async () => {
    setBusy(true);
    setError('');
    setPreview(null);
    setHighValueStep(false);
    try {
      const updated = await api.clearCart();
      onCartChange(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    setError('');
    try {
      const p = await api.previewOrder();
      setPreview(p);
      setHighValueStep(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handlePlace = async () => {
    if (!preview) return;
    if (preview.requires_high_value_confirm && !highValueStep) {
      setHighValueStep(true);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const order = await api.placeOrder(
        preview.confirmation_id,
        preview.requires_high_value_confirm ? true : false
      );
      setPreview(null);
      setHighValueStep(false);
      onCartChange({
        restaurant_id: null,
        restaurant_name: null,
        items: [],
        item_count: 0,
        subtotal: 0,
        delivery_fee: 0,
        tax: 0,
        total: 0,
        eta_minutes: null,
        requires_high_value_confirm: false,
      });
      onOrderPlaced?.(order);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="cart-pane">
      <div className="cart-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShoppingBag size={18} color="#fc5c24" />
          <h3 style={{ fontSize: 15 }}>Live Cart</h3>
          {cart?.item_count > 0 && <span className="nav-badge">{cart.item_count}</span>}
        </div>
        {cart?.item_count > 0 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={clearAll}
            disabled={busy}
            title="Clear cart"
          >
            <Trash2 size={14} /> Clear
          </button>
        )}
      </div>

      <div className="cart-body">
        {error && <div className="error-banner">{error}</div>}

        {!cart || cart.item_count === 0 ? (
          <div className="cart-empty">
            <ShoppingBag size={36} strokeWidth={1.5} style={{ opacity: 0.45, marginBottom: 10 }} />
            <div style={{ fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
              Your cart is empty
            </div>
            <div style={{ fontSize: 13 }}>
              Ask Genie to build an order or add dishes from the Restaurants tab.
            </div>
          </div>
        ) : (
          <>
            <div className="cart-rest-banner">
              <div>
                <div style={{ fontWeight: 700 }}>{cart.restaurant_name}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  ID: {cart.restaurant_id}
                </div>
              </div>
              {cart.eta_minutes && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600, fontSize: 12.5 }}>
                  <Clock size={13} /> {cart.eta_minutes}m
                </div>
              )}
            </div>

            {cart.items.map((item) => (
              <div className="cart-item" key={item.dish_id}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: 2,
                        border: `1.5px solid ${
                          item.veg_type === 'veg' ? '#15803d' : item.veg_type === 'egg' ? '#b45309' : '#b91c1c'
                        }`,
                        display: 'inline-block',
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ fontWeight: 600, fontSize: 13.5 }}>{item.name}</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-subtle)', marginTop: 3 }}>
                    ₹{item.price} each · Spice {item.spice_level}/5
                    {item.jain_friendly ? ' · Jain' : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
                  <div className="qty-control">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => updateQty(item.dish_id, item.quantity - 1)}
                    >
                      −
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => updateQty(item.dish_id, item.quantity + 1)}
                    >
                      +
                    </button>
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                    ₹{item.price * item.quantity}
                  </div>
                </div>
              </div>
            ))}
          </>
        )}
      </div>

      {cart && cart.item_count > 0 && (
        <div className="cart-footer">
          <div className="safety-strip">
            <ShieldCheck size={15} />
            <span>
              Verified safe for <strong>{user.diet}</strong>
              {user.allergens?.length ? ` · No ${user.allergens.join(', ')}` : ''}
            </span>
          </div>

          {cart.requires_high_value_confirm && (
            <div className="warn-strip">
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                Above ₹2,000 guardrail: placing this order requires explicit double confirmation.
              </span>
            </div>
          )}

          <div className="bill-row">
            <span>Subtotal</span>
            <span>₹{cart.subtotal}</span>
          </div>
          <div className="bill-row">
            <span>Delivery fee {cart.delivery_fee === 0 ? '(free above ₹500)' : ''}</span>
            <span>₹{cart.delivery_fee}</span>
          </div>
          <div className="bill-row">
            <span>GST (5%)</span>
            <span>₹{cart.tax}</span>
          </div>
          <div className="bill-row total">
            <span>Total</span>
            <span>₹{cart.total}</span>
          </div>

          {!preview ? (
            <button
              type="button"
              className="btn btn-primary btn-block"
              style={{ marginTop: 12 }}
              disabled={busy}
              onClick={handlePreview}
            >
              Preview Order (get confirmation id)
            </button>
          ) : (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6 }}>
                Confirmation ID: <code>{preview.confirmation_id}</code>
              </div>
              {highValueStep && (
                <div className="warn-strip" style={{ marginBottom: 8 }}>
                  <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                  <span>Confirm again to place high-value order of ₹{preview.total}?</span>
                </div>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  disabled={busy}
                  onClick={handlePlace}
                >
                  {highValueStep
                    ? `Confirm ₹${preview.total}`
                    : preview.requires_high_value_confirm
                      ? 'Continue (1/2)'
                      : 'Place Order'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => {
                    setPreview(null);
                    setHighValueStep(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

