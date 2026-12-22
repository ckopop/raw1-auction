import { useState } from 'react';
import {
  Award,
  Building2,
  CheckCircle2,
  CreditCard,
  Lock,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { confirmOrderPayment, startOrderCheckout } from '../api';
import type { Lot, OrderRecord, PaymentConfig, UserAccount } from '../types';
import { formatCurrency } from '../utils/format';

interface CheckoutModalProps {
  lot: Lot;
  user: UserAccount;
  paymentConfig: PaymentConfig;
  onPaid: (order: OrderRecord, updatedLot: Lot) => void;
  onOpenCertificate: (lot: Lot) => void;
  onClose: () => void;
}

export function CheckoutModal({
  lot,
  user,
  paymentConfig,
  onPaid,
  onOpenCertificate,
  onClose,
}: CheckoutModalProps) {
  const [paystackChannel, setPaystackChannel] = useState<'card' | 'transfer' | 'ussd'>('card');

  // Shipping address
  const [fullName, setFullName] = useState(user.name);
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState(user.city || 'Lagos');
  const [country, setCountry] = useState(
    (user.city || '').toLowerCase().includes('lagos') ? 'Nigeria' : 'United Kingdom'
  );
  const [phone, setPhone] = useState('');

  // Sandbox card inputs (used only when PAYSTACK_SECRET_KEY is not configured in .env)
  const [cardNumber, setCardNumber] = useState('4084 0840 8408 4081');
  const [cardExpiry, setCardExpiry] = useState('08 / 29');
  const [cardCvc, setCardCvc] = useState('408');

  const [step, setStep] = useState<'shipping' | 'pay' | 'success'>('shipping');
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [paymentSession, setPaymentSession] = useState<{
    mode: 'live' | 'sandbox';
    provider: 'stripe' | 'paystack';
    reference: string;
    checkoutUrl: string | null;
    amountUsd: number;
    amountNgn?: number;
    currency: string;
  } | null>(null);
  const [paidLot, setPaidLot] = useState<Lot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const subtotalUsd = lot.currentBid;
  const actualShippingUsd = subtotalUsd <= 120 ? 12 : subtotalUsd <= 450 ? 18 : 35;
  const handlingFeeUsd = subtotalUsd <= 120 ? 3 : subtotalUsd <= 450 ? 4 : 8;
  const shippingUsd = actualShippingUsd + handlingFeeUsd;
  const totalUsd = subtotalUsd + shippingUsd;
  const totalNgn = Math.round(totalUsd * paymentConfig.ngnRate);

  const formatNgn = (amt: number) =>
    `₦${new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 }).format(amt)}`;

  async function handleContinueToPayment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!fullName.trim() || !line1.trim() || !city.trim() || !country.trim()) {
      setError('Complete your delivery address so we can ship your 1-of-1 piece.');
      return;
    }

    setLoading(true);
    try {
      const res = await startOrderCheckout({
        lotId: lot.id,
        provider: 'paystack',
        shippingAddress: {
          fullName: fullName.trim(),
          line1: line1.trim(),
          city: city.trim(),
          country: country.trim(),
          phone: phone.trim(),
        },
      });
      setOrder(res.order);
      setPaymentSession(res.payment);

      // If live PAYSTACK_SECRET_KEY is configured, redirect straight to Paystack Checkout
      if (res.payment.mode === 'live' && res.payment.checkoutUrl) {
        window.location.href = res.payment.checkoutUrl;
        return;
      }

      setStep('pay');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Paystack checkout.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmSandboxPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!order || !paymentSession) return;
    setError(null);
    setLoading(true);
    try {
      const channelLabel =
        paystackChannel === 'transfer'
          ? 'Paystack Instant Bank Transfer (NGN)'
          : paystackChannel === 'ussd'
            ? 'Paystack USSD (*737# / GTB / Access)'
            : `Paystack Card •••• ${cardNumber.replace(/\D/g, '').slice(-4) || '4081'}`;

      const res = await confirmOrderPayment(order.id, {
        provider: 'paystack',
        reference: paymentSession.reference,
        channel: channelLabel,
      });

      setOrder(res.order);
      setPaidLot(res.lot);
      setStep('success');
      onPaid(res.order, res.lot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Paystack verification failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="eyebrow" style={{ background: '#0d0d0d', color: '#c8ff2e' }}>
              <Lock size={12} />
              <span>PAYSTACK 1/1 CHECKOUT</span>
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 25,
                margin: '6px 0 0',
                fontWeight: 800,
                textTransform: 'uppercase',
              }}
            >
              {step === 'success' ? 'PAYMENT LOCKED · PIECE IS YOURS' : `Settle ${lot.lotNumber}`}
            </h2>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="form-body">
          {/* Piece & Breakdown Summary */}
          <div
            style={{
              display: 'flex',
              gap: 14,
              alignItems: 'center',
              background: 'var(--surface-alt)',
              border: '2.5px solid var(--border)',
              padding: 14,
            }}
          >
            <img
              src={lot.imageUrl}
              alt={lot.title}
              style={{ width: 64, height: 84, objectFit: 'cover', border: '2px solid var(--border)' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, fontWeight: 700, color: 'var(--lime)' }}>
                {lot.lotNumber} // {lot.certificateId}
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800, textTransform: 'uppercase' }}>
                {lot.title}
              </div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                Final Bid {formatCurrency(subtotalUsd)} + Shipping ({formatCurrency(actualShippingUsd)}) + Handling ({formatCurrency(handlingFeeUsd)})
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="metric-label">Paystack Total</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 18, fontWeight: 700 }}>
                {formatNgn(totalNgn)}
              </div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
                {formatCurrency(totalUsd)} USD
              </div>
            </div>
          </div>

          {step === 'shipping' && (
            <form onSubmit={handleContinueToPayment} style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
              {/* Paystack Active Gateway Banner */}
              <div className="gateway-card selected paystack" style={{ cursor: 'default' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <strong style={{ fontSize: 16, letterSpacing: '0.03em' }}>PAYSTACK CHECKOUT</strong>
                  <span className="status-pill emerald" style={{ fontSize: 10 }}>
                    {paymentConfig.paystackLive ? 'LIVE GATEWAY' : 'TEST SANDBOX'}
                  </span>
                </div>
                <span style={{ fontSize: 12, fontWeight: 600 }}>
                  Platform-Controlled Delivery · Seller ships to Oction Hub → Inspection → Tracked Delivery
                </span>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 13 }}>
                  TOTAL: {formatNgn(totalNgn)} ({formatCurrency(totalUsd)} USD)
                </span>
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="sh-name">Recipient Name *</label>
                  <input id="sh-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="sh-phone">Phone / WhatsApp</label>
                  <input
                    id="sh-phone"
                    placeholder="+234 / +44 …"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="sh-line1">Street Address *</label>
                <input
                  id="sh-line1"
                  required
                  placeholder="22 Admiralty Way, Lekki / 14 Redchurch Street"
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                />
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="sh-city">City *</label>
                  <input id="sh-city" required value={city} onChange={(e) => setCity(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="sh-country">Country *</label>
                  <input id="sh-country" required value={country} onChange={(e) => setCountry(e.target.value)} />
                </div>
              </div>

              {error && <div className="banner-notice live">{error}</div>}

              <button type="submit" className="btn-primary" disabled={loading} style={{ width: '100%' }}>
                <Lock size={15} />
                <span>
                  {loading
                    ? 'CONNECTING TO PAYSTACK…'
                    : paymentConfig.paystackLive
                      ? `PROCEED TO PAYSTACK (${formatNgn(totalNgn)})`
                      : `CONTINUE TO PAYSTACK PAYMENT`}
                </span>
              </button>
            </form>
          )}

          {step === 'pay' && paymentSession && (
            <form onSubmit={handleConfirmSandboxPayment} style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
              <div className="banner-notice amber">
                <ShieldCheck size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>PAYSTACK TEST SANDBOX</strong> · Ref{' '}
                  <code style={{ fontFamily: 'var(--font-mono)' }}>{paymentSession.reference}</code>. Drop your{' '}
                  <code>PAYSTACK_SECRET_KEY</code> into <code>.env</code> anytime to switch to live Paystack charges.
                </div>
              </div>

              <div className="quick-steps" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                <button
                  type="button"
                  className={`step-btn ${paystackChannel === 'card' ? 'selected' : ''}`}
                  onClick={() => setPaystackChannel('card')}
                >
                  <CreditCard size={13} style={{ display: 'inline', marginRight: 5 }} />
                  Card
                </button>
                <button
                  type="button"
                  className={`step-btn ${paystackChannel === 'transfer' ? 'selected' : ''}`}
                  onClick={() => setPaystackChannel('transfer')}
                >
                  <Building2 size={13} style={{ display: 'inline', marginRight: 5 }} />
                  Bank Transfer
                </button>
                <button
                  type="button"
                  className={`step-btn ${paystackChannel === 'ussd' ? 'selected' : ''}`}
                  onClick={() => setPaystackChannel('ussd')}
                >
                  <Smartphone size={13} style={{ display: 'inline', marginRight: 5 }} />
                  USSD
                </button>
              </div>

              {paystackChannel === 'card' && (
                <>
                  <div className="field">
                    <label htmlFor="cc-num">Paystack Test Card Number</label>
                    <input
                      id="cc-num"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                    />
                  </div>
                  <div className="form-grid-2">
                    <div className="field">
                      <label htmlFor="cc-exp">Expiry</label>
                      <input id="cc-exp" value={cardExpiry} onChange={(e) => setCardExpiry(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="cc-cvc">CVV</label>
                      <input id="cc-cvc" value={cardCvc} onChange={(e) => setCardCvc(e.target.value)} />
                    </div>
                  </div>
                </>
              )}

              {paystackChannel === 'transfer' && (
                <div
                  style={{
                    border: '2.5px dashed var(--border)',
                    padding: 16,
                    background: 'var(--surface-alt)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 12.5,
                  }}
                >
                  <div>BANK: PAYSTACK-TITAN (TEST)</div>
                  <div>ACCOUNT NO: 9901 4482 10</div>
                  <div>AMOUNT: {formatNgn(totalNgn)}</div>
                  <div style={{ marginTop: 6, color: 'var(--ink-muted)' }}>
                    Click below once transfer is sent to verify instantly.
                  </div>
                </div>
              )}

              {paystackChannel === 'ussd' && (
                <div
                  style={{
                    border: '2.5px dashed var(--border)',
                    padding: 16,
                    background: 'var(--surface-alt)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 12.5,
                  }}
                >
                  <div>DIAL CODE: *737*000*8841# (TEST)</div>
                  <div>AMOUNT: {formatNgn(totalNgn)}</div>
                  <div style={{ marginTop: 6, color: 'var(--ink-muted)' }}>
                    Supports GTBank, Access, Zenith, UBA & Kuda via Paystack.
                  </div>
                </div>
              )}

              {error && <div className="banner-notice live">{error}</div>}

              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="btn-secondary" onClick={() => setStep('shipping')}>
                  Back
                </button>
                <button type="submit" className="btn-primary" disabled={loading} style={{ flex: 1 }}>
                  <Lock size={15} />
                  <span>
                    {loading ? 'VERIFYING WITH PAYSTACK…' : `PAY ${formatNgn(totalNgn)} WITH PAYSTACK`}
                  </span>
                </button>
              </div>
            </form>
          )}

          {step === 'success' && order && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, textAlign: 'center' }}>
              <div className="banner-notice emerald" style={{ textAlign: 'left' }}>
                <CheckCircle2 size={20} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>PAYMENT VERIFIED VIA PAYSTACK!</strong>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, marginTop: 4 }}>
                    ORDER: {order.id} · REF: {order.reference}
                  </div>
                </div>
              </div>

              <div
                style={{
                  border: '2.5px solid var(--border)',
                  padding: 16,
                  textAlign: 'left',
                  fontSize: 13,
                  background: 'var(--surface-alt)',
                }}
              >
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 700, marginBottom: 6 }}>
                  DISPATCHING TO:
                </div>
                <div>
                  <strong>{order.shippingAddress?.fullName}</strong> · {order.shippingAddress?.line1},{' '}
                  {order.shippingAddress?.city}, {order.shippingAddress?.country}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    onClose();
                    onOpenCertificate(paidLot || lot);
                  }}
                >
                  <Award size={15} />
                  <span>Open Verified 1/1 COA</span>
                </button>
                <button type="button" className="btn-secondary" onClick={onClose}>
                  Back to Floor
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
