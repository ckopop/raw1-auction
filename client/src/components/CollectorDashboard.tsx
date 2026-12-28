import { useState } from 'react';
import {
  Award,
  BadgeCheck,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  Flame,
  Gavel,
  Heart,
  LogIn,
  Plus,
  Share2,
  Truck,
} from 'lucide-react';
import type { DisplayCurrency, Lot, OrderRecord, UserAccount } from '../types';
import { formatCountdown, formatMoney, type CurrencyRates } from '../utils/format';
import { buildDropUrl, copyDropLink, getWhatsAppShareUrl } from '../utils/share';
import { Disclosure } from './Disclosure';
import { LotCard } from './LotCard';

interface CollectorDashboardProps {
  mode: 'collection' | 'watchlist';
  lots: Lot[];
  orders: OrderRecord[];
  now: number;
  currency: DisplayCurrency;
  rates: CurrencyRates;
  user: UserAccount | null;
  onOpenLot: (lot: Lot) => void;
  onToggleWatch: (lotId: string) => void;
  onOpenConsign: () => void;
  onOpenCheckout: (lot: Lot) => void;
  onOpenOrderTracking: (order: OrderRecord) => void;
  onOpenCertificate: (lot: Lot) => void;
  onOpenAuth: (tab?: 'login' | 'register', reason?: string) => void;
  onOpenProfile?: () => void;
  onBrowseCatalogue: () => void;
  onDropShared?: (lot: Lot, url: string) => void;
}

export function CollectorDashboard({
  mode,
  lots,
  orders,
  now,
  currency,
  rates,
  user,
  onOpenLot,
  onToggleWatch,
  onOpenConsign,
  onOpenCheckout,
  onOpenOrderTracking,
  onOpenCertificate,
  onOpenAuth,
  onOpenProfile,
  onBrowseCatalogue,
  onDropShared,
}: CollectorDashboardProps) {
  const [subTab, setSubTab] = useState<'bidding' | 'won' | 'consigned'>('bidding');
  const [sellerStatusFilter, setSellerStatusFilter] = useState<'all' | 'live' | 'sold' | 'unsold'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!user) {
    return (
      <section className="empty-card">
        <LogIn size={36} color="var(--lime)" style={{ margin: '0 auto 14px' }} />
        <h3>SIGN IN TO ACCESS {mode === 'watchlist' ? 'SAVED HEAT' : 'MY STASH'}</h3>
        <p style={{ maxWidth: 460, margin: '0 auto 22px', fontWeight: 600 }}>
          Create your Oction account to claim a unique bidder tag, track bids & Hub deliveries, pay via Paystack, and see seller earnings after 10% commission.
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn-primary" onClick={() => onOpenAuth('login')}>
            Sign In
          </button>
          <button type="button" className="btn-bronze" onClick={() => onOpenAuth('register')}>
            Create Free Account
          </button>
        </div>
      </section>
    );
  }

  if (mode === 'watchlist') {
    const watched = lots.filter((l) => l.isWatching);
    return (
      <section>
        <div style={{ marginBottom: 24 }}>
          <h2 className="section-heading">SAVED HEAT</h2>
          <p className="section-sub">
            PIECES ON YOUR RADAR // LIVE CLOCK & RESERVE TRACKING
          </p>
        </div>

        {watched.length === 0 ? (
          <div className="empty-card">
            <Heart size={34} color="#ff3b1f" style={{ margin: '0 auto 12px' }} />
            <h3>NOTHING SAVED YET</h3>
            <p style={{ maxWidth: 440, margin: '0 auto 20px', fontWeight: 600 }}>
              Tap the heart on any 1-of-1 garm, canvas, rug, or skate deck to track bids live.
            </p>
            <button type="button" className="btn-primary" onClick={onBrowseCatalogue}>
              Back To The Floor
            </button>
          </div>
        ) : (
          <div className="lot-grid">
            {watched.map((lot) => (
              <LotCard
                key={lot.id}
                lot={lot}
                now={now}
                currency={currency}
                rates={rates}
                collectorId={user.id}
                onOpen={onOpenLot}
                onToggleWatch={onToggleWatch}
              />
            ))}
          </div>
        )}
      </section>
    );
  }

  const activeBidding = lots.filter(
    (l) => l.status === 'live' && l.bids.some((b) => b.bidderId === user.id)
  );
  const wonLots = lots.filter(
    (l) => l.status === 'sold' && l.leadingBidderId === user.id
  );
  const allConsignedLots = lots.filter((l) => l.consignorId === user.id);
  const consignedLots =
    sellerStatusFilter === 'all'
      ? allConsignedLots
      : allConsignedLots.filter((l) => l.status === sellerStatusFilter);

  // Seller earnings calculation (after 10% Oction commission)
  const sellerOrders = orders.filter((o) => o.sellerId === user.id && o.status === 'paid');
  const sellerReleasedNet = sellerOrders
    .filter((o) => o.payoutStatus === 'released')
    .reduce((sum, o) => sum + o.sellerPayoutUsd, 0);
  const sellerHeldNet = sellerOrders
    .filter((o) => o.payoutStatus !== 'released')
    .reduce((sum, o) => sum + o.sellerPayoutUsd, 0);
  const sellerPotentialNet = allConsignedLots
    .filter((l) => l.status === 'live')
    .reduce((sum, l) => sum + Math.round(l.currentBid * 0.9), 0);

  const visibleLots =
    subTab === 'bidding' ? activeBidding : subTab === 'won' ? wonLots : consignedLots;

  return (
    <section>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          gap: 16,
          marginBottom: 20,
        }}
      >
        <div>
          <span className="eyebrow">
            TAG {user.paddle} // {user.city} // {user.email}
          </span>
          <h2 className="section-heading" style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span>{user.name}</span>
            {user.verifiedCreator && (
              <span className="status-pill emerald" style={{ fontSize: 11 }}>
                <BadgeCheck size={13} />
                <span>Verified Creator</span>
              </span>
            )}
          </h2>
          <p className="section-sub">
            {activeBidding.length} ACTIVE BIDS // {wonLots.length} COPPED // {allConsignedLots.length} SELLER LISTINGS
          </p>
        </div>

        <button type="button" className="btn-bronze" onClick={onOpenConsign}>
          <Plus size={15} />
          <span>Sell Unique Piece</span>
        </button>
      </div>

      <div className="dashboard-tabs">
        <button
          type="button"
          className={`chip ${subTab === 'bidding' ? 'active' : ''}`}
          onClick={() => setSubTab('bidding')}
        >
          <Gavel size={13} style={{ display: 'inline', marginRight: 6, verticalAlign: '-2px' }} />
          Active Bids ({activeBidding.length})
        </button>
        <button
          type="button"
          className={`chip ${subTab === 'won' ? 'active' : ''}`}
          onClick={() => setSubTab('won')}
        >
          <Award size={13} style={{ display: 'inline', marginRight: 6, verticalAlign: '-2px' }} />
          Copped & Order Tracking ({wonLots.length})
        </button>
        <button
          type="button"
          className={`chip ${subTab === 'consigned' ? 'active' : ''}`}
          onClick={() => setSubTab('consigned')}
        >
          <Flame size={13} style={{ display: 'inline', marginRight: 6, verticalAlign: '-2px' }} />
          Seller Listings & Earnings ({allConsignedLots.length})
        </button>
      </div>

      {/* Collapsible Seller Earnings & Payout Bank */}
      {subTab === 'consigned' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 22 }}>
          <Disclosure
            title="Seller Earnings & Payout Bank"
            meta={`Released ${formatMoney(sellerReleasedNet, currency, rates)} · Held ${formatMoney(sellerHeldNet, currency, rates)}`}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="hero-metrics">
                <div>
                  <div className="metric-label">Released (90% Net)</div>
                  <div className="metric-value">{formatMoney(sellerReleasedNet, currency, rates)}</div>
                </div>
                <div>
                  <div className="metric-label">Held in Escrow</div>
                  <div className="metric-value">{formatMoney(sellerHeldNet, currency, rates)}</div>
                </div>
                <div>
                  <div className="metric-label">Est. Live Net</div>
                  <div className="metric-value">{formatMoney(sellerPotentialNet, currency, rates)}</div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <Building2 size={15} color="var(--ink-muted)" />
                  {user.payoutDetails?.accountNumber ? (
                    <span>
                      <strong>{user.payoutDetails.bankName}</strong> · ••••
                      {user.payoutDetails.accountNumber.slice(-4)} ({user.payoutDetails.currency})
                    </span>
                  ) : (
                    <span style={{ color: 'var(--ink-muted)' }}>No payout bank saved yet.</span>
                  )}
                </div>
                {onOpenProfile && (
                  <button type="button" className="btn-secondary" style={{ padding: '6px 12px', fontSize: 11.5 }} onClick={onOpenProfile}>
                    {user.payoutDetails?.accountNumber ? 'Edit Payout Bank' : 'Add Payout Details'}
                  </button>
                )}
              </div>
            </div>
          </Disclosure>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(['all', 'live', 'sold', 'unsold'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`chip ${sellerStatusFilter === st ? 'active' : ''}`}
                onClick={() => setSellerStatusFilter(st)}
              >
                {st === 'all' ? 'All Listings' : st === 'live' ? 'Active' : st === 'sold' ? 'Sold' : 'Unsold'}
              </button>
            ))}
          </div>
        </div>
      )}

      {visibleLots.length === 0 ? (
        <div className="empty-card">
          <h3>
            {subTab === 'bidding'
              ? 'NO ACTIVE BIDS YET'
              : subTab === 'won'
                ? 'NO PIECES COPPED YET'
                : 'NO MATCHING SELLER LISTINGS'}
          </h3>
          <p style={{ maxWidth: 460, margin: '0 auto 20px', fontWeight: 600 }}>
            {subTab === 'consigned'
              ? 'List any 1-of-1 garment, artwork, or rare object on Oction. Keep 90% of the hammer price while Oction handles inspection & buyer delivery.'
              : 'Jump into any live drop room to place your bid and win when the timer hits zero.'}
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={subTab === 'consigned' ? onOpenConsign : onBrowseCatalogue}
          >
            {subTab === 'consigned' ? 'Sell Unique Piece' : 'Explore Live Floor'}
          </button>
        </div>
      ) : (
        <div className="lot-grid">
          {visibleLots.map((lot) => {
            const matchingOrder = orders.find((o) => o.lotId === lot.id);
            const isPaid = lot.paymentStatus === 'paid' || matchingOrder?.status === 'paid';
            const netSellerEst = Math.round(lot.currentBid * 0.9);
            const commEst = lot.currentBid - netSellerEst;

            return (
              <div key={lot.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <LotCard
                  lot={lot}
                  now={now}
                  currency={currency}
                  rates={rates}
                  collectorId={user.id}
                  onOpen={onOpenLot}
                  onToggleWatch={onToggleWatch}
                />

                {subTab === 'won' && (
                  <>
                    {!isPaid ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {matchingOrder && (
                          <div
                            className={`status-pill ${
                              (matchingOrder.paymentDeadlineAt || matchingOrder.createdAt + 86400000) - now <= 0
                                ? 'live'
                                : 'amber'
                            }`}
                            style={{ justifyContent: 'center', padding: '5px 10px' }}
                          >
                            <Clock size={12} />
                            <span>
                              {(matchingOrder.paymentDeadlineAt || matchingOrder.createdAt + 86400000) - now <= 0
                                ? 'PAYMENT WINDOW OVERDUE — PAY IMMEDIATELY'
                                : `PAY WITHIN ${formatCountdown(matchingOrder.paymentDeadlineAt || matchingOrder.createdAt + 86400000, now).text}`}
                            </span>
                          </div>
                        )}
                        <button
                          type="button"
                          className="btn-bronze"
                          style={{ width: '100%' }}
                          onClick={() => onOpenCheckout(lot)}
                        >
                          <CreditCard size={15} />
                          <span>Pay Now · Paystack</span>
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div
                          className="status-pill emerald"
                          style={{ justifyContent: 'center', padding: '6px 10px' }}
                        >
                          <CheckCircle2 size={13} />
                          <span>
                            {(matchingOrder?.deliveryStage || 'paid').replace(/_/g, ' ').toUpperCase()} ·{' '}
                            {formatMoney(matchingOrder?.totalUsd || lot.currentBid, currency, rates)}
                          </span>
                        </div>
                        {matchingOrder && (
                          <button
                            type="button"
                            className="btn-primary"
                            style={{ width: '100%' }}
                            onClick={() => onOpenOrderTracking(matchingOrder)}
                          >
                            <Truck size={15} />
                            <span>Track Delivery & Support Chat</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ width: '100%' }}
                          onClick={() => onOpenCertificate(lot)}
                        >
                          <Award size={15} />
                          <span>Open Verified 1/1 COA</span>
                        </button>
                      </div>
                    )}
                  </>
                )}

                {subTab === 'consigned' && (
                  <div
                    style={{
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-sm)',
                      padding: '10px 12px',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11.5,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--ink-muted)' }}>
                        <DollarSign size={12} />
                        Net (90%):
                      </span>
                      <strong style={{ color: 'var(--emerald)' }}>{formatMoney(netSellerEst, currency, rates)}</strong>
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--ink-subtle)' }}>
                      Fee (10%): {formatMoney(commEst, currency, rates)}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ flex: 1, padding: '6px 8px', fontSize: 11 }}
                        onClick={async () => {
                          try {
                            const url = await copyDropLink(lot.id);
                            setCopiedId(lot.id);
                            onDropShared?.(lot, url);
                            setTimeout(() => setCopiedId((prev) => (prev === lot.id ? null : prev)), 2400);
                          } catch {
                            // ignore
                          }
                        }}
                      >
                        {copiedId === lot.id ? <Check size={12} /> : <Share2 size={12} />}
                        <span>{copiedId === lot.id ? 'Copied!' : 'Copy Drop Link'}</span>
                      </button>
                      <a
                        href={getWhatsAppShareUrl(lot)}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-secondary"
                        style={{ padding: '6px 10px', fontSize: 11, textDecoration: 'none' }}
                        title={buildDropUrl(lot.id)}
                      >
                        WhatsApp
                      </a>
                    </div>
                    {matchingOrder && matchingOrder.status === 'paid' && (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ width: '100%', padding: '7px 10px', fontSize: 11.5 }}
                        onClick={() => onOpenOrderTracking(matchingOrder)}
                      >
                        <Truck size={14} />
                        <span>
                          {matchingOrder.deliveryStage === 'paid'
                            ? 'Ship to Oction Hub Now'
                            : `Delivery: ${matchingOrder.deliveryStage.replace(/_/g, ' ')}`}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
