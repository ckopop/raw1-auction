export interface ProvenanceStep {
  year: string;
  event: string;
}

export interface BidEntry {
  id: string;
  bidderId: string;
  bidderName: string;
  paddle: string;
  amount: number;
  type: 'manual' | 'auto';
  timestamp: number;
}

export interface ChatComment {
  id: string;
  senderId: string;
  senderName: string;
  paddle: string;
  text: string;
  timestamp: number;
}

export interface LotReactions {
  fire: number;
  grail: number;
  cop: number;
  crown: number;
}

export type ReactionKey = keyof LotReactions;
export type ThemeMode = 'warehouse' | 'daylight';
export type DisplayCurrency = 'NGN' | 'USD' | 'GBP' | 'EUR' | 'USDC';

export interface CryptoWallets {
  evm: string;   // USDC / USDT / ETH (Base, Polygon, Ethereum)
  trc20: string; // USDT (TRC-20)
  btc: string;   // Bitcoin
}

export interface CryptoPaymentInfo {
  asset: 'USDC' | 'USDT' | 'ETH' | 'BTC';
  network: string;
  amount: string;
  walletAddress: string;
  txHash: string;
  submittedAt: number;
}

export interface Lot {
  id: string;
  lotNumber: string;
  title: string;
  creator: string;
  origin: string;
  year: string;
  category: string;
  edition: string;
  imageUrl: string;
  images?: string[];
  featured: boolean;
  description: string;
  materials: string;
  dimensions: string;
  condition: string;
  certificateId: string;
  provenance: ProvenanceStep[];
  shippingNote: string;
  startingPrice: number;
  currentBid: number;
  reservePrice: number | null;
  startTime: number;
  endTime: number;
  extensionsCount: number;
  status: 'live' | 'sold' | 'unsold';
  consignorId: string;
  consignorName: string;
  watchers: string[];
  bids: BidEntry[];
  comments?: ChatComment[];
  reactions?: LotReactions;
  // Computed by backend per requesting collector
  bidCount: number;
  minIncrement: number;
  nextMinimumBid: number;
  reserveMet: boolean;
  leadingBidderId: string | null;
  leadingBidderName: string | null;
  leadingPaddle: string | null;
  watcherCount: number;
  isWatching: boolean;
  myMaxBid: number | null;
  hasActiveProxy: boolean;
  paymentStatus?: 'unpaid' | 'pending_payment' | 'paid';
  paymentProvider?: 'stripe' | 'paystack' | null;
  paymentReference?: string | null;
  paidAt?: number | null;
}

export interface ActivityItem {
  id: string;
  type: 'bid' | 'extended' | 'settled' | 'listed';
  lotId: string;
  lotNumber: string;
  lotTitle: string;
  paddle: string;
  bidderName: string;
  amount: number;
  message: string;
  timestamp: number;
}

export interface SellerPayoutDetails {
  bankName: string;
  accountNumber: string;
  accountName: string;
  currency: 'NGN' | 'GBP' | 'USD';
  instagramHandle?: string;
}

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  paddle: string;
  city: string;
  role: 'collector' | 'creator' | 'admin';
  suspended?: boolean;
  verifiedCreator?: boolean;
  nonPaymentStrikes?: number;
  savedShippingAddress?: ShippingAddress | null;
  payoutDetails?: SellerPayoutDetails | null;
  createdAt: number;
}

export interface PaymentConfig {
  stripeLive: boolean;
  stripeEnabled?: boolean;
  paystackLive: boolean;
  paystackCurrency?: string;
  ngnRate: number;
  gbpRate?: number;
  eurRate?: number;
  ethUsd?: number;
  btcUsd?: number;
  commissionRate: number;
  hubAddress: string;
  cryptoWallets?: CryptoWallets;
}

export type DeliveryStage =
  | 'pending_payment'
  | 'crypto_pending'
  | 'paid'
  | 'seller_shipped_to_hub'
  | 'hub_inspecting'
  | 'shipped_to_buyer'
  | 'delivered'
  | 'cancelled';

export interface OrderMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: 'buyer' | 'seller' | 'admin';
  text: string;
  timestamp: number;
}

export interface ShippingAddress {
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode?: string;
  country: string;
  deliveryNotes?: string;
}

export interface OrderRecord {
  id: string;
  lotId: string;
  lotNumber: string;
  lotTitle: string;
  lotImageUrl: string;
  certificateId: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPaddle: string;
  sellerId: string;
  sellerName: string;
  sellerPayoutDetails?: SellerPayoutDetails | null;
  subtotalUsd: number;
  commissionUsd: number;
  sellerPayoutUsd: number;
  actualShippingUsd: number;
  handlingFeeUsd: number;
  shippingUsd: number;
  platformRevenueUsd: number;
  totalUsd: number;
  totalNgn: number;
  ngnRate: number;
  status: 'pending_payment' | 'crypto_pending' | 'paid' | 'cancelled';
  deliveryStage: DeliveryStage;
  hubAddress: string;
  sellerInboundTracking: string | null;
  buyerOutboundTracking: string | null;
  carrier: string;
  payoutStatus: 'held' | 'released';
  payoutReleasedAt: number | null;
  provider: 'stripe' | 'paystack' | 'crypto' | null;
  mode: 'live' | 'sandbox' | null;
  reference: string | null;
  paymentChannel?: string;
  paymentCurrency?: string;
  verifiedVia?: 'callback' | 'webhook' | 'admin_crypto';
  cryptoPayment?: CryptoPaymentInfo | null;
  shippingAddress: ShippingAddress | null;
  messages: OrderMessage[];
  createdAt: number;
  paymentDeadlineAt?: number | null;
  cancelledAt?: number | null;
  cancelReason?: string | null;
  paidAt: number | null;
}

export interface AdminSettings {
  commissionPercent: number;
  hubAddress: string;
  ngnRate: number;
  gbpRate?: number;
  eurRate?: number;
  paymentWindowHours?: number;
  cryptoWallets?: CryptoWallets;
}

export interface EmailLogItem {
  id: string;
  to: string;
  subject: string;
  type: string;
  status: 'sent' | 'logged' | 'failed' | 'sending';
  resendId?: string | null;
  error?: string | null;
  idempotencyKey?: string | null;
  timestamp: number;
}

export interface SubscriberItem {
  id: string;
  email: string;
  name: string;
  source: string;
  subscribed: boolean;
  createdAt: number;
  unsubscribedAt?: number | null;
}

export interface BroadcastRecord {
  id: string;
  subject: string;
  headline: string;
  message: string;
  dropId?: string | null;
  dropNumber?: string | null;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  testOnly: boolean;
  sentBy: string;
  sentAt: number;
}

export interface SupportMessageItem {
  id: string;
  direction: 'inbound' | 'outbound';
  senderName: string;
  senderEmail: string;
  text: string;
  resendId?: string | null;
  deliveryStatus?: string;
  timestamp: number;
}

export interface SupportThread {
  id: string;
  fromEmail: string;
  fromName: string;
  subject: string;
  status: 'open' | 'resolved';
  source: 'web' | 'email';
  orderRef?: string | null;
  createdAt: number;
  updatedAt: number;
  messages: SupportMessageItem[];
}

export interface AdminOverview {
  stats: {
    totalGmv: number;
    platformRevenue: number;
    pendingPayouts: number;
    releasedPayouts: number;
    totalUsers: number;
    totalBids?: number;
    activeLots: number;
    soldLots: number;
    unsoldLots: number;
  };
  settings?: AdminSettings;
  emailLive?: boolean;
  emailFrom?: string;
  inboundWebhookSecretSet?: boolean;
  storageMode?: 'r2' | 'sqlite';
  emailLog?: EmailLogItem[];
  subscribers?: SubscriberItem[];
  broadcasts?: BroadcastRecord[];
  supportThreads?: SupportThread[];
  users: UserAccount[];
  orders: OrderRecord[];
  lots: Lot[];
}

export type LegalDocType = 'terms' | 'privacy' | 'authenticity' | 'refunds';

export type CollectorProfile = UserAccount;

export interface ToastNotice {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'alert';
  title: string;
  detail: string;
  lotId?: string;
}

export type NavView = 'catalogue' | 'collection' | 'watchlist' | 'admin' | LegalDocType;
export type StatusFilter = 'all' | 'live' | 'ending-soon' | 'archive';
export type SortOption = 'curated' | 'ending-soonest' | 'highest-bid' | 'most-active' | 'newest';
