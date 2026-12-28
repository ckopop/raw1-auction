import { useState } from 'react';
import { Bell, CheckCircle2, Mail, Send, X } from 'lucide-react';
import { submitSupportMessage, subscribeDropAlerts } from '../api';
import type { UserAccount } from '../types';

interface SupportModalProps {
  initialMode: 'alerts' | 'support';
  user: UserAccount | null;
  onClose: () => void;
}

export function SupportModal({ initialMode, user, onClose }: SupportModalProps) {
  const [mode, setMode] = useState<'alerts' | 'support'>(initialMode);
  const [email, setEmail] = useState(user?.email || '');
  const [name, setName] = useState(user?.name || '');
  const [subject, setSubject] = useState('');
  const [orderRef, setOrderRef] = useState('');
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  async function handleSubscribe(e: React.FormEvent) {
    e.preventDefault();
    if (!consent) {
      setError('Please check the opt-in box to receive OCTION™ Drop Alerts.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await subscribeDropAlerts({ email: email.trim(), name: name.trim() || undefined, source: 'footer_modal' });
      setDoneMsg(`Subscribed ${email.trim().toLowerCase()} to OCTION™ 1-of-1 Drop Alerts. You can unsubscribe anytime in 1 click.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Subscription failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSupport(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await submitSupportMessage({
        email: email.trim(),
        name: name.trim() || undefined,
        subject: subject.trim(),
        message: message.trim(),
        orderRef: orderRef.trim() || undefined,
      });
      setDoneMsg(`Ticket ${res.threadId} delivered to OCTION™ Concierge & Hub Support. We will reply directly to ${email.trim().toLowerCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send support message.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-sheet"
        style={{ maxWidth: 480 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'alerts' ? 'OCTION Drop Alerts' : 'OCTION Concierge Support'}
      >
        <div className="modal-top-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="eyebrow">
              {mode === 'alerts' ? <Bell size={12} /> : <Mail size={12} />}
              <span>{mode === 'alerts' ? 'DROP BROADCASTS' : 'CONCIERGE SUPPORT'}</span>
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '18px 22px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`chip ${mode === 'alerts' ? 'active' : ''}`}
              onClick={() => {
                setMode('alerts');
                setError(null);
                setDoneMsg(null);
              }}
            >
              <Bell size={12} />
              <span>Drop Alerts</span>
            </button>
            <button
              type="button"
              className={`chip ${mode === 'support' ? 'active' : ''}`}
              onClick={() => {
                setMode('support');
                setError(null);
                setDoneMsg(null);
              }}
            >
              <Mail size={12} />
              <span>Contact Support</span>
            </button>
          </div>

          {doneMsg ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="banner-notice emerald">
                <CheckCircle2 size={16} />
                <span>{doneMsg}</span>
              </div>
              <button type="button" className="btn-primary" onClick={onClose} style={{ width: '100%' }}>
                Back to Floor
              </button>
            </div>
          ) : mode === 'alerts' ? (
            <form onSubmit={handleSubscribe} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, margin: '0 0 4px', textTransform: 'uppercase' }}>
                  First Access to 1-of-1 Drops
                </h2>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)', lineHeight: 1.55 }}>
                  Opt in to curated release broadcasts before singular pieces open for bidding. Zero spam — 1-click unsubscribe on every email.
                </p>
              </div>

              <div className="field">
                <label htmlFor="sub-email">Email Address</label>
                <input
                  id="sub-email"
                  type="email"
                  required
                  placeholder="collector@domain.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="sub-name">Name or Handle (Optional)</label>
                <input
                  id="sub-name"
                  placeholder="@handle"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: 'var(--ink-muted)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <span>I opt in to receive OCTION™ drop broadcast emails and release announcements.</span>
              </label>

              {error && <div className="banner-notice live">{error}</div>}

              <button type="submit" className="btn-primary" disabled={busy} style={{ width: '100%' }}>
                <Bell size={14} />
                <span>{busy ? 'Subscribing…' : 'Join Drop List'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleSupport} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
              <div>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, margin: '0 0 4px', textTransform: 'uppercase' }}>
                  OCTION™ Support Inbox
                </h2>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)', lineHeight: 1.55 }}>
                  Questions about a drop, Hub verification, Paystack/Crypto settlement, or consigning a piece? Message our concierge directly.
                </p>
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="sup-email">Your Email</label>
                  <input
                    id="sup-email"
                    type="email"
                    required
                    placeholder="you@domain.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="sup-name">Name / Handle</label>
                  <input
                    id="sup-name"
                    placeholder="@handle"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="sup-subject">Subject</label>
                  <input
                    id="sup-subject"
                    required
                    placeholder="e.g. Hub shipping question"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="sup-ref">Order / Drop # (Optional)</label>
                  <input
                    id="sup-ref"
                    placeholder="e.g. DROP 001 / ord-..."
                    value={orderRef}
                    onChange={(e) => setOrderRef(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="sup-msg">Message</label>
                <textarea
                  id="sup-msg"
                  rows={4}
                  required
                  placeholder="How can Oction Support help?"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </div>

              {error && <div className="banner-notice live">{error}</div>}

              <button type="submit" className="btn-primary" disabled={busy} style={{ width: '100%' }}>
                <Send size={14} />
                <span>{busy ? 'Sending…' : 'Send to Support Inbox'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
