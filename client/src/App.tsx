import { useCallback, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  consignNewLot,
  executeBuyNow,
  fetchActivity,
  fetchLot,
  fetchLots,
  fetchMeta,
  placeBid,
  postRoomChat,
  resetDemoCatalogue,
  sendHypeReaction,
  setLiveFloorMode,
  simulateRivalBid,
  toggleWatchLot,
} from './api';
import type {
  ActivityItem,
  ChatComment,
  CollectorProfile,
  Lot,
  NavView,
  ReactionKey,
  SortOption,
  StatusFilter,
  ThemeMode,
  ToastNotice,
} from './types';
import { formatCurrency } from './utils/format';
import { Footer, Header } from './components/Header';
import { HeroSpotlight } from './components/HeroSpotlight';
import { FilterBar } from './components/FilterBar';
import { LotCard } from './components/LotCard';
import { LotRoomModal } from './components/LotRoomModal';
import { ConsignModal } from './components/ConsignModal';
import { CollectorDashboard } from './components/CollectorDashboard';
import { ProfileModal } from './components/ProfileModal';
import { CertificateModal } from './components/CertificateModal';

const COLLECTOR_PRESETS: CollectorProfile[] = [
  { id: 'collector-you', name: '@okeke.raw', paddle: '#408', city: 'East London' },
  { id: 'collector-alt', name: '@zara.lagos', paddle: '#719', city: 'Lagos' },
  { id: 'collector-guest', name: '@kenji.shibuya', paddle: '#902', city: 'Tokyo' },
];

function loadSavedCollector(): CollectorProfile {
  try {
    const raw = localStorage.getItem('raw1_collector');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.id && parsed?.name && parsed?.paddle) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return COLLECTOR_PRESETS[0];
}

function loadSavedTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('raw1_theme');
    if (saved === 'daylight' || saved === 'warehouse') return saved;
  } catch {
    // ignore
  }
  return 'warehouse';
}

export function App() {
  const [collector, setCollector] = useState<CollectorProfile>(loadSavedCollector);
  const [theme, setTheme] = useState<ThemeMode>(loadSavedTheme);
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
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [liveFloorEnabled, setLiveFloorEnabled] = useState(false);
  const [loading, setLoading] = useState(true);

  const [activeView, setActiveView] = useState<NavView>('catalogue');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('curated');
  const [searchQuery, setSearchQuery] = useState('');

  const [activeLotId, setActiveLotId] = useState<string | null>(null);
  const [showConsign, setShowConsign] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [certificateLot, setCertificateLot] = useState<Lot | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [now, setNow] = useState(() => Date.now());

  // Sync theme attribute on document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('raw1_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // 1-second ticking clock for smooth live countdowns
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const pushToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...notice, id }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6200);
  }, []);

  const refreshCatalogue = useCallback(async () => {
    try {
      const [metaRes, lotsRes, actRes] = await Promise.all([
        fetchMeta(),
        fetchLots({ collectorId: collector.id }),
        fetchActivity(),
      ]);
      setCategories(metaRes.categories);
      setLiveFloorEnabled(metaRes.liveFloorEnabled);
      setLots(lotsRes.lots);
      setActivity(actRes.activity);
    } catch (err) {
      console.error('Failed loading auction data:', err);
    } finally {
      setLoading(false);
    }
  }, [collector.id]);

  useEffect(() => {
    refreshCatalogue();
  }, [refreshCatalogue]);

  // Save collector identity changes
  const handleSaveCollector = (profile: CollectorProfile) => {
    setCollector(profile);
    try {
      localStorage.setItem('raw1_collector', JSON.stringify(profile));
    } catch {
      // ignore
    }
    pushToast({
      tone: 'info',
      title: `Active Tag: ${profile.paddle}`,
      detail: `Bidding on the floor as ${profile.name} (${profile.city}).`,
    });
  };

  // Real-time Server-Sent Events (SSE) subscription
  useEffect(() => {
    const es = new EventSource('/api/stream');

    es.addEventListener('bid', async (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data);
        const updatedLot: Lot = payload.lot;

        // Fetch personalized copy so myMaxBid & isWatching remain accurate
        const personal = await fetchLot(updatedLot.id, collector.id).catch(() => null);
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

        if (Array.isArray(payload.outbidUserIds) && payload.outbidUserIds.includes(collector.id)) {
          pushToast({
            tone: 'alert',
            title: `Outbid on ${finalLot.lotNumber}!`,
            detail: `${finalLot.leadingPaddle} now leads "${finalLot.title}" at ${formatCurrency(finalLot.currentBid)}.`,
            lotId: finalLot.id,
          });
        } else if (payload.extended) {
          pushToast({
            tone: 'warning',
            title: `Soft-Close Extended · ${finalLot.lotNumber}`,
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
          title: `New 1-of-1 Piece Listed · ${created.lotNumber}`,
          detail: `"${created.title}" by ${created.creator} opens at ${formatCurrency(created.startingPrice)}.`,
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
        const personal = await fetchLot(settled.id, collector.id).catch(() => null);
        const finalLot = personal ? personal.lot : settled;

        setLots((prev) => prev.map((l) => (l.id === finalLot.id ? finalLot : l)));
        if (payload.activity) {
          setActivity((prev) => [payload.activity, ...prev].slice(0, 30));
        }

        if (payload.winnerId === collector.id) {
          pushToast({
            tone: 'success',
            title: `You Won ${finalLot.lotNumber}!`,
            detail: `"${finalLot.title}" is now in your collection at ${formatCurrency(finalLot.currentBid)}.`,
            lotId: finalLot.id,
          });
        }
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
  }, [collector.id, pushToast, refreshCatalogue]);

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
    } else if (statusFilter === 'buy-now') {
      list = list.filter((l) => l.status === 'live' && l.buyNowPrice != null);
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

  const liveCount = useMemo(() => lots.filter((l) => l.status === 'live').length, [lots]);
  const watchCount = useMemo(() => lots.filter((l) => l.isWatching).length, [lots]);
  const activeBidCount = useMemo(
    () => lots.filter((l) => l.status === 'live' && l.bids.some((b) => b.bidderId === collector.id)).length,
    [lots, collector.id]
  );
  const outbidCount = useMemo(
    () =>
      lots.filter(
        (l) =>
          l.status === 'live' &&
          l.bids.some((b) => b.bidderId === collector.id) &&
          l.leadingBidderId !== collector.id
      ).length,
    [lots, collector.id]
  );

  // Actions
  async function handleSubmitBid(lotId: string, amount: number, mode: 'manual' | 'proxy') {
    const res = await placeBid(lotId, {
      bidderId: collector.id,
      bidderName: collector.name,
      paddle: collector.paddle,
      amount,
      mode,
    });
    setLots((prev) => prev.map((l) => (l.id === res.lot.id ? res.lot : l)));
    pushToast({
      tone: res.callerWonLead ? 'success' : 'alert',
      title: res.callerWonLead ? `Bid Confirmed · ${res.lot.lotNumber}` : `Outbid by Proxy · ${res.lot.lotNumber}`,
      detail: res.statusMessage,
      lotId: res.lot.id,
    });
  }

  async function handleQuickBid(lot: Lot) {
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

  async function handleBuyNow(lotId: string) {
    const res = await executeBuyNow(lotId, {
      bidderId: collector.id,
      bidderName: collector.name,
      paddle: collector.paddle,
    });
    setLots((prev) => prev.map((l) => (l.id === res.lot.id ? res.lot : l)));
    pushToast({
      tone: 'success',
      title: `Acquired · ${res.lot.lotNumber}`,
      detail: res.statusMessage,
      lotId: res.lot.id,
    });
  }

  async function handleToggleWatch(lotId: string) {
    try {
      const res = await toggleWatchLot(lotId, collector.id);
      setLots((prev) => prev.map((l) => (l.id === res.lot.id ? res.lot : l)));
    } catch (err) {
      console.error(err);
    }
  }

  async function handleSimulateRival(lotId: string) {
    const res = await simulateRivalBid(lotId, collector.id);
    setLots((prev) => prev.map((l) => (l.id === res.lot.id ? res.lot : l)));
  }

  async function handleSendChat(lotId: string, text: string) {
    const res = await postRoomChat(lotId, {
      senderId: collector.id,
      senderName: collector.name,
      paddle: collector.paddle,
      text,
    });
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
    const res = await sendHypeReaction(lotId, {
      reaction,
      paddle: collector.paddle,
      senderName: collector.name,
    });
    setLots((prev) =>
      prev.map((l) => (l.id === lotId ? { ...l, reactions: res.reactions } : l))
    );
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
        title: res.liveFloorEnabled ? 'Live Floor Room Active' : 'Live Floor Room Paused',
        detail: res.liveFloorEnabled
          ? 'International rival collectors will now actively bid on live lots.'
          : 'Automatic rival floor bidding paused.',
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
      title: 'Demo Catalogue Restored',
      detail: 'All 8 curated 1-of-1 lots and live countdown timers have been reset.',
    });
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header
        activeView={activeView}
        onChangeView={setActiveView}
        collector={collector}
        onOpenProfile={() => setShowProfile(true)}
        onOpenConsign={() => setShowConsign(true)}
        liveFloorEnabled={liveFloorEnabled}
        onToggleLiveFloor={handleToggleLiveFloor}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'warehouse' ? 'daylight' : 'warehouse'))}
        activity={activity}
        onOpenLotById={(id) => setActiveLotId(id)}
        watchCount={watchCount}
        outbidCount={outbidCount}
        activeBidCount={activeBidCount}
      />

      <main className="page-container" style={{ flex: 1, width: '100%' }}>
        {loading ? (
          <div className="empty-card">
            <h3>LOADING THE FLOOR…</h3>
            <p>Syncing live 1-of-1 drops and real-time bids.</p>
          </div>
        ) : activeView === 'catalogue' ? (
          <>
            {heroLot && selectedCategory === 'All' && statusFilter === 'all' && !searchQuery.trim() && (
              <HeroSpotlight
                lot={heroLot}
                now={now}
                collectorId={collector.id}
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
                    collectorId={collector.id}
                    onOpen={(l) => setActiveLotId(l.id)}
                    onToggleWatch={handleToggleWatch}
                  />
                ))}
              </div>
            )}
          </>
        ) : (
          <CollectorDashboard
            mode={activeView}
            lots={lots}
            now={now}
            collector={collector}
            onOpenLot={(l) => setActiveLotId(l.id)}
            onToggleWatch={handleToggleWatch}
            onOpenConsign={() => setShowConsign(true)}
            onOpenCertificate={(l) => setCertificateLot(l)}
            onBrowseCatalogue={() => setActiveView('catalogue')}
          />
        )}
      </main>

      <Footer />

      {/* Live Bidding Room Modal */}
      {activeLot && (
        <LotRoomModal
          lot={activeLot}
          now={now}
          collector={collector}
          onClose={() => setActiveLotId(null)}
          onSubmitBid={handleSubmitBid}
          onBuyNow={handleBuyNow}
          onToggleWatch={handleToggleWatch}
          onSimulateRival={handleSimulateRival}
          onSendChat={handleSendChat}
          onSendReaction={handleSendReaction}
          onOpenCertificate={(l) => setCertificateLot(l)}
        />
      )}

      {/* Consign a Piece Modal */}
      {showConsign && (
        <ConsignModal
          categories={categories}
          collector={collector}
          onClose={() => setShowConsign(false)}
          onSubmit={handleConsignSubmit}
        />
      )}

      {/* Collector Paddle Profile Modal */}
      {showProfile && (
        <ProfileModal
          collector={collector}
          presets={COLLECTOR_PRESETS}
          onSave={handleSaveCollector}
          onResetDemo={handleResetDemo}
          onClose={() => setShowProfile(false)}
        />
      )}

      {/* Digital Certificate of Provenance */}
      {certificateLot && (
        <CertificateModal lot={certificateLot} onClose={() => setCertificateLot(null)} />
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
              <div style={{ fontWeight: 600, fontSize: 13 }}>{t.title}</div>
              <div style={{ fontSize: 12, color: '#cfc6b8', marginTop: 2 }}>{t.detail}</div>
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              style={{ background: 'none', border: 'none', color: '#9c9286', padding: 2 }}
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
