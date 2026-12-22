import crypto from 'node:crypto';

const DEFAULT_NGN_RATE = Number(process.env.NGN_EXCHANGE_RATE || 1600);
const BUYER_PREMIUM_RATE = 0.05; // 5% authentication & 1/1 verification fee
const FLAT_SHIPPING_USD = 45;

export function getPaymentConfig() {
  const stripeEnabled = Boolean(
    process.env.ENABLE_STRIPE === 'true' && process.env.STRIPE_SECRET_KEY
  );
  return {
    stripeLive: stripeEnabled,
    stripeEnabled,
    paystackLive: Boolean(process.env.PAYSTACK_SECRET_KEY),
    paystackCurrency: (process.env.PAYSTACK_CURRENCY || 'NGN').toUpperCase(),
    ngnRate: DEFAULT_NGN_RATE,
    buyerPremiumRate: BUYER_PREMIUM_RATE,
    flatShippingUsd: FLAT_SHIPPING_USD,
  };
}

export function calculateOrderTotals(hammerPriceUsd) {
  const subtotalUsd = Math.round(Number(hammerPriceUsd));
  const buyerFeeUsd = Math.round(subtotalUsd * BUYER_PREMIUM_RATE);
  const shippingUsd = FLAT_SHIPPING_USD;
  const totalUsd = subtotalUsd + buyerFeeUsd + shippingUsd;
  const totalNgn = Math.round(totalUsd * DEFAULT_NGN_RATE);

  return {
    subtotalUsd,
    buyerFeeUsd,
    shippingUsd,
    totalUsd,
    totalNgn,
    ngnRate: DEFAULT_NGN_RATE,
  };
}

/**
 * Initiates a Stripe Checkout Session (live via Stripe REST API if STRIPE_SECRET_KEY is set,
 * otherwise returns a sandbox checkout session ready for immediate completion in the UI).
 */
export async function initStripeCheckout({ order, lot, user, originUrl }) {
  const secretKey = process.env.STRIPE_SECRET_KEY;

  if (!secretKey) {
    return {
      mode: 'sandbox',
      provider: 'stripe',
      reference: `pi_raw1_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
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
  params.set('metadata[certificateId]', lot.certificateId);
  params.set('line_items[0][price_data][currency]', 'usd');
  params.set('line_items[0][price_data][unit_amount]', String(order.subtotalUsd * 100));
  params.set('line_items[0][price_data][product_data][name]', `${lot.lotNumber} · ${lot.title}`);
  params.set(
    'line_items[0][price_data][product_data][description]',
    `1-of-1 Verified Piece (${lot.certificateId})`
  );
  params.set('line_items[0][quantity]', '1');

  params.set('line_items[1][price_data][currency]', 'usd');
  params.set('line_items[1][price_data][unit_amount]', String((order.buyerFeeUsd + order.shippingUsd) * 100));
  params.set('line_items[1][price_data][product_data][name]', '1/1 Verification Fee (5%) + Drop Shipping');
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

/**
 * Initiates a Paystack Transaction (live via Paystack REST API if PAYSTACK_SECRET_KEY is set,
 * otherwise returns a sandbox Paystack payment reference in NGN ready for instant UI completion).
 */
export async function initPaystackCheckout({ order, lot, user, originUrl }) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  const currency = (process.env.PAYSTACK_CURRENCY || 'NGN').toUpperCase();
  const reference = `RAW1-PSK-${Date.now()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

  if (!secretKey) {
    return {
      mode: 'sandbox',
      provider: 'paystack',
      reference,
      checkoutUrl: null,
      amountUsd: order.totalUsd,
      amountNgn: order.totalNgn,
      currency,
    };
  }

  const chargeAmountMinor =
    currency === 'USD' ? order.totalUsd * 100 : order.totalNgn * 100;

  const res = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: user.email,
      amount: chargeAmountMinor,
      currency,
      reference,
      callback_url: `${originUrl}/?payment=success&provider=paystack&orderId=${encodeURIComponent(order.id)}&reference=${encodeURIComponent(reference)}`,
      metadata: {
        orderId: order.id,
        lotId: lot.id,
        lotNumber: lot.lotNumber,
        certificateId: lot.certificateId,
        buyerPaddle: user.paddle,
      },
    }),
  });

  const data = await res.json();
  if (!res.ok || !data?.status) {
    throw new Error(data?.message || 'Paystack transaction initialization failed.');
  }

  return {
    mode: 'live',
    provider: 'paystack',
    reference: data.data.reference,
    checkoutUrl: data.data.authorization_url,
    amountUsd: order.totalUsd,
    amountNgn: order.totalNgn,
    currency: 'NGN',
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
  };
}
