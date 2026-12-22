import { ArrowRight, Clock, Flame, ShieldCheck, Zap } from 'lucide-react';
import type { Lot } from '../types';
import { formatCountdown, formatCurrency } from '../utils/format';

interface HeroSpotlightProps {
  lot: Lot;
  now: number;
  collectorId: string;
  onOpenRoom: (lot: Lot) => void;
  onQuickBid: (lot: Lot) => void;
}

export function HeroSpotlight({
  lot,
  now,
  collectorId,
  onOpenRoom,
  onQuickBid,
}: HeroSpotlightProps) {
  const countdown = formatCountdown(lot.endTime, now);
  const isLeading = lot.leadingBidderId === collectorId;

  return (
    <section className="hero-card" aria-label="Headliner Drop">
      <div className="hero-media" onClick={() => onOpenRoom(lot)} style={{ cursor: 'pointer' }}>
        <img src={lot.imageUrl} alt={lot.title} />
        <div className="hero-overlay-badges">
          <span className="edition-pill">
            <Flame size={13} />
            {lot.lotNumber} · 1 OF 1
          </span>
          <span className="edition-pill dark">
            <ShieldCheck size={13} />
            {lot.certificateId}
          </span>
        </div>
      </div>

      <div className="hero-body">
        <div>
          <span className="eyebrow">
            <span>HEADLINER DROP</span>
            <span>//</span>
            <span>{lot.category}</span>
          </span>
          <h1 className="hero-title">{lot.title}</h1>
          <p className="hero-creator">
            BY {lot.creator.toUpperCase()} · {lot.origin.toUpperCase()} ({lot.year})
          </p>
          <p className="hero-desc">{lot.description}</p>
        </div>

        <div className="hero-metrics">
          <div>
            <div className="metric-label">
              {lot.bidCount > 0 ? 'Highest Bid' : 'Opens At'}
            </div>
            <div className="metric-value">{formatCurrency(lot.currentBid)}</div>
            <div className="metric-sub">
              {lot.bidCount} {lot.bidCount === 1 ? 'bid' : 'bids'} ·{' '}
              <span
                style={{
                  background: lot.reserveMet ? 'var(--lime)' : 'var(--yellow)',
                  border: '1.5px solid var(--ink)',
                  padding: '0px 5px',
                  fontSize: 10.5,
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {lot.reserveMet ? 'RESERVE MET' : 'RESERVE LOCKED'}
              </span>
            </div>
          </div>

          <div>
            <div className="metric-label">Clock Left</div>
            <div className={`metric-value ${countdown.urgent ? 'urgent' : ''}`}>
              {lot.status === 'live' ? countdown.text : lot.status.toUpperCase()}
            </div>
            <div className="metric-sub">
              <Clock size={11} style={{ display: 'inline', verticalAlign: '-1px' }} /> 2m snipe-shield on
            </div>
          </div>

          <div>
            <div className="metric-label">Next Min Bid</div>
            <div className="metric-value">{formatCurrency(lot.nextMinimumBid)}</div>
            <div className="metric-sub">
              {isLeading ? (
                <span style={{ color: 'var(--emerald)', fontWeight: 800 }}>YOU HOLD THE LEAD</span>
              ) : (
                <>LEAD: TAG {lot.leadingPaddle || 'OPEN'}</>
              )}
            </div>
          </div>
        </div>

        <div className="hero-actions">
          <button type="button" className="btn-primary" onClick={() => onOpenRoom(lot)}>
            <span>Step Into Floor</span>
            <ArrowRight size={15} />
          </button>

          {lot.status === 'live' && !isLeading && (
            <button type="button" className="btn-bronze" onClick={() => onQuickBid(lot)}>
              <Zap size={15} />
              <span>Quick Bid {formatCurrency(lot.nextMinimumBid)}</span>
            </button>
          )}

          {lot.status === 'live' && lot.buyNowPrice && lot.currentBid < lot.buyNowPrice && (
            <button type="button" className="btn-secondary" onClick={() => onOpenRoom(lot)}>
              <span>Insta-Cop · {formatCurrency(lot.buyNowPrice)}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
