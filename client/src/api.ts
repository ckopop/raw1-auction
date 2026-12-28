import type {
  ActivityItem,
  AdminOverview,
  AdminSettings,
  BroadcastRecord,
  ChatComment,
  DeliveryStage,
  Lot,
  LotReactions,
  OrderMessage,
  OrderRecord,
  PaymentConfig,
  ReactionKey,
  SellerPayoutDetails,
  ShippingAddress,
  SortOption,
  StatusFilter,
  SupportMessageItem,
  SupportThread,
  UserAccount,
} from './types';

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

function apiFetch(url: string, init: RequestInit = {}) {
  return fetch(url, {
    credentials: 'include',
    ...init,
  });
}

// ---- Auth ----
export async function fetchCurrentUser() {
  const res = await apiFetch('/api/auth/me');
  return handleJson<{ user: UserAccount | null }>(res);
}

export async function registerAccount(payload: {
  email: string;
  password: string;
  name: string;
  city: string;
  role: 'collector' | 'creator';
}) {
  const res = await apiFetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ user: UserAccount; token: string }>(res);
}

export async function loginAccount(payload: { email: string; password: string }) {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ user: UserAccount; token: string }>(res);
}

export async function logoutAccount() {
  const res = await apiFetch('/api/auth/logout', { method: 'POST' });
  return handleJson<{ ok: boolean }>(res);
}

export async function requestPasswordReset(email: string) {
  const res = await apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return handleJson<{ ok: boolean; emailLive: boolean; message: string; sandboxCode?: string }>(res);
}

export async function confirmPasswordReset(payload: {
  email: string;
  code: string;
  newPassword: string;
}) {
  const res = await apiFetch('/api/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ ok: boolean; user: UserAccount; token: string }>(res);
}

export async function updateAccountProfile(payload: {
  name?: string;
  city?: string;
  role?: 'collector' | 'creator';
  payoutDetails?: SellerPayoutDetails;
}) {
  const res = await apiFetch('/api/auth/me', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ user: UserAccount }>(res);
}

// ---- Orders & Stripe / Paystack Checkout ----
export async function fetchMyOrders() {
  const res = await apiFetch('/api/orders');
  return handleJson<{ orders: OrderRecord[]; paymentConfig: PaymentConfig }>(res);
}

export async function startOrderCheckout(payload: {
  lotId: string;
  provider: 'stripe' | 'paystack' | 'crypto';
  currency?: 'NGN' | 'USD' | 'GBP' | 'EUR';
  cryptoAsset?: 'USDC' | 'USDT' | 'ETH' | 'BTC';
  cryptoNetwork?: string;
  shippingAddress: ShippingAddress;
}) {
  const res = await apiFetch('/api/orders/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{
    order: OrderRecord;
    payment: {
      mode: 'live' | 'sandbox';
      provider: 'stripe' | 'paystack' | 'crypto';
      reference: string;
      checkoutUrl: string | null;
      amountUsd: number;
      amountNgn?: number;
      chargeAmount?: number;
      currency: string;
      cryptoAsset?: 'USDC' | 'USDT' | 'ETH' | 'BTC';
      cryptoNetwork?: string;
      cryptoAmount?: string;
      walletAddress?: string;
    };
  }>(res);
}

export async function confirmOrderPayment(
  orderId: string,
  payload: {
    provider: 'stripe' | 'paystack' | 'crypto';
    reference?: string;
    sessionId?: string;
    channel?: string;
    cryptoTxHash?: string;
    cryptoAsset?: 'USDC' | 'USDT' | 'ETH' | 'BTC';
    cryptoNetwork?: string;
    cryptoAmount?: string;
    walletAddress?: string;
  }
) {
  const res = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ order: OrderRecord; lot: Lot; pendingVerification?: boolean }>(res);
}

export async function sellerShipOrderToHub(orderId: string, trackingNumber?: string) {
  const res = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}/seller-ship`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trackingNumber }),
  });
  return handleJson<{ order: OrderRecord }>(res);
}

export async function postOrderMessage(orderId: string, text: string) {
  const res = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return handleJson<{ message: OrderMessage; order: OrderRecord }>(res);
}

// ---- Admin Panel ----
export async function fetchAdminOverview() {
  const res = await apiFetch('/api/admin/overview');
  return handleJson<AdminOverview>(res);
}

export async function adminAdvanceOrderStage(
  orderId: string,
  payload: { stage: DeliveryStage; trackingNumber?: string; carrier?: string; note?: string }
) {
  const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderId)}/stage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ order: OrderRecord }>(res);
}

export async function adminUpdateLot(
  lotId: string,
  payload: { featured?: boolean; status?: 'live' | 'sold' | 'unsold'; extendHours?: number }
) {
  const res = await apiFetch(`/api/admin/lots/${encodeURIComponent(lotId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ lot: Lot }>(res);
}

export async function adminUpdateUser(
  userId: string,
  payload: { role?: 'collector' | 'creator' | 'admin'; suspended?: boolean; verifiedCreator?: boolean }
) {
  const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ user: UserAccount }>(res);
}

export async function adminRelistUnpaidOrder(orderId: string) {
  const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderId)}/relist`, {
    method: 'POST',
  });
  return handleJson<{ order: OrderRecord; lot: Lot }>(res);
}

export async function adminOfferRunnerUp(orderId: string) {
  const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderId)}/offer-runner-up`, {
    method: 'POST',
  });
  return handleJson<{ cancelledOrder: OrderRecord; newOrder: OrderRecord; lot: Lot }>(res);
}

export async function adminConfirmCryptoOrder(orderId: string) {
  const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderId)}/confirm-crypto`, {
    method: 'POST',
  });
  return handleJson<{ order: OrderRecord; lot: Lot }>(res);
}

export async function adminUpdateSettings(payload: Partial<AdminSettings>) {
  const res = await apiFetch('/api/admin/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ settings: AdminSettings }>(res);
}

export async function adminSettleLot(lotId: string) {
  const res = await apiFetch(`/api/admin/lots/${encodeURIComponent(lotId)}/settle`, {
    method: 'POST',
  });
  return handleJson<{ lot: Lot; order: OrderRecord | null }>(res);
}

export async function adminDeleteLot(lotId: string) {
  const res = await apiFetch(`/api/admin/lots/${encodeURIComponent(lotId)}`, {
    method: 'DELETE',
  });
  return handleJson<{ ok: boolean }>(res);
}

// ---- Marketing Drop Alerts & Broadcasts ----
export async function subscribeDropAlerts(payload: { email: string; name?: string; source?: string }) {
  const res = await apiFetch('/api/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ ok: boolean; subscriber: { id: string; email: string; subscribed: boolean } }>(res);
}

export async function adminSendBroadcast(payload: {
  subject: string;
  headline?: string;
  message: string;
  lotId?: string | null;
  testOnly: boolean;
}) {
  const res = await apiFetch('/api/admin/broadcasts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ broadcast: BroadcastRecord; emailLive: boolean }>(res);
}

export async function adminDeleteSubscriber(subscriberId: string) {
  const res = await apiFetch(`/api/admin/subscribers/${encodeURIComponent(subscriberId)}`, {
    method: 'DELETE',
  });
  return handleJson<{ ok: boolean }>(res);
}

// ---- Support Inbox ----
export async function submitSupportMessage(payload: {
  email: string;
  name?: string;
  subject: string;
  message: string;
  orderRef?: string;
}) {
  const res = await apiFetch('/api/support', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ ok: boolean; threadId: string }>(res);
}

export async function adminReplySupportThread(threadId: string, text: string) {
  const res = await apiFetch(`/api/admin/inbox/${encodeURIComponent(threadId)}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return handleJson<{ thread: SupportThread; message: SupportMessageItem }>(res);
}

export async function adminUpdateSupportThread(threadId: string, status: 'open' | 'resolved') {
  const res = await apiFetch(`/api/admin/inbox/${encodeURIComponent(threadId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return handleJson<{ thread: SupportThread }>(res);
}

// ---- Catalogue & Live Floor ----
export async function fetchMeta() {
  const res = await apiFetch('/api/meta');
  return handleJson<{
    categories: string[];
    liveFloorEnabled: boolean;
    paymentConfig: PaymentConfig;
    user: UserAccount | null;
    serverTime: number;
  }>(res);
}

export async function fetchLots(params: {
  category?: string;
  status?: StatusFilter;
  q?: string;
  sort?: SortOption;
}) {
  const sp = new URLSearchParams();
  if (params.category && params.category !== 'All') sp.set('category', params.category);
  if (params.status && params.status !== 'all') sp.set('status', params.status);
  if (params.q && params.q.trim()) sp.set('q', params.q.trim());
  if (params.sort && params.sort !== 'curated') sp.set('sort', params.sort);

  const res = await apiFetch(`/api/lots?${sp.toString()}`);
  return handleJson<{ lots: Lot[]; totalCount: number; liveCount: number; serverTime: number }>(res);
}

export async function fetchLot(id: string) {
  const res = await apiFetch(`/api/lots/${encodeURIComponent(id)}`);
  return handleJson<{ lot: Lot; serverTime: number }>(res);
}

export async function placeBid(
  lotId: string,
  payload: { amount: number; mode: 'manual' | 'proxy' }
) {
  const res = await apiFetch(`/api/lots/${encodeURIComponent(lotId)}/bids`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{
    lot: Lot;
    extended: boolean;
    callerWonLead: boolean;
    statusMessage: string;
  }>(res);
}

export async function toggleWatchLot(lotId: string) {
  const res = await apiFetch(`/api/lots/${encodeURIComponent(lotId)}/watch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  return handleJson<{ lot: Lot }>(res);
}

export async function simulateRivalBid(lotId: string) {
  const res = await apiFetch(`/api/lots/${encodeURIComponent(lotId)}/simulate-bid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  return handleJson<{
    lot: Lot;
    rival: { id: string; name: string; paddle: string; city: string };
    extended: boolean;
  }>(res);
}

export async function consignNewLot(formData: FormData) {
  const res = await apiFetch('/api/lots', {
    method: 'POST',
    body: formData,
  });
  return handleJson<{ lot: Lot }>(res);
}

export async function fetchActivity() {
  const res = await apiFetch('/api/activity');
  return handleJson<{ activity: ActivityItem[] }>(res);
}

export async function setLiveFloorMode(enabled: boolean) {
  const res = await apiFetch('/api/floor-mode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  return handleJson<{ liveFloorEnabled: boolean }>(res);
}

export async function resetDemoCatalogue() {
  const res = await apiFetch('/api/reset-demo', { method: 'POST' });
  return handleJson<{ ok: boolean; count: number }>(res);
}

export async function postRoomChat(lotId: string, text: string) {
  const res = await apiFetch(`/api/lots/${encodeURIComponent(lotId)}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return handleJson<{ comment: ChatComment }>(res);
}

export async function sendHypeReaction(lotId: string, reaction: ReactionKey) {
  const res = await apiFetch(`/api/lots/${encodeURIComponent(lotId)}/react`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reaction }),
  });
  return handleJson<{ lotId: string; reaction: ReactionKey; count: number; reactions: LotReactions }>(res);
}
