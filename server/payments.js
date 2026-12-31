import crypto from 'node:crypto';

const DEFAULT_NGN_RATE = Number(process.env.NGN_EXCHANGE_RATE || 1600);
const COMMISSION_RATE = 0.10; // Oction: 10% commission deducted from final hammer price

export const PLATFORM_HUB_ADDRESS =
  'Oction Verification & Logistics Hub · Unit 4B, 14 Redchurch St, London E2 7DD / 22 Admiralty Way, Lekki Phase 1, Lagos';

export const DELIVERY_STAGES = [
  'pending_payment',
  'paid',
  'seller_shipped_to_hub',
  'hub_inspecting',
  'shipped_to_buyer',
  'delivered',
];

export const DEFAULT_CRYPTO_WALLETS = {
  evm: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
  trc20: 'TX9q7vR5G8pH2kL4mN6sW8yZ3cF5jB9dE2',
  btc: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
};

export function getPaymentConfig(settings = null) {
  const stripeEnabled = Boolean(
    process.env.ENABLE_STRIPE === 'true' && process.env.STRIPE_SECRET_KEY
  );
  return {
    stripeLive: stripeEnabled,
    stripeEnabled,
    paystackLive: Boolean(process.env.PAYSTACK_SECRET_KEY),
    paystackCurrency: (process.env.PAYSTACK_CURRENCY || 'NGN').toUpperCase(),
    ngnRate: Number(settings?.ngnRate || DEFAULT_NGN_RATE),
    gbpRate: Number(settings?.gbpRate || 0.79),
    eurRate: Number(settings?.eurRate || 0.92),
    ethUsd: 3200,
    btcUsd: 95000,
    commissionRate: settings?.commissionPercent ? Number(settings.commissionPercent) / 100 : COMMISSION_RATE,
    hubAddress: settings?.hubAddress || PLATFORM_HUB_ADDRESS,
    cryptoWallets: {
      evm: settings?.cryptoWallets?.evm || process.env.CRYPTO_WALLET_EVM || DEFAULT_CRYPTO_WALLETS.evm,
      trc20: settings?.cryptoWallets?.trc20 || process.env.CRYPTO_WALLET_TRC20 || DEFAULT_CRYPTO_WALLETS.trc20,
      btc: settings?.cryptoWallets?.btc || process.env.CRYPTO_WALLET_BTC || DEFAULT_CRYPTO_WALLETS.btc,
    },
  };
}

/**
 * Exact Oction Product Foundation Document (Section 4) Money Flow & Fee Logic:
 * - finalPrice = auction winning bid
 * - commission = finalPrice * 0.10 (10% of hammer price)
 * - sellerPayout = finalPrice - commission (90% of hammer price)
 * - buyerShipping = actualShippingCost + handlingFee
 * - buyerTotal = finalPrice + buyerShipping
 * - platformRevenue = commission + handlingFee
 *
 * Tiered shipping/handling matches the foundation spec examples:
 * - <= $120: $12 shipping + $3 handling ($15)
 * - <= $450: $18 shipping + $4 handling ($22)
 * - > $450:  $35 shipping + $8 handling ($43)
 */
export function validateAndNormalizeShippingAddress(input) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Complete your shipping address to proceed to Paystack checkout.' };
  }
  const fullName = String(input.fullName || '').trim().slice(0, 80);
  const phone = String(input.phone || '').trim().slice(0, 32);
  const line1 = String(input.line1 || '').trim().slice(0, 140);
  const line2 = String(input.line2 || '').trim().slice(0, 100);
  const city = String(input.city || '').trim().slice(0, 60);
  const state = String(input.state || '').trim().slice(0, 60);
  const postalCode = String(input.postalCode || '').trim().slice(0, 24);
  const country = String(input.country || '').trim().slice(0, 60);
  const deliveryNotes = String(input.deliveryNotes || '').trim().slice(0, 220);

  if (fullName.length < 2) return { ok: false, error: 'Enter the recipient full name.' };
  const digitsOnly = phone.replace(/\D/g, '');
  if (digitsOnly.length < 7) {
    return { ok: false, error: 'Enter a valid phone / WhatsApp number (at least 7 digits) for courier delivery.' };
  }
  if (line1.length < 4) return { ok: false, error: 'Enter a complete street address.' };
  if (city.length < 2) return { ok: false, error: 'Enter your delivery city.' };
  if (state.length < 2) return { ok: false, error: 'Enter your state, county, or region.' };
  if (country.length < 2) return { ok: false, error: 'Enter your delivery country.' };

  return {
    ok: true,
    address: {
      fullName,
      phone,
      line1,
      line2,
      city,
      state,
      postalCode,
      country,
      deliveryNotes,
    },
  };
}

export function verifyPaystackWebhookSignature(rawBody, signatureHeader) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) return { configured: false, valid: false };
  if (!signatureHeader || typeof rawBody !== 'string') {
    return { configured: true, valid: false };
  }
  const expected = crypto
    .createHmac('sha512', secretKey)
    .update(rawBody)
    .digest('hex');
  const sigBuf = Buffer.from(String(signatureHeader).trim().toLowerCase(), 'utf8');
  const expBuf = Buffer.from(expected.toLowerCase(), 'utf8');
  if (sigBuf.length !== expBuf.length) return { configured: true, valid: false };
  return { configured: true, valid: crypto.timingSafeEqual(sigBuf, expBuf) };
}

export function calculateOrderTotals(hammerPriceUsd, options = {}) {
  const finalPrice = Math.round(Number(hammerPriceUsd));
  const rate = Number.isFinite(Number(options.commissionRate))
    ? Number(options.commissionRate)
    : COMMISSION_RATE;
  const ngnRate = Number.isFinite(Number(options.ngnRate))
    ? Number(options.ngnRate)
    : DEFAULT_NGN_RATE;
  const commissionUsd = Math.round(finalPrice * rate);
  const sellerPayoutUsd = finalPrice - commissionUsd;

  let actualShippingUsd = 35;
  let handlingFeeUsd = 8;
  if (finalPrice <= 120) {
    actualShippingUsd = 12;
    handlingFeeUsd = 3;
  } else if (finalPrice <= 450) {
    actualShippingUsd = 18;
    handlingFeeUsd = 4;
  }

  const buyerShippingUsd = actualShippingUsd + handlingFeeUsd;
  const totalUsd = finalPrice + buyerShippingUsd;
  const platformRevenueUsd = commissionUsd + handlingFeeUsd;
  const totalNgn = Math.round(totalUsd * ngnRate);

  return {
    subtotalUsd: finalPrice,
    commissionUsd,
    sellerPayoutUsd,
    actualShippingUsd,
    handlingFeeUsd,
    shippingUsd: buyerShippingUsd,
    platformRevenueUsd,
    totalUsd,
    totalNgn,
    ngnRate,
  };
}

export async function initStripeCheckout({ order, lot, user, originUrl }) {
  const secretKey = process.env.STRIPE_SECRET_KEY;

  if (!secretKey) {
    return {
      mode: 'sandbox',
      provider: 'stripe',
      reference: `pi_oct_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      checkoutUrl: null,
      amountUsd: order.totalUsd,
      currency: 'USD',
    };
  }

  const params = new URLSearchParams();
  params.set('mode', 'payment');
  params.set('customer_email', user.email);
  params.set(
    'success_url',
    `${originUrl}/?payment=success&provider=stripe&orderId=${encodeURIComponent(order.id)}&session_id={CHECKOUT_SESSION_ID}`
  );
  params.set(
    'cancel_url',
    `${originUrl}/?payment=cancelled&provider=stripe&orderId=${encodeURIComponent(order.id)}`
  );
  params.set('metadata[orderId]', order.id);
  params.set('metadata[lotId]', lot.id);
  params.set('line_items[0][price_data][currency]', 'usd');
  params.set('line_items[0][price_data][unit_amount]', String(order.subtotalUsd * 100));
  params.set('line_items[0][price_data][product_data][name]', `${lot.lotNumber} · ${lot.title}`);
  params.set('line_items[0][quantity]', '1');

  params.set('line_items[1][price_data][currency]', 'usd');
  params.set('line_items[1][price_data][unit_amount]', String(order.shippingUsd * 100));
  params.set(
    'line_items[1][price_data][product_data][name]',
    `Platform Shipping ($${order.actualShippingUsd}) + Handling ($${order.handlingFeeUsd})`
  );
  params.set('line_items[1][quantity]', '1');

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || 'Stripe checkout initialization failed.');
  }

  return {
    mode: 'live',
    provider: 'stripe',
    reference: data.id,
    checkoutUrl: data.url,
    amountUsd: order.totalUsd,
    currency: 'USD',
  };
}

export async function verifyStripeSession(sessionId) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    return { verified: true, mode: 'sandbox', reference: sessionId };
  }
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || 'Failed to verify Stripe session.');
  }
  return {
    verified: data.payment_status === 'paid',
    mode: 'live',
    reference: data.payment_intent || data.id,
    status: data.payment_status,
  };
}

export async function initPaystackCheckout({ order, lot, user, originUrl, requestedCurrency = 'NGN', rates = {} }) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  const cleanCurrency = ['NGN', 'USD', 'GBP', 'EUR'].includes(String(requestedCurrency || 'NGN').toUpperCase())
    ? String(requestedCurrency).toUpperCase()
    : 'NGN';
  const reference = `OCT-PSK-${Date.now()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

  const ngnRate = Number(rates.ngnRate || order.ngnRate || DEFAULT_NGN_RATE);
  const gbpRate = Number(rates.gbpRate || 0.79);
  const eurRate = Number(rates.eurRate || 0.92);
  const chargeAmount =
    cleanCurrency === 'NGN'
      ? Math.round(order.totalUsd * ngnRate)
      : cleanCurrency === 'GBP'
        ? Math.round(order.totalUsd * gbpRate)
        : cleanCurrency === 'EUR'
          ? Math.round(order.totalUsd * eurRate)
          : order.totalUsd;

  if (!secretKey) {
    return {
      mode: 'sandbox',
      provider: 'paystack',
      reference,
      checkoutUrl: null,
      amountUsd: order.totalUsd,
      amountNgn: Math.round(order.totalUsd * ngnRate),
      chargeAmount,
      currency: cleanCurrency,
    };
  }

  // Paystack supports NGN directly everywhere; try requested foreign currency first and fall back to NGN settlement if merchant account is NGN-only
  const attemptInit = async (curr, amt) => {
    const res = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: user.email,
        amount: Math.round(amt * 100),
        currency: curr,
        reference: curr === cleanCurrency ? reference : `${reference}-NGN`,
        callback_url: `${originUrl}/?payment=success&provider=paystack&orderId=${encodeURIComponent(order.id)}&reference=${encodeURIComponent(curr === cleanCurrency ? reference : `${reference}-NGN`)}`,
        metadata: {
          orderId: order.id,
          lotId: lot.id,
          lotNumber: lot.lotNumber,
          certificateId: lot.certificateId,
          buyerPaddle: user.paddle,
          requestedCurrency: cleanCurrency,
          sellerPayoutUsd: order.sellerPayoutUsd,
          commissionUsd: order.commissionUsd,
          recipientName: order.shippingAddress?.fullName || user.name,
          recipientPhone: order.shippingAddress?.phone || '',
          shippingCity: order.shippingAddress?.city || '',
          shippingCountry: order.shippingAddress?.country || '',
        },
      }),
    });
    const data = await res.json();
    return { ok: res.ok && Boolean(data?.status), data, curr, amt };
  };

  let initRes = await attemptInit(cleanCurrency, chargeAmount);
  if (!initRes.ok && cleanCurrency !== 'NGN') {
    initRes = await attemptInit('NGN', Math.round(order.totalUsd * ngnRate));
  }
  if (!initRes.ok) {
    throw new Error(initRes.data?.message || 'Paystack transaction initialization failed.');
  }

  return {
    mode: 'live',
    provider: 'paystack',
    reference: initRes.data.data.reference,
    checkoutUrl: initRes.data.data.authorization_url,
    amountUsd: order.totalUsd,
    amountNgn: Math.round(order.totalUsd * ngnRate),
    chargeAmount: initRes.amt,
    currency: initRes.curr,
  };
}

export async function verifyPaystackTransaction(reference) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return { verified: true, mode: 'sandbox', reference };
  }
  const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  const data = await res.json();
  if (!res.ok || !data?.status) {
    throw new Error(data?.message || 'Paystack verification failed.');
  }
  return {
    verified: data.data?.status === 'success',
    mode: 'live',
    reference: data.data?.reference || reference,
    status: data.data?.status,
    amount: data.data?.amount,
    currency: data.data?.currency,
  };
}
