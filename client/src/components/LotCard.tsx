import { Heart } from 'lucide-react';
import type { DisplayCurrency, Lot } from '../types';
import { formatCountdown, formatMoney, type CurrencyRates } from '../utils/format';

interface LotCardProps {
  lot: Lot;
  now: number;
  currency: DisplayCurrency;
  rates: CurrencyRates;
  collectorId: string;
  onOpen: (lot: Lot) => void;
  onToggleWatch: (lotId: string) => void;
}

export function LotCard({
  lot,
  now,
  currency,
  rates,
  collectorId,
  onOpen,
  onToggleWatch,
}: LotCardProps) {
  const countdown = formatCountdown(lot.endTime, now);
  const myBidExists = lot.bids.some((b) => b.bidderId === collectorId);
  const isLeading = lot.leadingBidderId === collectorId;
  const isOutbid = lot.status === 'live' && myBidExists && !isLeading;

  return (
    <article
      className={`lot-card ${isLeading ? 'leading' : ''} ${isOutbid ? 'outbid' : ''}`}
      onClick={() => onOpen(lot)}
    >
      <div className="lot-media">
        <img src={lot.imageUrl} alt={lot.title} loading="lazy" />

        <button
          type="button"
          className={`watch-icon-btn floating ${lot.isWatching ? 'watching' : ''}`}
          aria-label={lot.isWatching ? 'Remove from saved' : 'Save piece'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleWatch(lot.id);
          }}
        >
          <Heart size={15} fill={lot.isWatching ? 'currentColor' : 'none'} />
        </button>

        <div className="lot-bottom-bar">
          <span
            className={`countdown-pill ${
              lot.status === 'live' ? (countdown.urgent ? 'urgent' : '') : lot.status === 'sold' ? 'sold' : ''
            }`}
          >
            {lot.status === 'live' ? countdown.text : lot.status === 'sold' ? 'SOLD' : 'CLOSED'}
          </span>

          {isLeading && <span className="status-pill emerald">{lot.status === 'sold' ? 'WON' : 'LEADING'}</span>}
          {isOutbid && <span className="status-pill live">OUTBID</span>}
        </div>
      </div>

      <div className="lot-body">
        <h3 className="lot-title">{lot.title}</h3>
        <p className="lot-creator">{lot.creator}</p>

        <div className="lot-footer">
          <div className="bid-amount">{formatMoney(lot.currentBid, currency, rates)}</div>
          <div className="bid-meta">
            {lot.bidCount} {lot.bidCount === 1 ? 'bid' : 'bids'}
          </div>
        </div>
      </div>
    </article>
  );
}
