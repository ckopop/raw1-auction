import { useState } from 'react';
import {
  Award,
  Building2,
  CheckCircle2,
  CreditCard,
  Globe,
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
  const [provider, setProvider] = useState<'stripe' | 'paystack'>('paystack');
  const [paystackChannel, setPaystackChannel] = useState<'card' | 'transfer' | 'ussd'>('card');

  // Shipping address
  const [fullName, setFullName] = useState(user.name);
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState(user.city || 'Lagos');
  const [country, setCountry] = useState(
    (user.city || '').toLowerCase().includes('lagos') ? 'Nigeria' : 'United Kingdom'
  );
  const [phone, setPhone] = useState('');

  // Sandbox card inputs (used only when running local test mode without live keys)
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [cardExpiry, setCardExpiry] = useState('08 / 29');
  const [cardCvc, setCardCvc] = useState('424');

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
  const buyerFeeUsd = Math.round(subtotalUsd * paymentConfig.buyerPremiumRate);
  const shippingUsd = paymentConfig.flatShippingUsd;
  const totalUsd = subtotalUsd + buyerFeeUsd + shippingUsd;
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
        provider,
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

      // If live Stripe or Paystack key is configured, redirect straight to hosted gateway
      if (res.payment.mode === 'live' && res.payment.checkoutUrl) {
        window.location.href = res.payment.checkoutUrl;
        return;
      }

      setStep('pay');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start checkout.');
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
        provider === 'stripe'
          ? `Stripe Card •••• ${cardNumber.replace(/\D/g, '').slice(-4) || '4242'}`
          : paystackChannel === 'transfer'
            ? 'Paystack Instant Bank Transfer (NGN)'
            : paystackChannel === 'ussd'
              ? 'Paystack USSD (*737# / GTB / Access)'
              : `Paystack Card •••• ${cardNumber.replace(/\D/g, '').slice(-4) || '4081'}`;

      const res = await confirmOrderPayment(order.id, {
        provider,
        reference: paymentSession.reference,
        channel: channelLabel,
      });

      setOrder(res.order);
      setPaidLot(res.lot);
      setStep('success');
      onPaid(res.order, res.lot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment confirmation failed.');
    } finally {
      setLoading(false);
    }
  }

  const isLiveMode = provider === 'stripe' ? paymentConfig.stripeLive : paymentConfig.paystackLive;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="eyebrow" style={{ background: '#0d0d0d', color: '#c8ff2e' }}>
              <Lock size={12} />
              <span>SECURE 1/1 CHECKOUT</span>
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
                Hammer {formatCurrency(subtotalUsd)} + 5% COA Fee ({formatCurrency(buyerFeeUsd)}) + Drop Ship ({formatCurrency(shippingUsd)})
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="metric-label">Total</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 19, fontWeight: 700 }}>
                {formatCurrency(totalUsd)}
              </div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
                ≈ {formatNgn(totalNgn)}
              </div>
            </div>
          </div>

          {step === 'shipping' && (
            <form onSubmit={handleContinueToPayment} style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
              <div>
                <div className="metric-label" style={{ marginBottom: 8 }}>
                  CHOOSE PAYMENT GATEWAY
                </div>
                <div className="gateway-grid">
                  <button
                    type="button"
                    className={`gateway-card ${provider === 'paystack' ? 'selected paystack' : ''}`}
                    onClick={() => setProvider('paystack')}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                      <strong style={{ fontSize: 15 }}>PAYSTACK</strong>
                      <span className="status-pill emerald" style={{ fontSize: 9.5 }}>
                        {paymentConfig.paystackLive ? 'LIVE' : 'TEST MODE'}
                      </span>
                    </div>
                    <span style={{ fontSize: 11.5, opacity: 0.85 }}>
                      NGN Cards · Bank Transfer · USSD · Africa & Global
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 13 }}>
                      {formatNgn(totalNgn)}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`gateway-card ${provider === 'stripe' ? 'selected stripe' : ''}`}
                    onClick={() => setProvider('stripe')}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                      <strong style={{ fontSize: 15 }}>STRIPE</strong>
                      <span className="status-pill amber" style={{ fontSize: 9.5 }}>
                        {paymentConfig.stripeLive ? 'LIVE' : 'TEST MODE'}
                      </span>
                    </div>
                    <span style={{ fontSize: 11.5, opacity: 0.85 }}>
                      Visa · Mastercard · Apple Pay · Global USD/GBP
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 13 }}>
                      {formatCurrency(totalUsd)} USD
                    </span>
                  </button>
                </div>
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
                  placeholder="14 Redchurch Street / 22 Admiralty Way, Lekki"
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
                <Globe size={15} />
                <span>
                  {loading
                    ? 'INITIALIZING GATEWAY…'
                    : isLiveMode
                      ? `PROCEED TO LIVE ${provider.toUpperCase()} CHECKOUT`
                      : `CONTINUE TO ${provider.toUpperCase()} PAYMENT`}
                </span>
              </button>
            </form>
          )}

          {step === 'pay' && paymentSession && (
            <form onSubmit={handleConfirmSandboxPayment} style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
              <div className="banner-notice amber">
                <ShieldCheck size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>{provider.toUpperCase()} SANDBOX CHECKOUT</strong> · Ref{' '}
                  <code style={{ fontFamily: 'var(--font-mono)' }}>{paymentSession.reference}</code>. Add{' '}
                  <code>{provider === 'stripe' ? 'STRIPE_SECRET_KEY' : 'PAYSTACK_SECRET_KEY'}</code> in{' '}
                  <code>.env</code> anytime to switch to live charges.
                </div>
              </div>

              {provider === 'paystack' && (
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
              )}

              {(provider === 'stripe' || paystackChannel === 'card') && (
                <>
                  <div className="field">
                    <label htmlFor="cc-num">Test Card Number</label>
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
                      <label htmlFor="cc-cvc">CVC</label>
                      <input id="cc-cvc" value={cardCvc} onChange={(e) => setCardCvc(e.target.value)} />
                    </div>
                  </div>
                </>
              )}

              {provider === 'paystack' && paystackChannel === 'transfer' && (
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
                    Click below once transfer is confirmed to verify instantly.
                  </div>
                </div>
              )}

              {provider === 'paystack' && paystackChannel === 'ussd' && (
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
                    {loading
                      ? 'VERIFYING PAYMENT…'
                      : provider === 'paystack'
                        ? `PAY ${formatNgn(totalNgn)} WITH PAYSTACK`
                        : `PAY ${formatCurrency(totalUsd)} WITH STRIPE`}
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
                  <strong>PAYMENT VERIFIED VIA {(order.provider || 'stripe').toUpperCase()}!</strong>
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
