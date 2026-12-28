import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Gavel,
  Heart,
  LogIn,
  Send,
  Share2,
  ShieldCheck,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import type { DisplayCurrency, Lot, ReactionKey, UserAccount } from '../types';
import {
  formatCountdown,
  formatMoney,
  formatRelativeTime,
  type CurrencyRates,
} from '../utils/format';
import {
  buildDropUrl,
  copyDropLink,
  getWhatsAppShareUrl,
  getXShareUrl,
  triggerNativeOrCopyShare,
} from '../utils/share';
import { Disclosure } from './Disclosure';

interface LotRoomModalProps {
  lot: Lot;
  now: number;
  currency: DisplayCurrency;
  rates: CurrencyRates;
  collector: UserAccount | null;
  onClose: () => void;
  onRequireAuth: (reason: string) => void;
  onSubmitBid: (lotId: string, amountUsd: number, mode: 'manual' | 'proxy') => Promise<void>;
  onToggleWatch: (lotId: string) => void;
  onSimulateRival: (lotId: string) => Promise<void>;
  onSendChat: (lotId: string, text: string) => Promise<void>;
  onSendReaction: (lotId: string, reaction: ReactionKey) => Promise<void>;
  onOpenCheckout: (lot: Lot) => void;
  onOpenCertificate: (lot: Lot) => void;
  onDropShared?: (lot: Lot, url: string) => void;
}

const HYPE_BUTTONS: { key: ReactionKey; emoji: string; label: string }[] = [
  { key: 'fire', emoji: '🔥', label: 'Fire' },
  { key: 'grail', emoji: '💀', label: 'Grail' },
  { key: 'cop', emoji: '⚡', label: 'Cop' },
  { key: 'crown', emoji: '👑', label: 'Crown' },
];

function getCurrencyMultiplier(currency: DisplayCurrency, rates: CurrencyRates): number {
  if (currency === 'NGN') return rates.ngnRate;
  if (currency === 'GBP') return rates.gbpRate;
  if (currency === 'EUR') return rates.eurRate;
  return 1;
}

function getCurrencySymbol(currency: DisplayCurrency): string {
  if (currency === 'NGN') return '₦';
  if (currency === 'GBP') return '£';
  if (currency === 'EUR') return '€';
  return '$';
}

export function LotRoomModal({
  lot,
  now,
  currency,
  rates,
  collector,
  onClose,
  onRequireAuth,
  onSubmitBid,
  onToggleWatch,
  onSendChat,
  onSendReaction,
  onOpenCheckout,
  onOpenCertificate,
  onDropShared,
}: LotRoomModalProps) {
  const mult = getCurrencyMultiplier(currency, rates);
  const symbol = getCurrencySymbol(currency);

  const [mode, setMode] = useState<'manual' | 'proxy'>('manual');
  const [bidInput, setBidInput] = useState<string>(String(Math.round(lot.nextMinimumBid * mult)));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);

  const photos = lot.images && lot.images.length > 0 ? lot.images : [lot.imageUrl];
  const currentPhoto = photos[activePhotoIdx] || lot.imageUrl;
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [floatingPops, setFloatingPops] = useState<{ id: string; emoji: string; left: number }[]>([]);

  const countdown = formatCountdown(lot.endTime, now);
  const isSeller = Boolean(collector && lot.consignorId === collector.id);
  const isLeading = Boolean(collector && lot.leadingBidderId === collector.id);
  const hasBid = Boolean(collector && lot.bids.some((b) => b.bidderId === collector.id));
  const isOutbid = lot.status === 'live' && hasBid && !isLeading;
  const isWinner = lot.status === 'sold' && isLeading;
  const isPaid = lot.paymentStatus === 'paid';

  useEffect(() => {
    setBidInput(String(Math.round(lot.nextMinimumBid * mult)));
  }, [lot.nextMinimumBid, lot.id, currency, mult]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const inc = lot.minIncrement;
  const quickUsdAmounts = [
    lot.nextMinimumBid,
    lot.nextMinimumBid + inc,
    lot.nextMinimumBid + inc * 2,
    lot.nextMinimumBid + inc * 4,
  ];

  async function handlePlaceBid(e: React.FormEvent) {
    e.preventDefault();
    if (!collector) {
      onRequireAuth(`Sign in to place a bid on ${lot.lotNumber}.`);
      return;
    }
    setError(null);
    const entered = Number(bidInput.replace(/,/g, ''));
    if (!Number.isFinite(entered) || entered <= 0) {
      setError('Enter a valid bid amount.');
      return;
    }
    const usdAmount = Math.max(lot.nextMinimumBid, Math.round(entered / mult));
    setSubmitting(true);
    try {
      await onSubmitBid(lot.id, usdAmount, mode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place bid.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleHypeClick(key: ReactionKey, emoji: string, index: number) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const left = index * 25 + 10 + Math.random() * 8;
    setFloatingPops((prev) => [...prev, { id, emoji, left }]);
    setTimeout(() => {
      setFloatingPops((prev) => prev.filter((p) => p.id !== id));
    }, 1150);
    await onSendReaction(lot.id, key).catch(() => {});
  }

  async function handleChatSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!collector) {
      onRequireAuth('Sign in to message in the auction room.');
      return;
    }
    const clean = chatText.trim();
    if (!clean) return;
    setSendingChat(true);
    try {
      await onSendChat(lot.id, clean);
      setChatText('');
    } finally {
      setSendingChat(false);
    }
  }

  async function handleCopyShareLink() {
    try {
      const url = await copyDropLink(lot.id);
      setCopiedLink(true);
      onDropShared?.(lot, url);
      setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      // ignore
    }
  }

  async function handleQuickShare() {
    try {
      const result = await triggerNativeOrCopyShare(lot);
      if (result === 'copied') {
        setCopiedLink(true);
        onDropShared?.(lot, buildDropUrl(lot.id));
        setTimeout(() => setCopiedLink(false), 2400);
      }
    } catch {
      // ignore
    }
  }

  const orderedBids = [...lot.bids].reverse();
  const comments = lot.comments || [];
  const reactions = lot.reactions || { fire: 0, grail: 0, cop: 0, crown: 0 };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="lot-number-tag">{lot.lotNumber}</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
              {lot.category} · 1 OF 1
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleQuickShare}
              style={{ padding: '7px 12px', fontSize: 11.5 }}
            >
              {copiedLink ? <Check size={13} /> : <Share2 size={13} />}
              <span>{copiedLink ? 'Copied' : 'Share'}</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onToggleWatch(lot.id)}
              style={{ padding: '7px 12px', fontSize: 11.5 }}
            >
              <Heart
                size={13}
                color={lot.isWatching ? 'var(--live)' : 'currentColor'}
                fill={lot.isWatching ? 'var(--live)' : 'none'}
              />
              <span>{lot.isWatching ? 'Saved' : 'Save'}</span>
            </button>
            <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="room-layout">
          {/* Left: Artwork + Essential Title + Collapsible Dossiers */}
          <div className="room-left">
            <div
              className={`room-artwork-frame ${zoomed ? 'zoomed' : ''}`}
              onClick={() => setZoomed((z) => !z)}
              title="Click to zoom"
            >
              <img src={currentPhoto} alt={lot.title} />
              <span className="zoom-hint">
                <ZoomIn size={12} />
                <span>{zoomed ? 'Reset' : 'Zoom'}</span>
              </span>
            </div>

            {photos.length > 1 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {photos.map((src, idx) => (
                  <button
                    key={`${src}-${idx}`}
                    type="button"
                    onClick={() => {
                      setActivePhotoIdx(idx);
                      setZoomed(false);
                    }}
                    style={{
                      padding: 0,
                      border: activePhotoIdx === idx ? '1.5px solid var(--ink)' : '1px solid var(--border)',
                      borderRadius: 4,
                      width: 54,
                      height: 68,
                      overflow: 'hidden',
                      background: 'var(--surface-alt)',
                    }}
                  >
                    <img src={src} alt={`Angle ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </button>
                ))}
              </div>
            )}

            <div>
              <h2 className="room-lot-title">{lot.title}</h2>
              <p className="room-lot-creator">
                {lot.creator} · {lot.origin} ({lot.year})
              </p>
            </div>

            {/* Collapsible Secondary Information */}
            <div className="disclosure-stack">
              <Disclosure title="Piece Details & Specifications" meta={lot.condition.split('—')[0].trim()}>
                <p style={{ margin: '0 0 14px', fontSize: 13.5, lineHeight: 1.65, color: 'var(--ink-muted)' }}>
                  {lot.description}
                </p>
                <dl className="spec-grid">
                  <div className="spec-item">
                    <dt>Materials</dt>
                    <dd>{lot.materials}</dd>
                  </div>
                  <div className="spec-item">
                    <dt>Dimensions</dt>
                    <dd>{lot.dimensions}</dd>
                  </div>
                  <div className="spec-item">
                    <dt>Condition</dt>
                    <dd>{lot.condition}</dd>
                  </div>
                  <div className="spec-item">
                    <dt>Certificate</dt>
                    <dd style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                      <ShieldCheck size={12} color="var(--emerald)" style={{ display: 'inline', marginRight: 5, verticalAlign: '-2px' }} />
                      {lot.certificateId}
                    </dd>
                  </div>
                </dl>
              </Disclosure>

              <Disclosure title="Provenance & Hub Delivery" meta="Verified 1/1">
                <ul className="provenance-list" style={{ marginBottom: 14 }}>
                  {lot.provenance.map((step, idx) => (
                    <li key={idx}>
                      <span className="prov-year">{step.year}</span>
                      <span style={{ color: 'var(--ink-muted)' }}>{step.event}</span>
                    </li>
                  ))}
                </ul>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.5, color: 'var(--ink-muted)', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <Truck size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{lot.shippingNote}</span>
                </div>
              </Disclosure>
            </div>
          </div>

          {/* Right: Essential Bidding Console + Collapsible Activity */}
          <div className="room-right">
            <div className="console-box">
              <div className="console-price-row">
                <div>
                  <div className="metric-label">
                    {lot.status === 'sold' ? 'Hammer Price' : lot.bidCount > 0 ? 'Current Bid' : 'Starting Bid'}
                  </div>
                  <div className="console-big-price">{formatMoney(lot.currentBid, currency, rates)}</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-subtle)', marginTop: 4 }}>
                    {lot.bidCount} {lot.bidCount === 1 ? 'bid' : 'bids'} · {lot.reserveMet ? 'Reserve met' : 'Reserve not met'}
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div className="metric-label">{lot.status === 'live' ? 'Closes In' : 'Status'}</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 17, fontWeight: 700, color: countdown.urgent ? 'var(--live)' : 'var(--ink)' }}>
                    {lot.status === 'live' ? countdown.text : lot.status.toUpperCase()}
                  </div>
                </div>
              </div>

              {isLeading && lot.status === 'live' && (
                <div className="banner-notice emerald">
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    You hold the highest bid
                    {lot.myMaxBid ? ` (Auto-max ${formatMoney(lot.myMaxBid, currency, rates)})` : ''}.
                  </div>
                </div>
              )}

              {isOutbid && (
                <div className="banner-notice live">
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>You were outbid. Place a higher bid to reclaim the lead.</div>
                </div>
              )}

              {lot.status === 'live' ? (
                isSeller ? (
                  <div className="banner-notice amber">
                    <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                    <div>
                      <strong>Your listing.</strong> Sellers cannot bid on their own pieces. Share the link below to invite bidders.
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handlePlaceBid} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="mode-switch">
                      <button
                        type="button"
                        className={`mode-btn ${mode === 'manual' ? 'active' : ''}`}
                        onClick={() => setMode('manual')}
                      >
                        Place Bid
                      </button>
                      <button
                        type="button"
                        className={`mode-btn ${mode === 'proxy' ? 'active' : ''}`}
                        onClick={() => setMode('proxy')}
                      >
                        Auto-Bid Max
                      </button>
                    </div>

                    <div className="quick-steps">
                      {quickUsdAmounts.map((usdAmt) => {
                        const displayVal = Math.round(usdAmt * mult);
                        return (
                          <button
                            key={usdAmt}
                            type="button"
                            className={`step-btn ${Number(bidInput) === displayVal ? 'selected' : ''}`}
                            onClick={() => setBidInput(String(displayVal))}
                          >
                            {formatMoney(usdAmt, currency, rates)}
                          </button>
                        );
                      })}
                    </div>

                    <div className="bid-input-row">
                      <div className="currency-input-wrap">
                        <span>{symbol}</span>
                        <input
                          type="number"
                          min={Math.round(lot.nextMinimumBid * mult)}
                          step="1"
                          value={bidInput}
                          onChange={(e) => setBidInput(e.target.value)}
                          aria-label="Bid amount"
                        />
                      </div>
                      <button type="submit" className="btn-primary" disabled={submitting}>
                        {collector ? <Gavel size={14} /> : <LogIn size={14} />}
                        <span>
                          {submitting
                            ? 'Placing…'
                            : !collector
                              ? 'Sign In to Bid'
                              : mode === 'proxy'
                                ? 'Set Max'
                                : 'Bid Now'}
                        </span>
                      </button>
                    </div>

                    {error && <div className="banner-notice live">{error}</div>}
                  </form>
                )
              ) : isWinner ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {!isPaid ? (
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ width: '100%' }}
                      onClick={() => onOpenCheckout(lot)}
                    >
                      <CreditCard size={15} />
                      <span>Proceed to Checkout ({formatMoney(lot.currentBid, currency, rates)})</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ width: '100%' }}
                      onClick={() => onOpenCertificate(lot)}
                    >
                      <Award size={15} />
                      <span>Open Verified 1/1 Certificate</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="banner-notice neutral">
                  <span>
                    {lot.status === 'sold'
                      ? `Sold for ${formatMoney(lot.currentBid, currency, rates)}.`
                      : 'Auction closed without meeting reserve.'}
                  </span>
                </div>
              )}
            </div>

            {/* Collapsible Activity & Share Dropdowns */}
            <div className="disclosure-stack">
              <Disclosure title="Bid History" meta={`${lot.bidCount} bids`}>
                <div className="ledger-list">
                  {orderedBids.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                      No bids yet. Opening bid is {formatMoney(lot.startingPrice, currency, rates)}.
                    </div>
                  ) : (
                    orderedBids.map((b, idx) => (
                      <div key={b.id} className={`ledger-row ${collector && b.bidderId === collector.id ? 'mine' : ''}`}>
                        <div>
                          <span className="ledger-paddle">{b.paddle}</span>
                          <span style={{ fontWeight: idx === 0 ? 700 : 500 }}>{b.bidderName}</span>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                            {formatMoney(b.amount, currency, rates)}
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-subtle)' }}>
                            {formatRelativeTime(b.timestamp, now)}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Disclosure>

              <Disclosure title="Room Chat & Reactions" meta={`${comments.length} msgs`}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="hype-bar">
                    <div className="hype-float-layer">
                      {floatingPops.map((p) => (
                        <span key={p.id} className="hype-pop" style={{ left: `${p.left}%` }}>
                          {p.emoji}
                        </span>
                      ))}
                    </div>
                    {HYPE_BUTTONS.map((btn, idx) => (
                      <button
                        key={btn.key}
                        type="button"
                        className="hype-btn"
                        onClick={() => handleHypeClick(btn.key, btn.emoji, idx)}
                      >
                        <span style={{ fontSize: 15 }}>{btn.emoji}</span>
                        <span>{reactions[btn.key] || 0}</span>
                      </button>
                    ))}
                  </div>

                  <div className="chat-messages">
                    {comments.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>No messages yet.</div>
                    ) : (
                      comments.map((c) => (
                        <div key={c.id} className={`chat-bubble ${collector && c.senderId === collector.id ? 'mine' : ''}`}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                            <span style={{ fontSize: 11.5, fontWeight: 700 }}>{c.senderName}</span>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-subtle)' }}>
                              {formatRelativeTime(c.timestamp, now)}
                            </span>
                          </div>
                          <div style={{ fontSize: 13 }}>{c.text}</div>
                        </div>
                      ))
                    )}
                  </div>

                  <form className="chat-form" onSubmit={handleChatSubmit}>
                    <input
                      type="text"
                      maxLength={220}
                      placeholder={collector ? 'Write a note…' : 'Sign in to chat'}
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                    />
                    <button type="submit" className="btn-secondary" disabled={sendingChat} style={{ padding: '8px 12px' }}>
                      <Send size={13} />
                    </button>
                  </form>
                </div>
              </Disclosure>

              <Disclosure title="Share This Lot" meta="WhatsApp · X · Link">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" className="btn-secondary" style={{ fontSize: 11.5 }} onClick={handleCopyShareLink}>
                    {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedLink ? 'Link Copied' : 'Copy Direct Link'}</span>
                  </button>
                  <a
                    href={getWhatsAppShareUrl(lot)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary"
                    style={{ fontSize: 11.5 }}
                  >
                    WhatsApp
                  </a>
                  <a
                    href={getXShareUrl(lot)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary"
                    style={{ fontSize: 11.5 }}
                  >
                    Post on X
                  </a>
                </div>
              </Disclosure>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
