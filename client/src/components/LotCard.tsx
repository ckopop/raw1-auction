import { Clock, Heart, ShieldCheck, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { Lot } from '../types';
import { formatCountdown, formatCurrency } from '../utils/format';

interface LotCardProps {
  lot: Lot;
  now: number;
  collectorId: string;
  onOpen: (lot: Lot) => void;
  onToggleWatch: (lotId: string) => void;
}

export function LotCard({ lot, now, collectorId, onOpen, onToggleWatch }: LotCardProps) {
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

        <div className="lot-top-bar">
          <span className="lot-number-tag">{lot.lotNumber} · 1/1</span>
          <button
            type="button"
            className={`watch-icon-btn ${lot.isWatching ? 'watching' : ''}`}
            aria-label={lot.isWatching ? 'Remove from watchlist' : 'Save to watchlist'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleWatch(lot.id);
            }}
          >
            <Heart size={16} fill={lot.isWatching ? 'currentColor' : 'none'} />
          </button>
        </div>

        <div className="lot-bottom-bar">
          {lot.status === 'live' ? (
            <span className={`countdown-pill ${countdown.urgent ? 'urgent' : ''}`}>
              <Clock size={12} />
              <span>{countdown.text}</span>
            </span>
          ) : (
            <span className={`countdown-pill ${lot.status === 'sold' ? 'sold' : ''}`}>
              {lot.status === 'sold' ? 'COPPED · SOLD' : 'CLOSED'}
            </span>
          )}

          {isLeading && (
            <span className="status-pill emerald">
              <CheckCircle2 size={12} />
              {lot.status === 'sold' ? 'COPPED' : 'LEADING'}
            </span>
          )}
          {isOutbid && (
            <span className="status-pill live">
              <AlertTriangle size={12} />
              OUTBID!
            </span>
          )}
        </div>
      </div>

      <div className="lot-body">
        <div className="lot-cat-row">
          <span>{lot.category}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--ink-subtle)', fontWeight: 500 }}>
            <ShieldCheck size={12} />
            COA
          </span>
        </div>

        <h3 className="lot-title">{lot.title}</h3>
        <p className="lot-creator">
          {lot.creator} · {lot.year}
        </p>

        <div className="lot-footer">
          <div>
            <div className="bid-label">
              {lot.status === 'sold'
                ? 'Hammer Price'
                : lot.bidCount > 0
                  ? 'Current Bid'
                  : 'Starting Bid'}
            </div>
            <div className="bid-amount">{formatCurrency(lot.currentBid)}</div>
          </div>

          <div className="bid-meta">
            <div>
              {lot.bidCount} {lot.bidCount === 1 ? 'bid' : 'bids'}
            </div>
            <div style={{ marginTop: 3 }}>
              {lot.status === 'live' ? (
                lot.reserveMet ? (
                  <span className="status-pill emerald">RESERVE MET</span>
                ) : (
                  <span className="status-pill amber">RESERVE LOCKED</span>
                )
              ) : (
                <span className="status-pill neutral">
                  {lot.status === 'sold' ? `TAG ${lot.leadingPaddle}` : 'UNSOLD'}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
