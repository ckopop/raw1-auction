import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Gavel,
  Heart,
  LogIn,
  MessageSquare,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import type { Lot, ReactionKey, UserAccount } from '../types';
import {
  formatCountdown,
  formatCurrency,
  formatRelativeTime,
} from '../utils/format';
import {
  buildDropUrl,
  copyDropLink,
  getWhatsAppShareUrl,
  getXShareUrl,
  triggerNativeOrCopyShare,
} from '../utils/share';

interface LotRoomModalProps {
  lot: Lot;
  now: number;
  collector: UserAccount | null;
  onClose: () => void;
  onRequireAuth: (reason: string) => void;
  onSubmitBid: (lotId: string, amount: number, mode: 'manual' | 'proxy') => Promise<void>;
  onToggleWatch: (lotId: string) => void;
  onSimulateRival: (lotId: string) => Promise<void>;
  onSendChat: (lotId: string, text: string) => Promise<void>;
  onSendReaction: (lotId: string, reaction: ReactionKey) => Promise<void>;
  onOpenCheckout: (lot: Lot) => void;
  onOpenCertificate: (lot: Lot) => void;
  onDropShared?: (lot: Lot, url: string) => void;
}

const HYPE_BUTTONS: { key: ReactionKey; emoji: string; label: string }[] = [
  { key: 'fire', emoji: '🔥', label: 'FIRE' },
  { key: 'grail', emoji: '💀', label: 'GRAIL' },
  { key: 'cop', emoji: '⚡', label: 'COP' },
  { key: 'crown', emoji: '👑', label: 'KING' },
];

export function LotRoomModal({
  lot,
  now,
  collector,
  onClose,
  onRequireAuth,
  onSubmitBid,
  onToggleWatch,
  onSimulateRival,
  onSendChat,
  onSendReaction,
  onOpenCheckout,
  onOpenCertificate,
  onDropShared,
}: LotRoomModalProps) {
  const [mode, setMode] = useState<'manual' | 'proxy'>('manual');
  const [bidAmount, setBidAmount] = useState<string>(String(lot.nextMinimumBid));
  const [submitting, setSubmitting] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [feedTab, setFeedTab] = useState<'bids' | 'chat'>('bids');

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
    const parsed = Number(bidAmount);
    if (!Number.isFinite(parsed) || parsed < lot.nextMinimumBid) {
      setBidAmount(String(lot.nextMinimumBid));
    }
  }, [lot.nextMinimumBid, lot.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const inc = lot.minIncrement;
  const quickAmounts = [
    lot.nextMinimumBid,
    lot.nextMinimumBid + inc,
    lot.nextMinimumBid + inc * 2,
    lot.nextMinimumBid + inc * 4,
  ];

  async function handlePlaceBid(e: React.FormEvent) {
    e.preventDefault();
    if (!collector) {
      onRequireAuth(`Sign in or create a RAW1 account to drop a bid on ${lot.lotNumber}.`);
      return;
    }
    setError(null);
    const num = Math.round(Number(bidAmount));
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid bid number.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmitBid(lot.id, num, mode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place bid.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSimulateClick() {
    setError(null);
    setSimulating(true);
    try {
      await onSimulateRival(lot.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not simulate rival bid.');
    } finally {
      setSimulating(false);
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
      onRequireAuth('Sign in to drop a message in the live floor chat.');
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
      // ignore clipboard errors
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className="lot-number-tag" style={{ background: '#0d0d0d', color: '#c8ff2e' }}>
              {lot.lotNumber}
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
              {lot.category} // {lot.edition}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleQuickShare}
              style={{ padding: '7px 13px' }}
              title="Share direct link to this drop"
            >
              {copiedLink ? <Check size={14} /> : <Share2 size={14} />}
              <span>{copiedLink ? 'Link Copied!' : 'Share Drop'}</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onToggleWatch(lot.id)}
              style={{ padding: '7px 13px' }}
            >
              <Heart
                size={14}
                color={lot.isWatching ? 'var(--red)' : 'currentColor'}
                fill={lot.isWatching ? 'var(--red)' : 'none'}
              />
              <span>{lot.isWatching ? 'Saved' : 'Save'} ({lot.watcherCount})</span>
            </button>
            <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close room">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="room-layout">
          {/* Left column: Artwork & Piece Breakdown */}
          <div className="room-left">
            <div
              className={`room-artwork-frame ${zoomed ? 'zoomed' : ''}`}
              onClick={() => setZoomed((z) => !z)}
              title="Click to zoom in"
            >
              <img src={currentPhoto} alt={lot.title} />
              <div
                style={{
                  position: 'absolute',
                  bottom: 12,
                  right: 12,
                  background: '#0d0d0d',
                  color: '#c8ff2e',
                  border: '2px solid #c8ff2e',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '5px 10px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <ZoomIn size={13} />
                <span>{zoomed ? 'CLICK TO RESET' : 'ZOOM IN'}</span>
              </div>
            </div>

            {photos.length > 1 && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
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
                      border: activePhotoIdx === idx ? '3px solid var(--lime)' : '2px solid var(--border)',
                      boxShadow: activePhotoIdx === idx ? '3px 3px 0 var(--lime)' : 'none',
                      width: 62,
                      height: 78,
                      overflow: 'hidden',
                      background: '#141416',
                    }}
                  >
                    <img src={src} alt={`View ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </button>
                ))}
              </div>
            )}

            <div>
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 30,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  lineHeight: 1.06,
                  margin: '0 0 8px',
                }}
              >
                {lot.title}
              </h2>
              <p style={{ margin: '0 0 14px', fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 700, color: 'var(--ink-muted)' }}>
                BY {lot.creator.toUpperCase()} · {lot.origin.toUpperCase()} ({lot.year})
              </p>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.65, color: 'var(--ink)' }}>
                {lot.description}
              </p>
            </div>

            <div className="dossier-block">
              <h3 className="dossier-title">THE SPECS & 1/1 AUTHENTICITY</h3>
              <dl className="spec-grid">
                <div className="spec-item">
                  <dt>Materials</dt>
                  <dd>{lot.materials}</dd>
                </div>
                <div className="spec-item">
                  <dt>Fit / Dimensions</dt>
                  <dd>{lot.dimensions}</dd>
                </div>
                <div className="spec-item">
                  <dt>Condition</dt>
                  <dd>{lot.condition}</dd>
                </div>
                <div className="spec-item">
                  <dt>Verified 1/1 Tag</dt>
                  <dd style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                    <ShieldCheck
                      size={13}
                      color="var(--emerald)"
                      style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }}
                    />
                    {lot.certificateId}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="dossier-block">
              <h3 className="dossier-title">DROP STORY & HISTORY</h3>
              <ul className="provenance-list">
                {lot.provenance.map((step, i) => (
                  <li key={`${step.year}-${i}`}>
                    <span className="prov-year">{step.year}</span>
                    <span>{step.event}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="dossier-block" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, color: 'var(--ink-muted)' }}>
              <Truck size={18} color="#ff3b1f" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong style={{ color: 'var(--ink)' }}>DROP SHIPPING:</strong> {lot.shippingNote}
              </div>
            </div>
          </div>

          {/* Right column: Live Bidding Console & Real-Time Ledger */}
          <div className="room-right">
            <div className="console-box">
              <div className="console-price-row">
                <div>
                  <div className="metric-label">
                    {lot.status === 'sold'
                      ? 'Final Hammer'
                      : lot.bidCount > 0
                        ? 'Current High Bid'
                        : 'Opening Bid'}
                  </div>
                  <div className="console-big-price">{formatCurrency(lot.currentBid)}</div>
                  <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    {lot.status === 'live' ? (
                      lot.reserveMet ? (
                        <span className="status-pill emerald">RESERVE MET</span>
                      ) : (
                        <span className="status-pill amber">RESERVE LOCKED</span>
                      )
                    ) : (
                      <span className={`status-pill ${lot.status === 'sold' ? 'emerald' : 'neutral'}`}>
                        {lot.status === 'sold' ? 'COPPED · SOLD' : 'CLOSED'}
                      </span>
                    )}
                    <span className="status-pill neutral">
                      {lot.bidCount} {lot.bidCount === 1 ? 'BID' : 'BIDS'}
                    </span>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div className="metric-label">
                    {lot.status === 'live' ? 'Closes In' : 'Status'}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 22,
                      fontWeight: 700,
                      color: countdown.urgent && lot.status === 'live' ? 'var(--red)' : 'var(--ink)',
                    }}
                  >
                    {lot.status === 'live' ? countdown.text : lot.status.toUpperCase()}
                  </div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                    <Clock size={11} style={{ display: 'inline', verticalAlign: '-1px' }} /> 2M SNIPE SHIELD
                    {lot.extensionsCount > 0 && ` · EXT ×${lot.extensionsCount}`}
                  </div>
                </div>
              </div>

              {isWinner && collector && (
                <div className="banner-notice emerald">
                  <Award size={18} style={{ flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <strong>BIG W, TAG {collector.paddle}!</strong> You locked down this 1-of-1 piece for{' '}
                    {formatCurrency(lot.currentBid)}.
                    <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {!isPaid ? (
                        <button
                          type="button"
                          className="btn-bronze"
                          style={{ padding: '8px 14px', fontSize: 12 }}
                          onClick={() => onOpenCheckout(lot)}
                        >
                          <CreditCard size={14} />
                          <span>Pay with Paystack</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ padding: '7px 14px', fontSize: 12 }}
                          onClick={() => onOpenCertificate(lot)}
                        >
                          <Award size={14} />
                          <span>PAID ({lot.paymentProvider?.toUpperCase()}) · Open 1/1 COA</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {lot.status === 'live' && isLeading && collector && (
                <div className="banner-notice emerald">
                  <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    <strong>YOU HOLD THE CROWN (TAG {collector.paddle}).</strong>
                    {lot.myMaxBid ? (
                      <span>
                        {' '}
                        Auto-bid shield active up to <strong>{formatCurrency(lot.myMaxBid)}</strong>.
                      </span>
                    ) : (
                      <span> Turn on Auto-Bid below if you want the floor to defend you automatically.</span>
                    )}
                  </div>
                </div>
              )}

              {lot.status === 'live' && !collector && (
                <div className="banner-notice amber">
                  <LogIn size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div style={{ flex: 1 }}>
                    <strong>Sign in to drop bids or set Auto-Bid on this 1-of-1 auction.</strong>
                  </div>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ padding: '6px 12px', fontSize: 11.5 }}
                    onClick={() => onRequireAuth(`Sign in or create an account to bid on ${lot.lotNumber}.`)}
                  >
                    Sign In
                  </button>
                </div>
              )}

              {isOutbid && (
                <div className="banner-notice live">
                  <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    <strong>YOU GOT OUTBID!</strong> TAG {lot.leadingPaddle} stole the lead at{' '}
                    {formatCurrency(lot.currentBid)}. Minimum to take it back:{' '}
                    <strong>{formatCurrency(lot.nextMinimumBid)}</strong>.
                  </div>
                </div>
              )}

              {lot.status === 'live' && isSeller && (
                <div className="banner-notice amber" style={{ flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
                    <ShieldCheck size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                    <div>
                      <strong>THIS IS YOUR LISTING (SELLER VIEW).</strong> Sellers cannot bid on their own piece. Track live bids, answer questions in Floor Chat, and check your 90% net payout ({formatCurrency(Math.round(lot.currentBid * 0.9))} at current bid).
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, width: '100%' }}>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: '7px 12px', fontSize: 11.5 }}
                      onClick={handleCopyShareLink}
                    >
                      {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedLink ? 'Drop Link Copied!' : 'Copy Drop Link'}</span>
                    </button>
                    <a
                      href={getWhatsAppShareUrl(lot)}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-secondary"
                      style={{ padding: '7px 12px', fontSize: 11.5, textDecoration: 'none' }}
                    >
                      <span>WhatsApp</span>
                    </a>
                    <a
                      href={getXShareUrl(lot)}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-secondary"
                      style={{ padding: '7px 12px', fontSize: 11.5, textDecoration: 'none' }}
                    >
                      <span>Post on X</span>
                    </a>
                  </div>
                </div>
              )}

              {lot.status === 'live' && !isSeller && (
                <form onSubmit={handlePlaceBid} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                  <div className="mode-switch">
                    <button
                      type="button"
                      className={`mode-btn ${mode === 'manual' ? 'active' : ''}`}
                      onClick={() => setMode('manual')}
                    >
                      Direct Bid
                    </button>
                    <button
                      type="button"
                      className={`mode-btn ${mode === 'proxy' ? 'active' : ''}`}
                      onClick={() => setMode('proxy')}
                    >
                      Auto-Bid (Proxy)
                    </button>
                  </div>

                  <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>
                    {mode === 'manual'
                      ? `Drop a live bid${collector ? ` as TAG ${collector.paddle}` : ''}. Step increment: ${formatCurrency(lot.minIncrement)}.`
                      : `Set your secret max budget — we automatically outbid rivals by the lowest step up to your ceiling.`}
                  </p>

                  <div className="quick-steps">
                    {quickAmounts.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className={`step-btn ${Number(bidAmount) === amt ? 'selected' : ''}`}
                        onClick={() => setBidAmount(String(amt))}
                      >
                        {formatCurrency(amt)}
                      </button>
                    ))}
                  </div>

                  <div className="bid-input-row">
                    <div className="currency-input-wrap">
                      <span>$</span>
                      <input
                        type="number"
                        min={lot.nextMinimumBid}
                        step={lot.minIncrement}
                        value={bidAmount}
                        onChange={(e) => setBidAmount(e.target.value)}
                        aria-label="Bid amount in USD"
                      />
                    </div>
                    <button type="submit" className="btn-primary" disabled={submitting}>
                      <Gavel size={15} />
                      <span>
                        {submitting
                          ? 'LOCKING…'
                          : mode === 'proxy'
                            ? 'SET AUTO-BID'
                            : 'DROP BID'}
                      </span>
                    </button>
                  </div>

                  {error && (
                    <div className="banner-notice live" style={{ padding: '9px 12px' }}>
                      <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                      <span>{error}</span>
                    </div>
                  )}
                </form>
              )}

              {lot.status === 'live' && (
                <div
                  style={{
                    borderTop: '2.5px dashed var(--ink)',
                    paddingTop: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    fontSize: 12,
                    fontWeight: 700,
                    color: 'var(--ink-muted)',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Users size={14} color="#1f5bff" />
                    Test a rival bidder jumping in
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '6px 12px', fontSize: 11.5 }}
                    disabled={simulating}
                    onClick={handleSimulateClick}
                  >
                    <Sparkles size={13} />
                    <span>{simulating ? 'Bidding…' : 'Simulate Rival Bid'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Live Hype Reactions Bar */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span className="metric-label" style={{ margin: 0 }}>CROWD HYPE METER</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-subtle)' }}>
                  LIVE REACTIONS
                </span>
              </div>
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
                    <span style={{ fontSize: 18 }}>{btn.emoji}</span>
                    <span>{btn.label} · {reactions[btn.key] || 0}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Live Bid Feed & Floor Chat Tabs */}
            <div>
              <div className="room-feed-tabs">
                <button
                  type="button"
                  className={`chip ${feedTab === 'bids' ? 'active' : ''}`}
                  onClick={() => setFeedTab('bids')}
                >
                  <Gavel size={12} style={{ display: 'inline', marginRight: 6, verticalAlign: '-1px' }} />
                  LIVE BIDS ({lot.bidCount})
                </button>
                <button
                  type="button"
                  className={`chip ${feedTab === 'chat' ? 'active' : ''}`}
                  onClick={() => setFeedTab('chat')}
                >
                  <MessageSquare size={12} style={{ display: 'inline', marginRight: 6, verticalAlign: '-1px' }} />
                  FLOOR CHAT ({comments.length})
                </button>
              </div>

              {feedTab === 'bids' ? (
                orderedBids.length === 0 ? (
                  <div
                    style={{
                      padding: 20,
                      border: '2.5px dashed var(--border)',
                      background: 'var(--surface)',
                      textAlign: 'center',
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    Floor is wide open. Kick it off at {formatCurrency(lot.startingPrice)}.
                  </div>
                ) : (
                  <div className="ledger-list">
                    {orderedBids.map((b, idx) => {
                      const mine = Boolean(collector && b.bidderId === collector.id);
                      return (
                        <div key={b.id} className={`ledger-row ${mine ? 'mine' : ''}`}>
                          <div>
                            <span className="ledger-paddle">{b.paddle}</span>
                            <strong style={{ fontWeight: 800 }}>
                              {mine ? `${b.bidderName} (YOU)` : b.bidderName}
                            </strong>
                            {b.type === 'auto' && <span className="ledger-tag">AUTO</span>}
                            {idx === 0 && (
                              <span
                                className="ledger-tag"
                                style={{ background: 'var(--lime)', color: '#0b0b0e' }}
                              >
                                LEAD
                              </span>
                            )}
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-subtle)', marginTop: 2 }}>
                              {formatRelativeTime(b.timestamp, now)}
                            </div>
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 15.5 }}>
                            {formatCurrency(b.amount)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className="chat-box">
                  <div className="chat-messages">
                    {comments.length === 0 ? (
                      <div
                        style={{
                          padding: 18,
                          border: '2px dashed var(--border)',
                          background: 'var(--surface)',
                          textAlign: 'center',
                          fontSize: 12.5,
                          color: 'var(--ink-muted)',
                        }}
                      >
                        No chat yet — drop the first comment on this 1-of-1 piece.
                      </div>
                    ) : (
                      comments.map((c) => {
                        const mine = Boolean(collector && c.senderId === collector.id);
                        return (
                          <div key={c.id} className={`chat-bubble ${mine ? 'mine' : ''}`}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                              <span>
                                <span className="ledger-paddle">{c.paddle}</span>
                                <strong style={{ fontSize: 12.5 }}>
                                  {mine ? `${c.senderName} (YOU)` : c.senderName}
                                </strong>
                              </span>
                              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-subtle)' }}>
                                {formatRelativeTime(c.timestamp, now)}
                              </span>
                            </div>
                            <div style={{ fontSize: 13.5, lineHeight: 1.4 }}>{c.text}</div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form className="chat-form" onSubmit={handleChatSubmit}>
                    <input
                      type="text"
                      maxLength={240}
                      placeholder={
                        collector
                          ? `Talk to the floor as ${collector.name}…`
                          : 'Sign in to chat with the floor…'
                      }
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                    />
                    <button type="submit" className="btn-primary" disabled={sendingChat} style={{ padding: '8px 14px' }}>
                      <Send size={14} />
                      <span>Send</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
