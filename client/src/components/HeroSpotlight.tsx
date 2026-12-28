import { ArrowUpRight } from 'lucide-react';
import type { DisplayCurrency, Lot } from '../types';
import { formatCountdown, formatMoney, type CurrencyRates } from '../utils/format';

interface HeroSpotlightProps {
  lot: Lot;
  now: number;
  currency: DisplayCurrency;
  rates: CurrencyRates;
  collectorId: string;
  onOpenRoom: (lot: Lot) => void;
  onQuickBid: (lot: Lot) => void;
}

export function HeroSpotlight({
  lot,
  now,
  currency,
  rates,
  collectorId,
  onOpenRoom,
  onQuickBid,
}: HeroSpotlightProps) {
  const countdown = formatCountdown(lot.endTime, now);
  const isLeading = lot.leadingBidderId === collectorId;
  const isSeller = Boolean(collectorId && lot.consignorId === collectorId);

  return (
    <section className="hero-card" aria-label="Featured Lot">
      <div className="hero-media" onClick={() => onOpenRoom(lot)} style={{ cursor: 'pointer' }}>
        <img src={lot.imageUrl} alt={lot.title} />
        <div className="hero-overlay-badges">
          <span className="edition-pill dark">{lot.lotNumber} · 1/1</span>
        </div>
      </div>

      <div className="hero-body">
        <div className="hero-top">
          <span className="hero-kicker">
            FEATURED LOT · {lot.category}
          </span>
          <h1 className="hero-title">{lot.title}</h1>
          <p className="hero-creator">{lot.creator}</p>
        </div>

        <div className="hero-essential-row">
          <div>
            <div className="metric-label">
              {lot.bidCount > 0 ? 'Current Bid' : 'Starting Bid'}
            </div>
            <div className="hero-price">
              {formatMoney(lot.currentBid, currency, rates)}
            </div>
          </div>

          <div>
            <div className="metric-label">Closes In</div>
            <div className={`hero-clock ${countdown.urgent ? 'urgent' : ''}`}>
              {lot.status === 'live' ? countdown.text : lot.status.toUpperCase()}
            </div>
          </div>
        </div>

        <div className="hero-actions">
          <button type="button" className="btn-primary" onClick={() => onOpenRoom(lot)}>
            <span>Enter Lot</span>
            <ArrowUpRight size={15} />
          </button>

          {lot.status === 'live' && !isLeading && !isSeller && (
            <button type="button" className="btn-secondary" onClick={() => onQuickBid(lot)}>
              <span>Bid {formatMoney(lot.nextMinimumBid, currency, rates)}</span>
            </button>
          )}

          {isLeading && (
            <span className="status-pill emerald" style={{ padding: '7px 12px' }}>
              Leading
            </span>
          )}
          {isSeller && (
            <span className="status-pill neutral" style={{ padding: '7px 12px' }}>
              Your Listing
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
