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
  type: 'manual' | 'auto' | 'buy-now';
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
  buyNowPrice: number | null;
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

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  paddle: string;
  city: string;
  role: 'collector' | 'creator';
  createdAt: number;
}

export interface PaymentConfig {
  stripeLive: boolean;
  paystackLive: boolean;
  ngnRate: number;
  buyerPremiumRate: number;
  flatShippingUsd: number;
}

export interface ShippingAddress {
  fullName: string;
  line1: string;
  city: string;
  country: string;
  phone: string;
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
  subtotalUsd: number;
  buyerFeeUsd: number;
  shippingUsd: number;
  totalUsd: number;
  totalNgn: number;
  ngnRate: number;
  status: 'pending_payment' | 'paid';
  provider: 'stripe' | 'paystack' | null;
  mode: 'live' | 'sandbox' | null;
  reference: string | null;
  paymentChannel?: string;
  shippingAddress: ShippingAddress | null;
  createdAt: number;
  paidAt: number | null;
}

export type CollectorProfile = UserAccount;

export interface ToastNotice {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'alert';
  title: string;
  detail: string;
  lotId?: string;
}

export type NavView = 'catalogue' | 'collection' | 'watchlist';
export type StatusFilter = 'all' | 'live' | 'ending-soon' | 'buy-now' | 'archive';
export type SortOption = 'curated' | 'ending-soonest' | 'highest-bid' | 'most-active' | 'newest';
