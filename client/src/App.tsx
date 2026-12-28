import { useCallback, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  confirmOrderPayment,
  consignNewLot,
  fetchActivity,
  fetchLot,
  fetchLots,
  fetchMeta,
  fetchMyOrders,
  logoutAccount,
  placeBid,
  postRoomChat,
  resetDemoCatalogue,
  sendHypeReaction,
  setLiveFloorMode,
  simulateRivalBid,
  toggleWatchLot,
  updateAccountProfile,
} from './api';
import type {
  ActivityItem,
  ChatComment,
  DisplayCurrency,
  Lot,
  NavView,
  OrderRecord,
  PaymentConfig,
  ReactionKey,
  SellerPayoutDetails,
  SortOption,
  StatusFilter,
  ToastNotice,
  UserAccount,
} from './types';
import { formatMoney, ratesFromConfig } from './utils/format';
import { Footer, Header } from './components/Header';
import { HeroSpotlight } from './components/HeroSpotlight';
import { FilterBar } from './components/FilterBar';
import { LotCard } from './components/LotCard';
import { LotRoomModal } from './components/LotRoomModal';
import { ConsignModal } from './components/ConsignModal';
import { CollectorDashboard } from './components/CollectorDashboard';
import { ProfileModal } from './components/ProfileModal';
import { AuthModal } from './components/AuthModal';
import { CheckoutModal } from './components/CheckoutModal';
import { CertificateModal } from './components/CertificateModal';
import { OrderTrackingModal } from './components/OrderTrackingModal';
import { AdminPortal } from './components/AdminPortal';
import { LegalPage } from './components/LegalPage';
import { SupportModal } from './components/SupportModal';

const LEGAL_VIEWS = ['terms', 'privacy', 'authenticity', 'refunds'] as const;

function getInitialViewFromUrl(): NavView {
  try {
    const p = window.location.pathname.replace(/\/+$/, '') || '/';
    if (p === '/admin' || p.startsWith('/admin/')) return 'admin';
    if (p === '/terms') return 'terms';
    if (p === '/privacy') return 'privacy';
    if (p === '/authenticity') return 'authenticity';
    if (p === '/refunds') return 'refunds';
  } catch {
    // ignore
  }
  return 'catalogue';
}

function loadSavedCurrency(): DisplayCurrency {
  try {
    const saved = localStorage.getItem('oction_currency');
    if (saved === 'NGN' || saved === 'USD' || saved === 'GBP' || saved === 'EUR' || saved === 'USDC') {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'NGN';
}

function getInitialDropIdFromUrl(): string | null {
  try {
    const pathMatch = window.location.pathname.match(/^\/drop\/([^/]+)$/);
    if (pathMatch) return decodeURIComponent(pathMatch[1]);
    const param = new URLSearchParams(window.location.search).get('drop');
    if (param) return param;
  } catch {
    // ignore
  }
  return null;
}

const DEFAULT_PAYMENT_CONFIG: PaymentConfig = {
  stripeLive: false,
  stripeEnabled: false,
  paystackLive: false,
  paystackCurrency: 'NGN',
  ngnRate: 1600,
  commissionRate: 0.10,
  hubAddress: 'Oction Verification & Logistics Hub · London / Lagos',
};

export function App() {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [currency, setCurrency] = useState<DisplayCurrency>(loadSavedCurrency);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig>(DEFAULT_PAYMENT_CONFIG);
  const [categories, setCategories] = useState<string[]>([
    'Customs & Garms',
    'Street Art',
    'Objects & Rugs',
    'Sculpture & Toys',
    'Skate & Decks',
    'Footwear',
    'Jewelry',
  ]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [liveFloorEnabled, setLiveFloorEnabled] = useState(false);
  const [loading, setLoading] = useState(true);

  const [activeView, setActiveView] = useState<NavView>(getInitialViewFromUrl);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('curated');
  const [searchQuery, setSearchQuery] = useState('');

  const [activeLotId, setActiveLotId] = useState<string | null>(getInitialDropIdFromUrl);
  const [showConsign, setShowConsign] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [authModal, setAuthModal] = useState<{
    open: boolean;
    tab: 'login' | 'register';
    reason: string | null;
  }>({ open: false, tab: 'login', reason: null });
  const [checkoutLot, setCheckoutLot] = useState<Lot | null>(null);
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const [certificateLot, setCertificateLot] = useState<Lot | null>(null);
  const [supportModal, setSupportModal] = useState<{ open: boolean; mode: 'alerts' | 'support' }>({
    open: false,
    mode: 'alerts',
  });
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'warehouse');
    try {
      localStorage.setItem('oction_currency', currency);
    } catch {
      // ignore
    }
  }, [currency]);

  const rates = useMemo(() => ratesFromConfig(paymentConfig), [paymentConfig]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Keep browser URL synced with /admin, legal pages, or /drop/:id
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has('payment')) return;
      const isLegal = (LEGAL_VIEWS as readonly string[]).includes(activeView);
      const targetPath =
        activeView === 'admin'
          ? '/admin'
          : isLegal
            ? `/${activeView}`
            : activeLotId
              ? `/drop/${encodeURIComponent(activeLotId)}`
              : '/';
      if (window.location.pathname !== targetPath || params.has('drop')) {
        window.history.replaceState({}, '', targetPath);
      }
    } catch {
      // ignore history errors
    }
  }, [activeLotId, activeView]);

  const pushToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...notice, id }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6200);
  }, []);

  const openAuthModal = useCallback(
    (tab: 'login' | 'register' = 'login', reason?: string) => {
      setAuthModal({ open: true, tab, reason: reason || null });
    },
    []
  );

  const refreshOrders = useCallback(async (authenticated: boolean) => {
    if (!authenticated) {
      setOrders([]);
      return;
    }
    try {
      const res = await fetchMyOrders();
      setOrders(res.orders);
      setPaymentConfig(res.paymentConfig);
    } catch {
      // ignore if session expired
    }
  }, []);

  const refreshCatalogue = useCallback(async () => {
    try {
      const [metaRes, lotsRes, actRes] = await Promise.all([
        fetchMeta(),
        fetchLots({}),
        fetchActivity(),
      ]);
      setCategories(metaRes.categories);
      setLiveFloorEnabled(metaRes.liveFloorEnabled);
      setPaymentConfig(metaRes.paymentConfig || DEFAULT_PAYMENT_CONFIG);
      setUser(metaRes.user || null);
      setLots(lotsRes.lots);
      setActivity(actRes.activity);
      await refreshOrders(Boolean(metaRes.user));
    } catch (err) {
      console.error('Failed loading auction data:', err);
    } finally {
      setLoading(false);
    }
  }, [refreshOrders]);

  useEffect(() => {
    refreshCatalogue();
  }, [refreshCatalogue]);

  // Verify live Stripe / Paystack redirect return query parameters
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentState = params.get('payment');
    const orderId = params.get('orderId');
    const provider = params.get('provider') as 'stripe' | 'paystack' | null;
    const sessionId = params.get('session_id') || undefined;
    const reference = params.get('reference') || undefined;

    if (paymentState === 'success' && orderId && provider && user) {
      confirmOrderPayment(orderId, { provider, sessionId, reference })
        .then((res) => {
          setLots((prev) => prev.map((l) => (l.id === res.lot.id ? res.lot : l)));
          refreshOrders(true);
          pushToast({
            tone: 'success',
            title: `Payment Confirmed (${provider.toUpperCase()})`,
            detail: `${res.lot.lotNumber} is officially yours! Verified 1/1 COA unlocked.`,
            lotId: res.lot.id,
          });
          setCertificateLot(res.lot);
        })
        .catch((err) => {
          pushToast({
            tone: 'alert',
            title: 'Payment Verification Issue',
            detail: err instanceof Error ? err.message : 'Could not verify payment.',
          });
        })
        .finally(() => {
          window.history.replaceState({}, '', window.location.pathname);
        });
    } else if (paymentState === 'cancelled') {
      pushToast({
        tone: 'warning',
        title: 'Checkout Cancelled',
        detail: 'Your won drop is still waiting in My Stash → Copped & Checkout.',
      });
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [user, pushToast, refreshOrders]);

  // Real-time Server-Sent Events (SSE) subscription
  useEffect(() => {
    const es = new EventSource('/api/stream');

    es.addEventListener('bid', async (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data);
        const updatedLot: Lot = payload.lot;
        const personal = await fetchLot(updatedLot.id).catch(() => null);
        const finalLot = personal ? personal.lot : updatedLot;

        setLots((prev) => {
          const exists = prev.some((l) => l.id === finalLot.id);
          return exists
            ? prev.map((l) => (l.id === finalLot.id ? finalLot : l))
            : [finalLot, ...prev];
        });

        if (payload.activity) {
          setActivity((prev) => [payload.activity, ...prev].slice(0, 30));
        }

        if (user && Array.isArray(payload.outbidUserIds) && payload.outbidUserIds.includes(user.id)) {
          pushToast({
            tone: 'alert',
            title: `Outbid on ${finalLot.lotNumber}!`,
            detail: `TAG ${finalLot.leadingPaddle} now leads "${finalLot.title}" at ${formatMoney(finalLot.currentBid, currency, rates)}.`,
            lotId: finalLot.id,
          });
        } else if (payload.extended) {
          pushToast({
            tone: 'warning',
            title: `Snipe Shield Extended · ${finalLot.lotNumber}`,
            detail: `Late bid extended "${finalLot.title}" by 2 minutes.`,
            lotId: finalLot.id,
          });
        }
      } catch (err) {
        console.error('SSE bid handler error:', err);
      }
    });

    es.addEventListener('lot_created', (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data);
        const created: Lot = payload.lot;
        setLots((prev) => (prev.some((l) => l.id === created.id) ? prev : [created, ...prev]));
        if (payload.activity) {
          setActivity((prev) => [payload.activity, ...prev].slice(0, 30));
        }
        pushToast({
          tone: 'info',
          title: `Fresh 1/1 Drop · ${created.lotNumber}`,
          detail: `"${created.title}" by ${created.creator} opens at ${formatMoney(created.startingPrice, currency, rates)}.`,
          lotId: created.id,
        });
      } catch {
        // ignore
      }
    });

    es.addEventListener('lot_settled', async (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data);
        const settled: Lot = payload.lot;
        const personal = await fetchLot(settled.id).catch(() => null);
        const finalLot = personal ? personal.lot : settled;

        setLots((prev) => prev.map((l) => (l.id === finalLot.id ? finalLot : l)));
        if (payload.activity) {
          setActivity((prev) => [payload.activity, ...prev].slice(0, 30));
        }

        if (user && payload.winnerId === user.id) {
          refreshOrders(true);
          pushToast({
            tone: 'success',
            title: `YOU COPPED ${finalLot.lotNumber}!`,
            detail: `Complete Paystack checkout to unlock your 1/1 COA & shipping.`,
            lotId: finalLot.id,
          });
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('order_paid', async (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data);
        const updatedLot: Lot = payload.lot;
        setLots((prev) => prev.map((l) => (l.id === updatedLot.id ? updatedLot : l)));
        if (payload.activity) {
          setActivity((prev) => [payload.activity, ...prev].slice(0, 30));
        }
        if (user) {
          refreshOrders(true);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener('order_updated', (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as { order: OrderRecord };
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === payload.order.id);
          return exists
            ? prev.map((o) => (o.id === payload.order.id ? payload.order : o))
            : [payload.order, ...prev];
        });
      } catch {
        // ignore
      }
    });

    es.addEventListener('floor_mode', (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data);
        setLiveFloorEnabled(Boolean(payload.liveFloorEnabled));
      } catch {
        // ignore
      }
    });

    es.addEventListener('chat', (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as {
          lotId: string;
          comment: ChatComment;
        };
        setLots((prev) =>
          prev.map((l) => {
            if (l.id !== payload.lotId) return l;
            const existing = l.comments || [];
            if (existing.some((c) => c.id === payload.comment.id)) return l;
            return { ...l, comments: [...existing, payload.comment].slice(-80) };
          })
        );
      } catch {
        // ignore
      }
    });

    es.addEventListener('reaction', (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data);
        setLots((prev) =>
          prev.map((l) =>
            l.id === payload.lotId ? { ...l, reactions: payload.reactions } : l
          )
        );
      } catch {
        // ignore
      }
    });

    es.addEventListener('reset', () => {
      refreshCatalogue();
    });

    return () => es.close();
  }, [user, pushToast, refreshCatalogue, refreshOrders]);

  // Derived filtered & sorted catalogue
  const filteredLots = useMemo(() => {
    let list = [...lots];

    if (selectedCategory !== 'All') {
      list = list.filter((l) => l.category === selectedCategory);
    }

    if (statusFilter === 'live') {
      list = list.filter((l) => l.status === 'live');
    } else if (statusFilter === 'ending-soon') {
      list = list.filter((l) => l.status === 'live' && l.endTime - now <= 2 * 60 * 60 * 1000);
    } else if (statusFilter === 'archive') {
      list = list.filter((l) => l.status !== 'live');
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.creator.toLowerCase().includes(q) ||
          l.category.toLowerCase().includes(q) ||
          l.lotNumber.toLowerCase().includes(q) ||
          l.materials.toLowerCase().includes(q) ||
          l.origin.toLowerCase().includes(q)
      );
    }

    if (sortBy === 'ending-soonest') {
      list.sort((a, b) => {
        if (a.status === 'live' && b.status !== 'live') return -1;
        if (a.status !== 'live' && b.status === 'live') return 1;
        return a.endTime - b.endTime;
      });
    } else if (sortBy === 'highest-bid') {
      list.sort((a, b) => b.currentBid - a.currentBid);
    } else if (sortBy === 'most-active') {
      list.sort((a, b) => b.bidCount - a.bidCount);
    } else if (sortBy === 'newest') {
      list.sort((a, b) => b.startTime - a.startTime);
    }

    return list;
  }, [lots, selectedCategory, statusFilter, searchQuery, sortBy, now]);

  const heroLot = useMemo(() => {
    return (
      lots.find((l) => l.featured && l.status === 'live') ||
      lots.find((l) => l.status === 'live') ||
      lots[0] ||
      null
    );
  }, [lots]);

  const activeLot = useMemo(
    () => (activeLotId ? lots.find((l) => l.id === activeLotId) || null : null),
    [lots, activeLotId]
  );

  const trackingOrder = useMemo(
    () => (trackingOrderId ? orders.find((o) => o.id === trackingOrderId) || null : null),
    [orders, trackingOrderId]
  );

  const liveCount = useMemo(() => lots.filter((l) => l.status === 'live').length, [lots]);
  const watchCount = useMemo(() => lots.filter((l) => l.isWatching).length, [lots]);
  const activeBidCount = useMemo(
    () =>
      user
        ? lots.filter((l) => l.status === 'live' && l.bids.some((b) => b.bidderId === user.id)).length
        : 0,
    [lots, user]
  );
  const outbidCount = useMemo(
    () =>
      user
        ? lots.filter(
            (l) =>
              l.status === 'live' &&
              l.bids.some((b) => b.bidderId === user.id) &&
              l.leadingBidderId !== user.id
          ).length
        : 0,
    [lots, user]
  );
  const pendingCheckoutCount = useMemo(
    () =>
      user
        ? lots.filter(
            (l) =>
              l.status === 'sold' &&
              l.leadingBidderId === user.id &&
              l.paymentStatus !== 'paid'
          ).length
        : 0,
    [lots, user]
  );

  // Auth handlers
  async function handleAuthenticated(loggedInUser: UserAccount) {
    setUser(loggedInUser);
    await refreshCatalogue();
    pushToast({
      tone: 'success',
      title: `Welcome, ${loggedInUser.name} (TAG ${loggedInUser.paddle})`,
      detail: 'You are signed in and live on the RAW1 floor.',
    });
  }

  async function handleUpdateProfile(payload: {
    name: string;
    city: string;
    role: 'collector' | 'creator';
    payoutDetails?: SellerPayoutDetails;
  }) {
    const res = await updateAccountProfile(payload);
    setUser(res.user);
    pushToast({
      tone: 'info',
      title: 'Account & Payout Profile Saved',
      detail: `Handle: ${res.user.name} · City: ${res.user.city}`,
    });
  }

  async function handleLogout() {
    await logoutAccount();
    setUser(null);
    setOrders([]);
    await refreshCatalogue();
    pushToast({
      tone: 'info',
      title: 'Signed Out',
      detail: 'Sign in anytime to place bids or drop pieces.',
    });
  }

  // Protected auction actions
  async function handleSubmitBid(lotId: string, amount: number, mode: 'manual' | 'proxy') {
    if (!user) {
      openAuthModal('login', 'Sign in or create an account to drop bids on the floor.');
      return;
    }
    const res = await placeBid(lotId, { amount, mode });
    setLots((prev) => prev.map((l) => (l.id === res.lot.id ? res.lot : l)));
    pushToast({
      tone: res.callerWonLead ? 'success' : 'alert',
      title: res.callerWonLead
        ? `Bid Locked · ${res.lot.lotNumber}`
        : `Outbid by Auto-Proxy · ${res.lot.lotNumber}`,
      detail: res.statusMessage,
      lotId: res.lot.id,
    });
  }

  async function handleQuickBid(lot: Lot) {
    if (!user) {
      openAuthModal('login', `Sign in to Quick Bid ${formatMoney(lot.nextMinimumBid, currency, rates)} on ${lot.lotNumber}.`);
      return;
    }
    try {
      await handleSubmitBid(lot.id, lot.nextMinimumBid, 'manual');
    } catch (err) {
      pushToast({
        tone: 'alert',
        title: 'Quick Bid Failed',
        detail: err instanceof Error ? err.message : 'Unable to place quick bid.',
      });
    }
  }

  async function handleToggleWatch(lotId: string) {
    if (!user) {
      openAuthModal('login', 'Sign in to save drops to your personal Watchlist.');
      return;
    }
    try {
      const res = await toggleWatchLot(lotId);
      setLots((prev) => prev.map((l) => (l.id === res.lot.id ? res.lot : l)));
    } catch (err) {
      console.error(err);
    }
  }

  async function handleSimulateRival(lotId: string) {
    const res = await simulateRivalBid(lotId);
    setLots((prev) => prev.map((l) => (l.id === res.lot.id ? res.lot : l)));
  }

  async function handleSendChat(lotId: string, text: string) {
    if (!user) {
      openAuthModal('login', 'Sign in to join the live floor chat.');
      return;
    }
    const res = await postRoomChat(lotId, text);
    setLots((prev) =>
      prev.map((l) => {
        if (l.id !== lotId) return l;
        const existing = l.comments || [];
        if (existing.some((c) => c.id === res.comment.id)) return l;
        return { ...l, comments: [...existing, res.comment].slice(-80) };
      })
    );
  }

  async function handleSendReaction(lotId: string, reaction: ReactionKey) {
    const res = await sendHypeReaction(lotId, reaction);
    setLots((prev) =>
      prev.map((l) => (l.id === lotId ? { ...l, reactions: res.reactions } : l))
    );
  }

  function handleOpenConsignClick() {
    if (!user) {
      openAuthModal('register', 'Create an account or sign in to drop your 1-of-1 piece onto the RAW1 floor.');
      return;
    }
    setShowConsign(true);
  }

  async function handleConsignSubmit(formData: FormData) {
    const res = await consignNewLot(formData);
    setLots((prev) => (prev.some((l) => l.id === res.lot.id) ? prev : [res.lot, ...prev]));
    setActiveView('catalogue');
    setSelectedCategory('All');
    setStatusFilter('all');
    setActiveLotId(res.lot.id);
  }

  async function handleToggleLiveFloor() {
    try {
      const next = !liveFloorEnabled;
      const res = await setLiveFloorMode(next);
      setLiveFloorEnabled(res.liveFloorEnabled);
      pushToast({
        tone: 'info',
        title: res.liveFloorEnabled ? 'Hype Bots Active' : 'Hype Bots Paused',
        detail: res.liveFloorEnabled
          ? 'Street collectors will now actively bid and chat live on the floor.'
          : 'Simulated floor bidding paused.',
      });
    } catch (err) {
      console.error(err);
    }
  }

  async function handleResetDemo() {
    await resetDemoCatalogue();
    await refreshCatalogue();
    pushToast({
      tone: 'info',
      title: 'Demo Floor Restored',
      detail: 'All 8 curated 1-of-1 street drops & timers have been reset.',
    });
  }

  // Render dedicated standalone Admin Portal when on /admin
  if (activeView === 'admin') {
    return (
      <>
        <AdminPortal
          user={user}
          activity={activity}
          liveFloorEnabled={liveFloorEnabled}
          paymentConfig={paymentConfig}
          now={now}
          onAuthenticated={handleAuthenticated}
          onLogout={handleLogout}
          onToggleLiveFloor={handleToggleLiveFloor}
          onResetDemo={handleResetDemo}
          onBackToFloor={() => setActiveView('catalogue')}
          onOpenDrop={(id) => {
            setActiveView('catalogue');
            setActiveLotId(id);
          }}
          onOpenOrderTracking={(ord) => {
            setOrders((prev) =>
              prev.some((o) => o.id === ord.id)
                ? prev.map((o) => (o.id === ord.id ? ord : o))
                : [ord, ...prev]
            );
            setTrackingOrderId(ord.id);
          }}
          onCatalogueMutated={refreshCatalogue}
        />

        {trackingOrder && user && (
          <OrderTrackingModal
            order={trackingOrder}
            user={user}
            now={now}
            onOrderUpdated={(updated) => {
              setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
            }}
            onClose={() => setTrackingOrderId(null)}
          />
        )}
      </>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header
        activeView={activeView}
        onChangeView={setActiveView}
        user={user}
        currency={currency}
        onChangeCurrency={setCurrency}
        onOpenProfile={() => setShowProfile(true)}
        onOpenAuth={openAuthModal}
        onOpenConsign={handleOpenConsignClick}
        watchCount={watchCount}
        outbidCount={outbidCount}
        activeBidCount={activeBidCount}
        pendingCheckoutCount={pendingCheckoutCount}
      />

      <main className="page-container" style={{ flex: 1, width: '100%' }}>
        {loading ? (
          <div className="empty-card">
            <h3>LOADING…</h3>
            <p>Syncing live 1-of-1 lots.</p>
          </div>
        ) : activeView === 'catalogue' ? (
          <>
            {heroLot && selectedCategory === 'All' && statusFilter === 'all' && !searchQuery.trim() && (
              <HeroSpotlight
                lot={heroLot}
                now={now}
                currency={currency}
                rates={rates}
                collectorId={user?.id || ''}
                onOpenRoom={(l) => setActiveLotId(l.id)}
                onQuickBid={handleQuickBid}
              />
            )}

            <FilterBar
              categories={categories}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              statusFilter={statusFilter}
              onChangeStatus={setStatusFilter}
              sortBy={sortBy}
              onChangeSort={setSortBy}
              searchQuery={searchQuery}
              onChangeSearch={setSearchQuery}
              resultCount={filteredLots.length}
              liveCount={liveCount}
            />

            {filteredLots.length === 0 ? (
              <div className="empty-card">
                <h3>No Matching Works Found</h3>
                <p>Try broadening your category, status tab, or search term.</p>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ marginTop: 12 }}
                  onClick={() => {
                    setSelectedCategory('All');
                    setStatusFilter('all');
                    setSearchQuery('');
                  }}
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              <div className="lot-grid">
                {filteredLots.map((lot) => (
                  <LotCard
                    key={lot.id}
                    lot={lot}
                    now={now}
                    currency={currency}
                    rates={rates}
                    collectorId={user?.id || ''}
                    onOpen={(l) => setActiveLotId(l.id)}
                    onToggleWatch={handleToggleWatch}
                  />
                ))}
              </div>
            )}
          </>
        ) : (LEGAL_VIEWS as readonly string[]).includes(activeView) ? (
          <LegalPage
            doc={activeView as 'terms' | 'privacy' | 'authenticity' | 'refunds'}
            onChangeDoc={(doc) => {
              setActiveLotId(null);
              setActiveView(doc);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onBackToFloor={() => setActiveView('catalogue')}
          />
        ) : (
          <CollectorDashboard
            mode={activeView === 'watchlist' ? 'watchlist' : 'collection'}
            lots={lots}
            orders={orders}
            now={now}
            currency={currency}
            rates={rates}
            user={user}
            onOpenLot={(l) => setActiveLotId(l.id)}
            onToggleWatch={handleToggleWatch}
            onOpenConsign={handleOpenConsignClick}
            onOpenCheckout={(l) => setCheckoutLot(l)}
            onOpenOrderTracking={(ord) => setTrackingOrderId(ord.id)}
            onOpenCertificate={(l) => setCertificateLot(l)}
            onOpenAuth={openAuthModal}
            onOpenProfile={() => setShowProfile(true)}
            onBrowseCatalogue={() => setActiveView('catalogue')}
            onDropShared={(lot, url) =>
              pushToast({
                tone: 'success',
                title: `Share Link Copied · ${lot.lotNumber}`,
                detail: url,
                lotId: lot.id,
              })
            }
          />
        )}
      </main>

      <Footer
        onOpenLegal={(doc) => {
          setActiveLotId(null);
          setActiveView(doc);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenDropAlerts={() => setSupportModal({ open: true, mode: 'alerts' })}
        onOpenSupport={() => setSupportModal({ open: true, mode: 'support' })}
      />

      {/* Live Bidding Room Modal */}
      {activeLot && (
        <LotRoomModal
          lot={activeLot}
          now={now}
          currency={currency}
          rates={rates}
          collector={user}
          onClose={() => setActiveLotId(null)}
          onRequireAuth={(reason) => openAuthModal('login', reason)}
          onSubmitBid={handleSubmitBid}
          onToggleWatch={handleToggleWatch}
          onSimulateRival={handleSimulateRival}
          onSendChat={handleSendChat}
          onSendReaction={handleSendReaction}
          onOpenCheckout={(l) => {
            setActiveLotId(null);
            setCheckoutLot(l);
          }}
          onOpenCertificate={(l) => setCertificateLot(l)}
          onDropShared={(lot, url) =>
            pushToast({
              tone: 'success',
              title: `Share Link Copied · ${lot.lotNumber}`,
              detail: url,
              lotId: lot.id,
            })
          }
        />
      )}

      {/* Drop a Piece Modal */}
      {showConsign && user && (
        <ConsignModal
          categories={categories}
          collector={user}
          currency={currency}
          rates={rates}
          onClose={() => setShowConsign(false)}
          onSubmit={handleConsignSubmit}
        />
      )}

      {/* Account Settings Modal */}
      {showProfile && user && (
        <ProfileModal
          user={user}
          onUpdateProfile={handleUpdateProfile}
          onLogout={handleLogout}
          onClose={() => setShowProfile(false)}
        />
      )}

      {/* Real Sign In / Register Modal */}
      {authModal.open && (
        <AuthModal
          initialTab={authModal.tab}
          reason={authModal.reason}
          onAuthenticated={handleAuthenticated}
          onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
        />
      )}

      {/* Stripe & Paystack Dual Checkout Modal */}
      {checkoutLot && user && (
        <CheckoutModal
          lot={checkoutLot}
          user={user}
          paymentConfig={paymentConfig}
          onPaid={(order, updatedLot) => {
            setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
            setLots((prev) => prev.map((l) => (l.id === updatedLot.id ? updatedLot : l)));
            pushToast({
              tone: 'success',
              title: `PAID VIA ${(order.provider || 'PAYSTACK').toUpperCase()}`,
              detail: `${updatedLot.lotNumber} settled (${order.reference}). 1/1 COA ready!`,
              lotId: updatedLot.id,
            });
          }}
          onOpenCertificate={(l) => setCertificateLot(l)}
          onClose={() => setCheckoutLot(null)}
        />
      )}

      {/* Platform-Controlled Order Tracking & Delivery Support Modal */}
      {trackingOrder && user && (
        <OrderTrackingModal
          order={trackingOrder}
          user={user}
          now={now}
          onOrderUpdated={(updated) => {
            setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
          }}
          onClose={() => setTrackingOrderId(null)}
        />
      )}

      {/* Verified 1/1 Street COA Certificate */}
      {certificateLot && (
        <CertificateModal lot={certificateLot} onClose={() => setCertificateLot(null)} />
      )}

      {/* Drop Alerts Opt-In & Support Concierge Modal */}
      {supportModal.open && (
        <SupportModal
          initialMode={supportModal.mode}
          user={user}
          onClose={() => setSupportModal((prev) => ({ ...prev, open: false }))}
        />
      )}

      {/* Real-time Toast Alerts */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast-item ${t.tone}`}>
            <div
              style={{ flex: 1, cursor: t.lotId ? 'pointer' : 'default' }}
              onClick={() => {
                if (t.lotId) setActiveLotId(t.lotId);
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13 }}>{t.title}</div>
              <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>{t.detail}</div>
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              style={{ background: 'none', border: 'none', color: 'inherit', padding: 2 }}
              aria-label="Dismiss notification"
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
