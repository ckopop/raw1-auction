import { useState } from 'react';
import {
  Award,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  Globe,
  Lock,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { confirmOrderPayment, startOrderCheckout } from '../api';
import type { Lot, OrderRecord, PaymentConfig, UserAccount } from '../types';
import { formatCryptoAmount, formatMoney, ratesFromConfig } from '../utils/format';
import { Disclosure } from './Disclosure';

interface CheckoutModalProps {
  lot: Lot;
  user: UserAccount;
  paymentConfig: PaymentConfig;
  onPaid: (order: OrderRecord, updatedLot: Lot) => void;
  onOpenCertificate: (lot: Lot) => void;
  onClose: () => void;
}

type PaymentRail = 'ngn' | 'fx' | 'crypto';
type ForeignCurrency = 'USD' | 'GBP' | 'EUR';
type CryptoAsset = 'USDC' | 'USDT' | 'ETH' | 'BTC';

const CRYPTO_NETWORKS: Record<CryptoAsset, string[]> = {
  USDC: ['Base', 'Polygon', 'Ethereum (ERC-20)'],
  USDT: ['TRC-20 (Tron)', 'Ethereum (ERC-20)', 'Polygon'],
  ETH: ['Ethereum', 'Base'],
  BTC: ['Bitcoin'],
};

export function CheckoutModal({
  lot,
  user,
  paymentConfig,
  onPaid,
  onOpenCertificate,
  onClose,
}: CheckoutModalProps) {
  const rates = ratesFromConfig(paymentConfig);
  const saved = user.savedShippingAddress;

  // Payment Rail (Naira is Primary!)
  const [rail, setRail] = useState<PaymentRail>('ngn');
  const [fxCurrency, setFxCurrency] = useState<ForeignCurrency>('USD');
  const [cryptoAsset, setCryptoAsset] = useState<CryptoAsset>('USDC');
  const [cryptoNetwork, setCryptoNetwork] = useState<string>('Base');
  const [cryptoTxHash, setCryptoTxHash] = useState('');
  const [copiedWallet, setCopiedWallet] = useState(false);

  const [paystackChannel, setPaystackChannel] = useState<'card' | 'transfer' | 'ussd'>('card');

  // Shipping address
  const [fullName, setFullName] = useState(saved?.fullName || user.name);
  const [phone, setPhone] = useState(saved?.phone || '');
  const [line1, setLine1] = useState(saved?.line1 || '');
  const [line2, setLine2] = useState(saved?.line2 || '');
  const [city, setCity] = useState(saved?.city || user.city || 'Lagos');
  const [stateRegion, setStateRegion] = useState(saved?.state || '');
  const [postalCode, setPostalCode] = useState(saved?.postalCode || '');
  const [country, setCountry] = useState(
    saved?.country ||
      ((user.city || '').toLowerCase().includes('lagos') ? 'Nigeria' : 'United Kingdom')
  );
  const [deliveryNotes, setDeliveryNotes] = useState(saved?.deliveryNotes || '');

  // Sandbox card inputs (only used if PAYSTACK_SECRET_KEY is not set)
  const [cardNumber, setCardNumber] = useState('4084 0840 8408 4081');
  const [cardExpiry, setCardExpiry] = useState('08 / 29');
  const [cardCvc, setCardCvc] = useState('408');

  const [step, setStep] = useState<'setup' | 'pay_fiat' | 'pay_crypto' | 'crypto_submitted' | 'success'>('setup');
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [paymentSession, setPaymentSession] = useState<{
    mode: 'live' | 'sandbox';
    provider: 'stripe' | 'paystack' | 'crypto';
    reference: string;
    checkoutUrl: string | null;
    amountUsd: number;
    amountNgn?: number;
    chargeAmount?: number;
    currency: string;
    cryptoAsset?: CryptoAsset;
    cryptoNetwork?: string;
    cryptoAmount?: string;
    walletAddress?: string;
  } | null>(null);
  const [paidLot, setPaidLot] = useState<Lot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const subtotalUsd = lot.currentBid;
  const actualShippingUsd = subtotalUsd <= 120 ? 12 : subtotalUsd <= 450 ? 18 : 35;
  const handlingFeeUsd = subtotalUsd <= 120 ? 3 : subtotalUsd <= 450 ? 4 : 8;
  const shippingUsd = actualShippingUsd + handlingFeeUsd;
  const totalUsd = subtotalUsd + shippingUsd;

  const primaryTotalLabel =
    rail === 'ngn'
      ? formatMoney(totalUsd, 'NGN', rates)
      : rail === 'fx'
        ? formatMoney(totalUsd, fxCurrency, rates)
        : formatCryptoAmount(totalUsd, cryptoAsset, rates);

  async function handleContinueToPayment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const digitsOnly = phone.replace(/\D/g, '');
    if (!fullName.trim() || !line1.trim() || !city.trim() || !stateRegion.trim() || !country.trim()) {
      setError('Complete your delivery address so Oction Hub can ship your piece.');
      return;
    }
    if (digitsOnly.length < 7) {
      setError('Enter a valid phone / WhatsApp number (at least 7 digits).');
      return;
    }

    setLoading(true);
    try {
      const res = await startOrderCheckout({
        lotId: lot.id,
        provider: rail === 'crypto' ? 'crypto' : 'paystack',
        currency: rail === 'ngn' ? 'NGN' : rail === 'fx' ? fxCurrency : undefined,
        cryptoAsset: rail === 'crypto' ? cryptoAsset : undefined,
        cryptoNetwork: rail === 'crypto' ? cryptoNetwork : undefined,
        shippingAddress: {
          fullName: fullName.trim(),
          phone: phone.trim(),
          line1: line1.trim(),
          line2: line2.trim(),
          city: city.trim(),
          state: stateRegion.trim(),
          postalCode: postalCode.trim(),
          country: country.trim(),
          deliveryNotes: deliveryNotes.trim(),
        },
      });
      setOrder(res.order);
      setPaymentSession(res.payment);

      if (rail === 'crypto') {
        setStep('pay_crypto');
        return;
      }

      if (res.payment.mode === 'live' && res.payment.checkoutUrl) {
        window.location.href = res.payment.checkoutUrl;
        return;
      }

      setStep('pay_fiat');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start checkout.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmSandboxFiat(e: React.FormEvent) {
    e.preventDefault();
    if (!order || !paymentSession) return;
    setError(null);
    setLoading(true);
    try {
      const channelLabel =
        paystackChannel === 'transfer'
          ? `Paystack Bank Transfer (${paymentSession.currency})`
          : paystackChannel === 'ussd'
            ? `Paystack USSD (${paymentSession.currency})`
            : `Paystack Card •••• ${cardNumber.replace(/\D/g, '').slice(-4) || '4081'} (${paymentSession.currency})`;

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
      setError(err instanceof Error ? err.message : 'Payment verification failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmitCryptoTx(e: React.FormEvent) {
    e.preventDefault();
    if (!order || !paymentSession) return;
    setError(null);
    if (cryptoTxHash.trim().length < 12) {
      setError('Paste the on-chain transaction hash (TxID) from your wallet.');
      return;
    }
    setLoading(true);
    try {
      const res = await confirmOrderPayment(order.id, {
        provider: 'crypto',
        reference: paymentSession.reference,
        cryptoTxHash: cryptoTxHash.trim(),
        cryptoAsset: paymentSession.cryptoAsset || cryptoAsset,
        cryptoNetwork: paymentSession.cryptoNetwork || cryptoNetwork,
        cryptoAmount: paymentSession.cryptoAmount,
        walletAddress: paymentSession.walletAddress,
      });
      setOrder(res.order);
      setPaidLot(res.lot);
      setStep('crypto_submitted');
      onPaid(res.order, res.lot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit crypto receipt.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="eyebrow">
              <Lock size={11} />
              <span>SETTLEMENT · {lot.lotNumber}</span>
            </span>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 22, margin: '6px 0 0', fontWeight: 700, textTransform: 'uppercase' }}>
              {step === 'success'
                ? 'Payment Confirmed'
                : step === 'crypto_submitted'
                  ? 'Crypto Receipt Submitted'
                  : 'Complete Purchase'}
            </h2>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="form-body">
          {/* Compact Piece & Total Summary */}
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', background: 'var(--surface-alt)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: 13 }}>
            <img src={lot.imageUrl} alt={lot.title} style={{ width: 54, height: 70, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--border)' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {lot.title}
              </div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)', marginTop: 3 }}>
                Includes Hub inspection & delivery
              </div>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 17, fontWeight: 700 }}>
                {primaryTotalLabel}
              </div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-subtle)' }}>
                {rail === 'ngn' ? formatMoney(totalUsd, 'USD', rates) : formatMoney(totalUsd, 'NGN', rates)}
              </div>
            </div>
          </div>

          {step === 'setup' && (
            <form onSubmit={handleContinueToPayment} style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
              {/* 3 Payment Rails: Naira (Primary) · Foreign Currency · Crypto */}
              <div>
                <div className="metric-label" style={{ marginBottom: 8 }}>PAYMENT METHOD</div>
                <div className="rail-tabs">
                  <button
                    type="button"
                    className={`rail-tab ${rail === 'ngn' ? 'active' : ''}`}
                    onClick={() => setRail('ngn')}
                  >
                    <CreditCard size={14} />
                    <span>₦ Naira</span>
                    <small>Main</small>
                  </button>
                  <button
                    type="button"
                    className={`rail-tab ${rail === 'fx' ? 'active' : ''}`}
                    onClick={() => setRail('fx')}
                  >
                    <Globe size={14} />
                    <span>Foreign</span>
                    <small>USD · GBP · EUR</small>
                  </button>
                  <button
                    type="button"
                    className={`rail-tab ${rail === 'crypto' ? 'active' : ''}`}
                    onClick={() => setRail('crypto')}
                  >
                    <Coins size={14} />
                    <span>Crypto</span>
                    <small>USDC · USDT · BTC</small>
                  </button>
                </div>
              </div>

              {rail === 'fx' && (
                <div className="quick-steps" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                  {(['USD', 'GBP', 'EUR'] as ForeignCurrency[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`step-btn ${fxCurrency === c ? 'selected' : ''}`}
                      onClick={() => setFxCurrency(c)}
                    >
                      {c} · {formatMoney(totalUsd, c, rates)}
                    </button>
                  ))}
                </div>
              )}

              {rail === 'crypto' && (
                <div className="form-grid-2">
                  <div className="field">
                    <label>Crypto Asset</label>
                    <select
                      value={cryptoAsset}
                      onChange={(e) => {
                        const next = e.target.value as CryptoAsset;
                        setCryptoAsset(next);
                        setCryptoNetwork(CRYPTO_NETWORKS[next][0]);
                      }}
                    >
                      <option value="USDC">USDC (Stablecoin)</option>
                      <option value="USDT">USDT (Tether)</option>
                      <option value="ETH">ETH (Ethereum)</option>
                      <option value="BTC">BTC (Bitcoin)</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Network</label>
                    <select value={cryptoNetwork} onChange={(e) => setCryptoNetwork(e.target.value)}>
                      {CRYPTO_NETWORKS[cryptoAsset].map((net) => (
                        <option key={net} value={net}>{net}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Fee breakdown tucked inside a clean dropdown */}
              <Disclosure title="Fee & Hub Shipping Breakdown" meta={primaryTotalLabel}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--ink-muted)' }}>Hammer Price</span>
                    <span>{formatMoney(subtotalUsd, rail === 'fx' ? fxCurrency : 'NGN', rates)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--ink-muted)' }}>Tracked Courier</span>
                    <span>{formatMoney(actualShippingUsd, rail === 'fx' ? fxCurrency : 'NGN', rates)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--ink-muted)' }}>Hub Inspection & Packaging</span>
                    <span>{formatMoney(handlingFeeUsd, rail === 'fx' ? fxCurrency : 'NGN', rates)}</span>
                  </div>
                </div>
              </Disclosure>

              {/* Shipping Address (collapsed if already saved, open if empty) */}
              <Disclosure
                title="Delivery Address"
                meta={line1 ? `${city}, ${country}` : 'Required'}
                defaultOpen={!saved?.line1}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="form-grid-2">
                    <div className="field">
                      <label htmlFor="sh-name">Recipient Name *</label>
                      <input id="sh-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="sh-phone">Phone / WhatsApp *</label>
                      <input id="sh-phone" type="tel" required placeholder="+234 / +44 …" value={phone} onChange={(e) => setPhone(e.target.value)} />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="sh-line1">Street Address *</label>
                    <input id="sh-line1" required placeholder="22 Admiralty Way, Lekki Phase 1" value={line1} onChange={(e) => setLine1(e.target.value)} />
                  </div>
                  <div className="form-grid-2">
                    <div className="field">
                      <label htmlFor="sh-city">City *</label>
                      <input id="sh-city" required value={city} onChange={(e) => setCity(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="sh-state">State / Region *</label>
                      <input id="sh-state" required placeholder="Lagos State / London" value={stateRegion} onChange={(e) => setStateRegion(e.target.value)} />
                    </div>
                  </div>
                  <div className="form-grid-2">
                    <div className="field">
                      <label htmlFor="sh-country">Country *</label>
                      <input id="sh-country" required value={country} onChange={(e) => setCountry(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="sh-postal">Postal Code (Optional)</label>
                      <input id="sh-postal" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} />
                    </div>
                  </div>
                  <div className="form-grid-2">
                    <div className="field">
                      <label htmlFor="sh-line2">Apt / Landmark (Optional)</label>
                      <input id="sh-line2" value={line2} onChange={(e) => setLine2(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="sh-notes">Courier Note (Optional)</label>
                      <input id="sh-notes" value={deliveryNotes} onChange={(e) => setDeliveryNotes(e.target.value)} />
                    </div>
                  </div>
                </div>
              </Disclosure>

              {error && <div className="banner-notice live">{error}</div>}

              <button type="submit" className="btn-primary" disabled={loading} style={{ width: '100%' }}>
                <Lock size={14} />
                <span>
                  {loading
                    ? 'Preparing Settlement…'
                    : rail === 'crypto'
                      ? `Continue with ${cryptoAsset} (${primaryTotalLabel})`
                      : `Pay ${primaryTotalLabel} via Paystack`}
                </span>
              </button>
            </form>
          )}

          {step === 'pay_crypto' && paymentSession && (
            <form onSubmit={handleSubmitCryptoTx} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="banner-notice neutral">
                <Coins size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  Send exactly <strong>{paymentSession.cryptoAmount}</strong> on{' '}
                  <strong>{paymentSession.cryptoNetwork}</strong> to the Oction Treasury address below, then paste your transaction hash.
                </div>
              </div>

              <div className="field">
                <label>Oction {paymentSession.cryptoAsset} Wallet ({paymentSession.cryptoNetwork})</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    readOnly
                    value={paymentSession.walletAddress || ''}
                    style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, flex: 1, minWidth: 0 }}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      navigator.clipboard?.writeText(paymentSession.walletAddress || '');
                      setCopiedWallet(true);
                      setTimeout(() => setCopiedWallet(false), 2000);
                    }}
                  >
                    {copiedWallet ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedWallet ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="field">
                <label htmlFor="tx-hash">Transaction Hash / TxID *</label>
                <input
                  id="tx-hash"
                  required
                  placeholder="0x… or blockchain transaction ID"
                  value={cryptoTxHash}
                  onChange={(e) => setCryptoTxHash(e.target.value)}
                  style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
                />
              </div>

              {error && <div className="banner-notice live">{error}</div>}

              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="btn-secondary" onClick={() => setStep('setup')}>
                  Back
                </button>
                <button type="submit" className="btn-primary" disabled={loading} style={{ flex: 1 }}>
                  <ShieldCheck size={14} />
                  <span>{loading ? 'Submitting…' : 'Submit On-Chain Receipt'}</span>
                </button>
              </div>
            </form>
          )}

          {step === 'crypto_submitted' && order && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="banner-notice amber">
                <Clock size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>On-Chain Receipt Submitted</strong>
                  <div style={{ fontSize: 12.5, marginTop: 4 }}>
                    Oction Hub is verifying your {order.cryptoPayment?.asset} transfer ({order.cryptoPayment?.amount}). Once confirmed, your 1/1 Certificate unlocks and the seller ships to Hub.
                  </div>
                </div>
              </div>
              <button type="button" className="btn-primary" onClick={onClose} style={{ width: '100%' }}>
                Done
              </button>
            </div>
          )}

          {step === 'pay_fiat' && paymentSession && (
            <form onSubmit={handleConfirmSandboxFiat} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="quick-steps" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                <button type="button" className={`step-btn ${paystackChannel === 'card' ? 'selected' : ''}`} onClick={() => setPaystackChannel('card')}>
                  <CreditCard size={12} style={{ display: 'inline', marginRight: 4 }} />Card
                </button>
                <button type="button" className={`step-btn ${paystackChannel === 'transfer' ? 'selected' : ''}`} onClick={() => setPaystackChannel('transfer')}>
                  <Building2 size={12} style={{ display: 'inline', marginRight: 4 }} />Transfer
                </button>
                <button type="button" className={`step-btn ${paystackChannel === 'ussd' ? 'selected' : ''}`} onClick={() => setPaystackChannel('ussd')}>
                  <Smartphone size={12} style={{ display: 'inline', marginRight: 4 }} />USSD
                </button>
              </div>

              {paystackChannel === 'card' && (
                <>
                  <div className="field">
                    <label htmlFor="cc-num">Card Number</label>
                    <input id="cc-num" value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} />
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

              {error && <div className="banner-notice live">{error}</div>}

              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="btn-secondary" onClick={() => setStep('setup')}>
                  Back
                </button>
                <button type="submit" className="btn-primary" disabled={loading} style={{ flex: 1 }}>
                  <Lock size={14} />
                  <span>{loading ? 'Verifying…' : `Pay ${primaryTotalLabel}`}</span>
                </button>
              </div>
            </form>
          )}

          {step === 'success' && order && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="banner-notice emerald">
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Payment Confirmed</strong>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, marginTop: 3 }}>
                    ORDER {order.id} · REF {order.reference}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    onClose();
                    onOpenCertificate(paidLot || lot);
                  }}
                >
                  <Award size={14} />
                  <span>View 1/1 Certificate</span>
                </button>
                <button type="button" className="btn-secondary" onClick={onClose}>
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
