import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  DollarSign,
  Gavel,
  Package,
  RefreshCw,
  Shield,
  Star,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import {
  adminAdvanceOrderStage,
  adminDeleteLot,
  adminSettleLot,
  adminUpdateLot,
  fetchAdminOverview,
} from '../api';
import type { AdminOverview, DeliveryStage, OrderRecord } from '../types';
import { formatCurrency } from '../utils/format';

interface AdminPanelProps {
  onOpenOrderTracking: (order: OrderRecord) => void;
  onCatalogueMutated: () => Promise<void>;
}

export function AdminPanel({ onOpenOrderTracking, onCatalogueMutated }: AdminPanelProps) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<'orders' | 'listings' | 'users'>('orders');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetchAdminOverview();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleAdvanceStage(orderId: string, stage: DeliveryStage) {
    setBusyId(orderId);
    try {
      await adminAdvanceOrderStage(orderId, { stage });
      await load();
      await onCatalogueMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stage update failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleFeatured(lotId: string, currentlyFeatured: boolean) {
    setBusyId(lotId);
    try {
      await adminUpdateLot(lotId, { featured: !currentlyFeatured });
      await load();
      await onCatalogueMutated();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSettleLot(lotId: string) {
    setBusyId(lotId);
    try {
      await adminSettleLot(lotId);
      await load();
      await onCatalogueMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to end auction.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteLot(lotId: string) {
    setBusyId(lotId);
    try {
      await adminDeleteLot(lotId);
      await load();
      await onCatalogueMutated();
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="empty-card">
        <h3>LOADING OCTION ADMIN HUB…</h3>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="empty-card">
        <h3>ADMIN ACCESS ERROR</h3>
        <p>{error || 'Unable to load admin data.'}</p>
      </div>
    );
  }

  const { stats } = data;

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 14 }}>
        <div>
          <span className="eyebrow">
            <Shield size={12} />
            <span>OCTION ADMIN PANEL · PLATFORM CONTROL</span>
          </span>
          <h2 className="section-heading" style={{ marginTop: 8 }}>
            Operations, Revenue & Hub Delivery
          </h2>
          <p className="section-sub">
            10% COMMISSION + HANDLING FEE · PLATFORM-CONTROLLED INSPECTION & PAYOUT RELEASE
          </p>
        </div>

        <button type="button" className="btn-secondary" onClick={load}>
          <RefreshCw size={14} />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* KPI Metrics Row */}
      <div className="hero-metrics" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
        <div>
          <div className="metric-label">Platform Revenue (10% + Handling)</div>
          <div className="metric-value" style={{ color: 'var(--lime)' }}>
            {formatCurrency(stats.platformRevenue)}
          </div>
          <div className="metric-sub">From {formatCurrency(stats.totalGmv)} paid GMV</div>
        </div>

        <div>
          <div className="metric-label">Seller Payouts Held</div>
          <div className="metric-value">{formatCurrency(stats.pendingPayouts)}</div>
          <div className="metric-sub">Released on confirmed delivery</div>
        </div>

        <div>
          <div className="metric-label">Seller Payouts Released</div>
          <div className="metric-value">{formatCurrency(stats.releasedPayouts)}</div>
          <div className="metric-sub">90% net after 10% commission</div>
        </div>

        <div>
          <div className="metric-label">Floor Inventory & Users</div>
          <div className="metric-value">
            {stats.activeLots} Live / {stats.soldLots} Sold
          </div>
          <div className="metric-sub">{stats.totalUsers} registered accounts</div>
        </div>
      </div>

      <div className="dashboard-tabs">
        <button type="button" className={`chip ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
          <Truck size={13} style={{ display: 'inline', marginRight: 6, verticalAlign: '-2px' }} />
          Orders & Hub Delivery ({data.orders.length})
        </button>
        <button type="button" className={`chip ${tab === 'listings' ? 'active' : ''}`} onClick={() => setTab('listings')}>
          <Package size={13} style={{ display: 'inline', marginRight: 6, verticalAlign: '-2px' }} />
          Manage Listings ({data.lots.length})
        </button>
        <button type="button" className={`chip ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>
          <Users size={13} style={{ display: 'inline', marginRight: 6, verticalAlign: '-2px' }} />
          Users ({data.users.length})
        </button>
      </div>

      {tab === 'orders' && (
        data.orders.length === 0 ? (
          <div className="empty-card">
            <h3>NO ORDERS YET</h3>
            <p>Once an auction ends and the winning buyer pays via Paystack, manage Hub inspection, tracking labels, and 90% seller payouts here.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {data.orders.map((ord) => (
              <div
                key={ord.id}
                style={{
                  background: 'var(--surface)',
                  border: '3px solid var(--border)',
                  boxShadow: '5px 5px 0 #000',
                  padding: 18,
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 16,
                }}
              >
                <div style={{ flex: '1 1 320px' }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                    <span className="lot-number-tag">{ord.lotNumber}</span>
                    <span className={`status-pill ${ord.status === 'paid' ? 'emerald' : 'amber'}`}>
                      {ord.deliveryStage.replace(/_/g, ' ').toUpperCase()}
                    </span>
                    <span className="status-pill neutral">PAYOUT: {ord.payoutStatus.toUpperCase()}</span>
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, textTransform: 'uppercase' }}>
                    {ord.lotTitle}
                  </div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                    Buyer: {ord.buyerName} ({ord.buyerPaddle}) · Seller: {ord.sellerName}
                  </div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, marginTop: 4 }}>
                    Hammer {formatCurrency(ord.subtotalUsd)} · Oction Revenue (10% + Handling):{' '}
                    <strong style={{ color: 'var(--lime)' }}>{formatCurrency(ord.platformRevenueUsd)}</strong> · Seller Net (90%):{' '}
                    <strong>{formatCurrency(ord.sellerPayoutUsd)}</strong>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: 11.5 }}
                    onClick={() => onOpenOrderTracking(ord)}
                  >
                    Tracking & Chat ({(ord.messages || []).length})
                  </button>

                  {ord.status === 'paid' && (ord.deliveryStage === 'paid' || ord.deliveryStage === 'seller_shipped_to_hub') && (
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ fontSize: 11.5 }}
                      disabled={busyId === ord.id}
                      onClick={() => handleAdvanceStage(ord.id, 'hub_inspecting')}
                    >
                      <CheckCircle2 size={14} />
                      <span>Confirm Hub Receipt & Inspect</span>
                    </button>
                  )}

                  {ord.deliveryStage === 'hub_inspecting' && (
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ fontSize: 11.5 }}
                      disabled={busyId === ord.id}
                      onClick={() => handleAdvanceStage(ord.id, 'shipped_to_buyer')}
                    >
                      <Truck size={14} />
                      <span>Generate Label & Ship to Buyer</span>
                    </button>
                  )}

                  {ord.deliveryStage === 'shipped_to_buyer' && (
                    <button
                      type="button"
                      className="btn-bronze"
                      style={{ fontSize: 11.5 }}
                      disabled={busyId === ord.id}
                      onClick={() => handleAdvanceStage(ord.id, 'delivered')}
                    >
                      <DollarSign size={14} />
                      <span>Mark Delivered & Release 90% Payout</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'listings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {data.lots.map((lot) => (
            <div
              key={lot.id}
              style={{
                background: 'var(--surface)',
                border: '2.5px solid var(--border)',
                padding: '12px 16px',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <img
                  src={lot.imageUrl}
                  alt={lot.title}
                  style={{ width: 46, height: 60, objectFit: 'cover', border: '2px solid var(--border)' }}
                />
                <div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--lime)' }}>
                    {lot.lotNumber} · {lot.status.toUpperCase()} · {lot.bidCount} bids
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{lot.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {lot.creator} · Current {formatCurrency(lot.currentBid)}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {lot.status === 'live' && (
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ fontSize: 11.5 }}
                    disabled={busyId === lot.id}
                    onClick={() => handleSettleLot(lot.id)}
                  >
                    <Gavel size={13} />
                    <span>End Now & Hammer</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: 11.5 }}
                  disabled={busyId === lot.id}
                  onClick={() => handleToggleFeatured(lot.id, lot.featured)}
                >
                  <Star size={13} fill={lot.featured ? 'currentColor' : 'none'} />
                  <span>{lot.featured ? 'Headliner' : 'Make Headliner'}</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: 11.5, color: 'var(--red)' }}
                  disabled={busyId === lot.id}
                  onClick={() => handleDeleteLot(lot.id)}
                >
                  <Trash2 size={13} />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 14 }}>
          {data.users.map((u) => (
            <div
              key={u.id}
              style={{
                background: 'var(--surface)',
                border: '2.5px solid var(--border)',
                boxShadow: '4px 4px 0 #000',
                padding: 16,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span className="ledger-paddle">{u.paddle}</span>
                <span className={`status-pill ${u.role === 'admin' ? 'live' : 'emerald'}`}>
                  {u.role.toUpperCase()}
                </span>
              </div>
              <div style={{ fontWeight: 800, fontSize: 16 }}>{u.name}</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)' }}>{u.email}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-subtle)', marginTop: 4 }}>{u.city}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
