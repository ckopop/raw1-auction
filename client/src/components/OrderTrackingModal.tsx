import { useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  MessageSquare,
  Package,
  Send,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { postOrderMessage, sellerShipOrderToHub } from '../api';
import type { DeliveryStage, OrderRecord, UserAccount } from '../types';
import { formatCurrency, formatRelativeTime } from '../utils/format';

interface OrderTrackingModalProps {
  order: OrderRecord;
  user: UserAccount;
  now: number;
  onOrderUpdated: (order: OrderRecord) => void;
  onClose: () => void;
}

const STEPS: { id: DeliveryStage; label: string; desc: string }[] = [
  { id: 'paid', label: '1. Buyer Paid', desc: 'Funds held securely in escrow · seller notified' },
  { id: 'seller_shipped_to_hub', label: '2. Shipped to Oction Hub', desc: 'Seller dispatched piece to platform hub' },
  { id: 'hub_inspecting', label: '3. Hub Inspection & Packaging', desc: 'Oction verifies condition & 1-of-1 authenticity' },
  { id: 'shipped_to_buyer', label: '4. Dispatched to Buyer', desc: 'Tracked global delivery from Oction Hub' },
  { id: 'delivered', label: '5. Delivered · Payout Released', desc: 'Buyer received piece · seller paid (90%)' },
];

const STAGE_INDEX: Record<DeliveryStage, number> = {
  pending_payment: -1,
  crypto_pending: -1,
  cancelled: -1,
  paid: 0,
  seller_shipped_to_hub: 1,
  hub_inspecting: 2,
  shipped_to_buyer: 3,
  delivered: 4,
};

export function OrderTrackingModal({
  order,
  user,
  now,
  onOrderUpdated,
  onClose,
}: OrderTrackingModalProps) {
  const [inboundTracking, setInboundTracking] = useState('');
  const [msgText, setMsgText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentIdx = STAGE_INDEX[order.deliveryStage] ?? -1;
  const isSeller = order.sellerId === user.id || user.role === 'admin';

  async function handleSellerShip(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await sellerShipOrderToHub(order.id, inboundTracking.trim() || undefined);
      onOrderUpdated(res.order);
      setInboundTracking('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark shipped.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    const clean = msgText.trim();
    if (!clean) return;
    setError(null);
    setBusy(true);
    try {
      const res = await postOrderMessage(order.id, clean);
      onOrderUpdated(res.order);
      setMsgText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="eyebrow">
              <Truck size={12} />
              <span>PLATFORM-CONTROLLED DELIVERY · {order.id.toUpperCase()}</span>
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 24,
                margin: '6px 0 0',
                fontWeight: 800,
                textTransform: 'uppercase',
              }}
            >
              Order Tracking & Delivery Help
            </h2>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="form-body">
          {/* Piece & Fee Breakdown */}
          <div
            style={{
              display: 'flex',
              gap: 14,
              alignItems: 'center',
              background: 'var(--surface-alt)',
              border: '2.5px solid var(--border)',
              padding: 14,
            }}
          >
            <img
              src={order.lotImageUrl}
              alt={order.lotTitle}
              style={{ width: 58, height: 76, objectFit: 'cover', border: '2px solid var(--border)' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 700, color: 'var(--lime)' }}>
                {order.lotNumber} · BUYER {order.buyerName} · SELLER {order.sellerName}
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800, textTransform: 'uppercase' }}>
                {order.lotTitle}
              </div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)', marginTop: 4 }}>
                Hammer {formatCurrency(order.subtotalUsd)} · Ship+Handling {formatCurrency(order.shippingUsd)} · Total Paid {formatCurrency(order.totalUsd)}
              </div>
              {isSeller && (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--lime)', marginTop: 3 }}>
                  Seller Payout (90% after 10% commission): {formatCurrency(order.sellerPayoutUsd)} ({order.payoutStatus.toUpperCase()})
                </div>
              )}
            </div>
          </div>

          {/* Tracking Numbers Box */}
          <div className="form-grid-2">
            <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: 11, background: 'var(--surface)' }}>
              <div className="metric-label">Seller → Hub Tracking</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, fontWeight: 700 }}>
                {order.sellerInboundTracking || 'Awaiting seller dispatch'}
              </div>
            </div>
            <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: 11, background: 'var(--surface)' }}>
              <div className="metric-label">Hub → Buyer Tracking ({order.carrier})</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, fontWeight: 700, color: order.buyerOutboundTracking ? 'var(--emerald)' : 'var(--ink-muted)' }}>
                {order.buyerOutboundTracking || 'Generated after Hub inspection'}
              </div>
            </div>
          </div>

          {/* Buyer Delivery Address (visible to Buyer & Hub Admin only — seller ships to Hub) */}
          {(order.buyerId === user.id || user.role === 'admin') && order.shippingAddress && (
            <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: 12, background: 'var(--surface-alt)' }}>
              <div className="metric-label" style={{ marginBottom: 4 }}>BUYER DELIVERY DESTINATION (PRIVATE TO BUYER & HUB)</div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                {order.shippingAddress.fullName}
                {order.shippingAddress.phone ? ` · ${order.shippingAddress.phone}` : ''}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                {[
                  order.shippingAddress.line1,
                  order.shippingAddress.line2,
                  order.shippingAddress.city,
                  order.shippingAddress.state,
                  order.shippingAddress.postalCode,
                  order.shippingAddress.country,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </div>
              {order.shippingAddress.deliveryNotes && (
                <div style={{ fontSize: 11.5, color: 'var(--ink-subtle)', marginTop: 4 }}>
                  Courier note: {order.shippingAddress.deliveryNotes}
                </div>
              )}
            </div>
          )}

          {/* 5-Stage Platform Delivery Stepper */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="metric-label">OCTION HUB DELIVERY PIPELINE</div>
            {STEPS.map((st, idx) => {
              const done = currentIdx >= idx;
              const current = currentIdx === idx;
              return (
                <div
                  key={st.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '10px 12px',
                    border: current ? '2.5px solid var(--lime)' : '2px solid var(--border)',
                    background: done ? 'var(--surface-alt)' : 'var(--surface)',
                    opacity: done ? 1 : 0.55,
                  }}
                >
                  {done ? (
                    <CheckCircle2 size={18} color="var(--lime)" style={{ flexShrink: 0 }} />
                  ) : (
                    <Package size={18} style={{ flexShrink: 0 }} />
                  )}
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 800, fontSize: 13 }}>{st.label}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{st.desc}</div>
                  </div>
                  {current && <span className="status-pill emerald">CURRENT</span>}
                </div>
              );
            })}
          </div>

          {/* Seller Dispatch Action when order is Paid */}
          {isSeller && order.deliveryStage === 'paid' && (
            <form
              onSubmit={handleSellerShip}
              style={{
                border: '2.5px solid var(--yellow)',
                padding: 14,
                background: 'var(--surface-alt)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}>
                <MapPin size={15} color="#ffd600" />
                <span>SELLER ACTION: SHIP TO OCTION HUB</span>
              </div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                Destination: {order.hubAddress}
              </div>
              <div className="chat-form">
                <input
                  type="text"
                  placeholder="Enter courier tracking # (or leave blank to auto-generate)"
                  value={inboundTracking}
                  onChange={(e) => setInboundTracking(e.target.value)}
                />
                <button type="submit" className="btn-primary" disabled={busy}>
                  <Truck size={14} />
                  <span>Mark Shipped to Hub</span>
                </button>
              </div>
            </form>
          )}

          {/* Basic Delivery Issue Messaging */}
          <div style={{ borderTop: '2.5px dashed var(--border)', paddingTop: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 10 }}>
              <MessageSquare size={15} color="var(--lime)" />
              <span className="metric-label" style={{ margin: 0 }}>
                DELIVERY SUPPORT & ORDER MESSAGES ({(order.messages || []).length})
              </span>
            </div>

            <div className="chat-messages" style={{ maxHeight: 190, marginBottom: 10 }}>
              {(order.messages || []).length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', padding: 12, border: '2px dashed var(--border)' }}>
                  Need help with shipping address, inspection, or delivery timing? Send a message here.
                </div>
              ) : (
                (order.messages || []).map((m) => (
                  <div key={m.id} className={`chat-bubble ${m.senderId === user.id ? 'mine' : ''}`}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                      <span style={{ fontSize: 12, fontWeight: 800 }}>
                        {m.senderName}{' '}
                        <span className="ledger-tag" style={{ background: m.senderRole === 'admin' ? 'var(--cobalt)' : 'var(--pink)' }}>
                          {m.senderRole.toUpperCase()}
                        </span>
                      </span>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-subtle)' }}>
                        {formatRelativeTime(m.timestamp, now)}
                      </span>
                    </div>
                    <div style={{ fontSize: 13 }}>{m.text}</div>
                  </div>
                ))
              )}
            </div>

            <form className="chat-form" onSubmit={handleSendMessage}>
              <input
                type="text"
                maxLength={320}
                placeholder="Message Oction Hub / buyer / seller about delivery…"
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
              />
              <button type="submit" className="btn-primary" disabled={busy} style={{ padding: '8px 14px' }}>
                <Send size={14} />
                <span>Send</span>
              </button>
            </form>
          </div>

          {error && <div className="banner-notice live">{error}</div>}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, color: 'var(--ink-muted)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={14} color="var(--lime)" />
              Oction holds buyer payment until verified delivery.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
