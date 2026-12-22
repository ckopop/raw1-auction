import { useState } from 'react';
import { Award, CheckCircle2, CreditCard, Flame, Gavel, Heart, LogIn, Plus } from 'lucide-react';
import type { Lot, OrderRecord, UserAccount } from '../types';
import { formatCurrency } from '../utils/format';
import { LotCard } from './LotCard';

interface CollectorDashboardProps {
  mode: 'collection' | 'watchlist';
  lots: Lot[];
  orders: OrderRecord[];
  now: number;
  user: UserAccount | null;
  onOpenLot: (lot: Lot) => void;
  onToggleWatch: (lotId: string) => void;
  onOpenConsign: () => void;
  onOpenCheckout: (lot: Lot) => void;
  onOpenCertificate: (lot: Lot) => void;
  onOpenAuth: (tab?: 'login' | 'register', reason?: string) => void;
  onBrowseCatalogue: () => void;
}

export function CollectorDashboard({
  mode,
  lots,
  orders,
  now,
  user,
  onOpenLot,
  onToggleWatch,
  onOpenConsign,
  onOpenCheckout,
  onOpenCertificate,
  onOpenAuth,
  onBrowseCatalogue,
}: CollectorDashboardProps) {
  const [subTab, setSubTab] = useState<'bidding' | 'won' | 'consigned'>('bidding');

  if (!user) {
    return (
      <section className="empty-card">
        <LogIn size={36} color="var(--lime)" style={{ margin: '0 auto 14px' }} />
        <h3>SIGN IN TO ACCESS {mode === 'watchlist' ? 'SAVED HEAT' : 'MY STASH'}</h3>
        <p style={{ maxWidth: 460, margin: '0 auto 22px', fontWeight: 600 }}>
          Create your RAW1 account to claim a unique bidder tag, track bids, pay via Stripe or Paystack, and download verified 1/1 COAs.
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
  const consignedLots = lots.filter((l) => l.consignorId === user.id);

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
          <h2 className="section-heading" style={{ marginTop: 8 }}>
            {user.name}
          </h2>
          <p className="section-sub">
            {activeBidding.length} ACTIVE BIDS // {wonLots.length} COPPED // {consignedLots.length} DROPPED
          </p>
        </div>

        <button type="button" className="btn-bronze" onClick={onOpenConsign}>
          <Plus size={15} />
          <span>Drop Another Piece</span>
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
          Copped & Checkout ({wonLots.length})
        </button>
        <button
          type="button"
          className={`chip ${subTab === 'consigned' ? 'active' : ''}`}
          onClick={() => setSubTab('consigned')}
        >
          <Flame size={13} style={{ display: 'inline', marginRight: 6, verticalAlign: '-2px' }} />
          My Drops ({consignedLots.length})
        </button>
      </div>

      {visibleLots.length === 0 ? (
        <div className="empty-card">
          <h3>
            {subTab === 'bidding'
              ? 'NO ACTIVE BIDS YET'
              : subTab === 'won'
                ? 'NO PIECES COPPED YET'
                : 'NO DROPS LISTED YET'}
          </h3>
          <p style={{ maxWidth: 460, margin: '0 auto 20px', fontWeight: 600 }}>
            {subTab === 'consigned'
              ? 'Made a 1-of-1 jacket, painted a canvas, tufted a rug, or sculpted something wild? Throw it onto the RAW1 floor.'
              : 'Jump into any live drop room to place a bid, activate Auto-Bid proxy defense, or hit Insta-Cop.'}
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={subTab === 'consigned' ? onOpenConsign : onBrowseCatalogue}
          >
            {subTab === 'consigned' ? 'Drop a Piece' : 'Explore Live Floor'}
          </button>
        </div>
      ) : (
        <div className="lot-grid">
          {visibleLots.map((lot) => {
            const matchingOrder = orders.find((o) => o.lotId === lot.id);
            const isPaid = lot.paymentStatus === 'paid' || matchingOrder?.status === 'paid';
            return (
              <div key={lot.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <LotCard
                  lot={lot}
                  now={now}
                  collectorId={user.id}
                  onOpen={onOpenLot}
                  onToggleWatch={onToggleWatch}
                />
                {subTab === 'won' && (
                  <>
                    {!isPaid ? (
                      <button
                        type="button"
                        className="btn-bronze"
                        style={{ width: '100%' }}
                        onClick={() => onOpenCheckout(lot)}
                      >
                        <CreditCard size={15} />
                        <span>Pay Now · Stripe / Paystack</span>
                      </button>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div
                          className="status-pill emerald"
                          style={{ justifyContent: 'center', padding: '6px 10px' }}
                        >
                          <CheckCircle2 size={13} />
                          <span>
                            PAID VIA {(matchingOrder?.provider || lot.paymentProvider || 'STRIPE').toUpperCase()} ·{' '}
                            {formatCurrency(matchingOrder?.totalUsd || lot.currentBid)}
                          </span>
                        </div>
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
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
