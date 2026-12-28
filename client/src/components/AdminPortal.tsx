import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  ExternalLink,
  Eye,
  EyeOff,
  Gavel,
  Inbox,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Package,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings,
  Shield,
  Star,
  Trash2,
  Truck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  adminAdvanceOrderStage,
  adminConfirmCryptoOrder,
  adminDeleteLot,
  adminDeleteSubscriber,
  adminOfferRunnerUp,
  adminRelistUnpaidOrder,
  adminReplySupportThread,
  adminSendBroadcast,
  adminSettleLot,
  adminUpdateLot,
  adminUpdateSettings,
  adminUpdateSupportThread,
  adminUpdateUser,
  fetchAdminOverview,
  loginAccount,
} from '../api';
import type {
  ActivityItem,
  AdminOverview,
  DeliveryStage,
  OrderRecord,
  PaymentConfig,
  SupportThread,
  UserAccount,
} from '../types';
import { formatCountdown, formatCurrency, formatRelativeTime } from '../utils/format';

interface AdminPortalProps {
  user: UserAccount | null;
  activity: ActivityItem[];
  liveFloorEnabled: boolean;
  paymentConfig: PaymentConfig;
  now: number;
  onAuthenticated: (u: UserAccount) => Promise<void>;
  onLogout: () => Promise<void>;
  onToggleLiveFloor: () => Promise<void>;
  onResetDemo: () => Promise<void>;
  onBackToFloor: () => void;
  onOpenDrop: (lotId: string) => void;
  onOpenOrderTracking: (order: OrderRecord) => void;
  onCatalogueMutated: () => Promise<void>;
}

type AdminSection = 'overview' | 'orders' | 'listings' | 'users' | 'broadcasts' | 'inbox' | 'settings';

export function AdminPortal({
  user,
  activity,
  liveFloorEnabled,
  paymentConfig,
  now,
  onAuthenticated,
  onLogout,
  onToggleLiveFloor,
  onResetDemo,
  onBackToFloor,
  onOpenDrop,
  onOpenOrderTracking,
  onCatalogueMutated,
}: AdminPortalProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin Login Gate state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  // Filters
  const [listingQuery, setListingQuery] = useState('');
  const [listingStatus, setListingStatus] = useState<'all' | 'live' | 'sold' | 'unsold'>('all');
  const [orderFilter, setOrderFilter] = useState<'all' | 'action_needed' | 'delivered'>('all');
  const [userQuery, setUserQuery] = useState('');

  // Custom dispatch tracking inputs per order
  const [dispatchInputs, setDispatchInputs] = useState<Record<string, { carrier: string; tracking: string }>>({});

  // Settings form state
  const [commissionPct, setCommissionPct] = useState('10');
  const [hubAddress, setHubAddress] = useState(paymentConfig.hubAddress);
  const [ngnRate, setNgnRate] = useState(String(paymentConfig.ngnRate));
  const [gbpRate, setGbpRate] = useState(String(paymentConfig.gbpRate || 0.79));
  const [eurRate, setEurRate] = useState(String(paymentConfig.eurRate || 0.92));
  const [paymentWindowHours, setPaymentWindowHours] = useState('24');
  const [walletEvm, setWalletEvm] = useState(paymentConfig.cryptoWallets?.evm || '');
  const [walletTrc20, setWalletTrc20] = useState(paymentConfig.cryptoWallets?.trc20 || '');
  const [walletBtc, setWalletBtc] = useState(paymentConfig.cryptoWallets?.btc || '');

  // Marketing Broadcast state
  const [bcSubject, setBcSubject] = useState('');
  const [bcHeadline, setBcHeadline] = useState('');
  const [bcMessage, setBcMessage] = useState('');
  const [bcLotId, setBcLotId] = useState('');

  // Support Inbox state
  const [inboxFilter, setInboxFilter] = useState<'open' | 'resolved' | 'all'>('open');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');

  const isAdmin = user?.role === 'admin';

  const load = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const res = await fetchAdminOverview();
      setData(res);
      if (res.settings) {
        setCommissionPct(String(res.settings.commissionPercent));
        setHubAddress(res.settings.hubAddress);
        setNgnRate(String(res.settings.ngnRate));
        if (res.settings.gbpRate) setGbpRate(String(res.settings.gbpRate));
        if (res.settings.eurRate) setEurRate(String(res.settings.eurRate));
        if (res.settings.paymentWindowHours) {
          setPaymentWindowHours(String(res.settings.paymentWindowHours));
        }
        if (res.settings.cryptoWallets) {
          setWalletEvm(res.settings.cryptoWallets.evm || '');
          setWalletTrc20(res.settings.cryptoWallets.trc20 || '');
          setWalletBtc(res.settings.cryptoWallets.btc || '');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredLots = useMemo(() => {
    if (!data) return [];
    let list = data.lots;
    if (listingStatus !== 'all') list = list.filter((l) => l.status === listingStatus);
    if (listingQuery.trim()) {
      const q = listingQuery.toLowerCase();
      list = list.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.lotNumber.toLowerCase().includes(q) ||
          l.creator.toLowerCase().includes(q)
      );
    }
    return list;
  }, [data, listingStatus, listingQuery]);

  const filteredOrders = useMemo(() => {
    if (!data) return [];
    if (orderFilter === 'action_needed') {
      return data.orders.filter((o) => o.status === 'paid' && o.deliveryStage !== 'delivered');
    }
    if (orderFilter === 'delivered') {
      return data.orders.filter((o) => o.deliveryStage === 'delivered');
    }
    return data.orders;
  }, [data, orderFilter]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    if (!userQuery.trim()) return data.users;
    const q = userQuery.toLowerCase();
    return data.users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.paddle.toLowerCase().includes(q) ||
        u.city.toLowerCase().includes(q)
    );
  }, [data, userQuery]);

  const actionQueueCount = data
    ? data.orders.filter((o) => o.status === 'paid' && o.deliveryStage !== 'delivered').length
    : 0;

  const openInboxCount = data
    ? (data.supportThreads || []).filter((t) => t.status === 'open').length
    : 0;

  const activeSubscribersCount = data
    ? (data.subscribers || []).filter((s) => s.subscribed).length
    : 0;

  const filteredThreads = useMemo(() => {
    const list = data?.supportThreads || [];
    if (inboxFilter === 'all') return list;
    return list.filter((t) => t.status === inboxFilter);
  }, [data, inboxFilter]);

  const activeThread: SupportThread | null = useMemo(() => {
    const list = data?.supportThreads || [];
    if (activeThreadId) return list.find((t) => t.id === activeThreadId) || filteredThreads[0] || null;
    return filteredThreads[0] || null;
  }, [data, activeThreadId, filteredThreads]);

  function flashNotice(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 3500);
  }

  async function handleAdminSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setAuthLoading(true);
    try {
      const res = await loginAccount({ email: loginEmail, password: loginPassword });
      if (res.user.role !== 'admin') {
        setError('This account does not have Admin permissions.');
        return;
      }
      await onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  }

  // ---- Admin Gate when not signed in as Admin ----
  if (!isAdmin) {
    return (
      <div className="admin-gate-wrap">
        <div className="admin-gate-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <span className="eyebrow">
              <Lock size={12} />
              <span>OCTION™ ADMIN PORTAL</span>
            </span>
            <button type="button" className="btn-secondary" style={{ padding: '5px 10px', fontSize: 11 }} onClick={onBackToFloor}>
              <ArrowLeft size={12} />
              <span>Floor</span>
            </button>
          </div>

          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, textTransform: 'uppercase', margin: '0 0 6px' }}>
            Admin Sign In
          </h1>
          <p style={{ margin: '0 0 20px', fontSize: 13, color: 'var(--ink-muted)' }}>
            {user
              ? `Signed in as ${user.name} (${user.role}). Switch to an administrator account to manage Oction listings, Hub deliveries, payouts, and users.`
              : 'Sign in with an administrator account to access Oction Hub logistics, revenue metrics, listings, and user moderation.'}
          </p>

          <form onSubmit={handleAdminSignIn} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="field">
              <label htmlFor="adm-email">Admin Email</label>
              <input
                id="adm-email"
                type="email"
                required
                placeholder="you@oction.club"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="adm-pass">Password</label>
              <div className="password-input-wrap">
                <input
                  id="adm-pass"
                  type={showAdminPassword ? 'text' : 'password'}
                  required
                  placeholder="Enter admin password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="password-eye-btn"
                  onClick={() => setShowAdminPassword((s) => !s)}
                  aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                >
                  {showAdminPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {error && <div className="banner-notice live">{error}</div>}

            <button type="submit" className="btn-primary" disabled={authLoading} style={{ width: '100%' }}>
              <Shield size={14} />
              <span>{authLoading ? 'Verifying…' : 'Enter Admin Portal'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ---- Admin Actions ----
  async function handleAdvanceStage(order: OrderRecord, stage: DeliveryStage) {
    setBusyId(order.id);
    setError(null);
    try {
      const custom = dispatchInputs[order.id];
      await adminAdvanceOrderStage(order.id, {
        stage,
        carrier: custom?.carrier || undefined,
        trackingNumber: custom?.tracking || undefined,
      });
      await load();
      await onCatalogueMutated();
      flashNotice(`Updated ${order.lotNumber} → ${stage.replace(/_/g, ' ').toUpperCase()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stage update failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSettleLot(lotId: string) {
    setBusyId(lotId);
    setError(null);
    try {
      await adminSettleLot(lotId);
      await load();
      await onCatalogueMutated();
      flashNotice('Auction hammered and winner settled.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to end auction.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleExtendLot(lotId: string) {
    setBusyId(lotId);
    try {
      await adminUpdateLot(lotId, { extendHours: 24 });
      await load();
      await onCatalogueMutated();
      flashNotice('Extended auction timer by +24 hours.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleFeatured(lotId: string, currentlyFeatured: boolean) {
    setBusyId(lotId);
    try {
      await adminUpdateLot(lotId, { featured: !currentlyFeatured });
      await load();
      await onCatalogueMutated();
      flashNotice(currentlyFeatured ? 'Removed Headliner status.' : 'Set as Headliner drop.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteLot(lotId: string, lotNumber: string) {
    setBusyId(lotId);
    try {
      await adminDeleteLot(lotId);
      await load();
      await onCatalogueMutated();
      flashNotice(`Removed ${lotNumber} from the floor.`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleUserRole(userId: string, role: 'collector' | 'creator' | 'admin') {
    setBusyId(userId);
    setError(null);
    try {
      await adminUpdateUser(userId, { role });
      await load();
      flashNotice(`Updated user role to ${role.toUpperCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleSuspend(target: UserAccount) {
    setBusyId(target.id);
    setError(null);
    try {
      await adminUpdateUser(target.id, { suspended: !target.suspended });
      await load();
      flashNotice(target.suspended ? `Restored ${target.name}.` : `Suspended ${target.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update account status.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleVerified(target: UserAccount) {
    setBusyId(target.id);
    setError(null);
    try {
      await adminUpdateUser(target.id, { verifiedCreator: !target.verifiedCreator });
      await load();
      flashNotice(
        target.verifiedCreator
          ? `Removed Verified Creator badge from ${target.name}.`
          : `Verified ${target.name} as an Oction Creator.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update verification.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRelistUnpaid(order: OrderRecord) {
    setBusyId(order.id);
    setError(null);
    try {
      await adminRelistUnpaidOrder(order.id);
      await load();
      await onCatalogueMutated();
      flashNotice(`Cancelled unpaid order & relisted ${order.lotNumber} for +24h.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to relist unpaid drop.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleOfferRunnerUp(order: OrderRecord) {
    setBusyId(order.id);
    setError(null);
    try {
      const res = await adminOfferRunnerUp(order.id);
      await load();
      await onCatalogueMutated();
      flashNotice(`Reassigned ${order.lotNumber} to runner-up ${res.newOrder.buyerName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to offer drop to runner-up.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmCrypto(order: OrderRecord) {
    setBusyId(order.id);
    setError(null);
    try {
      await adminConfirmCryptoOrder(order.id);
      await load();
      await onCatalogueMutated();
      flashNotice(`Confirmed on-chain crypto payment for ${order.lotNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm crypto payment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusyId('settings');
    setError(null);
    try {
      await adminUpdateSettings({
        commissionPercent: Number(commissionPct),
        hubAddress,
        ngnRate: Number(ngnRate),
        gbpRate: Number(gbpRate),
        eurRate: Number(eurRate),
        paymentWindowHours: Number(paymentWindowHours),
        cryptoWallets: {
          evm: walletEvm.trim(),
          trc20: walletTrc20.trim(),
          btc: walletBtc.trim(),
        },
      });
      await load();
      flashNotice('Platform settings & crypto wallets saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendBroadcast(testOnly: boolean) {
    setBusyId(testOnly ? 'bc-test' : 'bc-send');
    setError(null);
    try {
      const res = await adminSendBroadcast({
        subject: bcSubject.trim(),
        headline: bcHeadline.trim() || undefined,
        message: bcMessage.trim(),
        lotId: bcLotId || null,
        testOnly,
      });
      await load();
      if (testOnly) {
        flashNotice(`Test broadcast dispatched to ${user?.email} (${res.emailLive ? 'Resend Live' : 'Logged'}).`);
      } else {
        setBcSubject('');
        setBcHeadline('');
        setBcMessage('');
        setBcLotId('');
        flashNotice(`Drop broadcast sent to ${res.broadcast.sentCount}/${res.broadcast.recipientCount} opted-in subscribers.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Broadcast failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteSubscriber(subId: string) {
    setBusyId(subId);
    setError(null);
    try {
      await adminDeleteSubscriber(subId);
      await load();
      flashNotice('Subscriber removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove subscriber.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleInboxReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThread || !replyDraft.trim()) return;
    setBusyId('inbox-reply');
    setError(null);
    try {
      await adminReplySupportThread(activeThread.id, replyDraft.trim());
      setReplyDraft('');
      await load();
      flashNotice(`Reply emailed to ${activeThread.fromEmail}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send reply.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleThreadStatus(thread: SupportThread) {
    setBusyId(thread.id);
    setError(null);
    try {
      const next = thread.status === 'open' ? 'resolved' : 'open';
      await adminUpdateSupportThread(thread.id, next);
      await load();
      flashNotice(`Ticket ${thread.id} marked ${next}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ticket.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-shell">
      {/* Left Sidebar */}
      <aside className="admin-sidebar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
            <span className="brand-wordmark" style={{ fontSize: 20 }}>OCTION™</span>
            <span className="status-pill neutral">ADMIN</span>
          </div>
          <div className="brand-sub">OPERATIONS & HUB PORTAL</div>
        </div>

        <nav className="admin-nav" aria-label="Admin Portal sections">
          <button
            type="button"
            className={`admin-nav-btn ${section === 'overview' ? 'active' : ''}`}
            onClick={() => setSection('overview')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <LayoutDashboard size={15} />
              Overview
            </span>
          </button>

          <button
            type="button"
            className={`admin-nav-btn ${section === 'orders' ? 'active' : ''}`}
            onClick={() => setSection('orders')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Truck size={15} />
              Orders & Hub
            </span>
            {actionQueueCount > 0 && <span className="nav-badge alert">{actionQueueCount}</span>}
          </button>

          <button
            type="button"
            className={`admin-nav-btn ${section === 'listings' ? 'active' : ''}`}
            onClick={() => setSection('listings')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Package size={15} />
              Listings
            </span>
            <span className="nav-badge">{data?.lots.length ?? 0}</span>
          </button>

          <button
            type="button"
            className={`admin-nav-btn ${section === 'users' ? 'active' : ''}`}
            onClick={() => setSection('users')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Users size={15} />
              Users
            </span>
            <span className="nav-badge">{data?.users.length ?? 0}</span>
          </button>

          <button
            type="button"
            className={`admin-nav-btn ${section === 'broadcasts' ? 'active' : ''}`}
            onClick={() => setSection('broadcasts')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Megaphone size={15} />
              Broadcasts
            </span>
            <span className="nav-badge">{activeSubscribersCount}</span>
          </button>

          <button
            type="button"
            className={`admin-nav-btn ${section === 'inbox' ? 'active' : ''}`}
            onClick={() => setSection('inbox')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Inbox size={15} />
              Support Inbox
            </span>
            {openInboxCount > 0 && <span className="nav-badge alert">{openInboxCount}</span>}
          </button>

          <button
            type="button"
            className={`admin-nav-btn ${section === 'settings' ? 'active' : ''}`}
            onClick={() => setSection('settings')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Settings size={15} />
              Settings
            </span>
          </button>
        </nav>

        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
          <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            <strong style={{ color: 'var(--ink)' }}>{user.name}</strong> · {user.paddle}
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>{user.email}</div>
          </div>

          <button type="button" className="btn-secondary" style={{ width: '100%' }} onClick={onBackToFloor}>
            <ArrowLeft size={13} />
            <span>Back to Live Floor</span>
          </button>

          <button type="button" className="btn-secondary" style={{ width: '100%' }} onClick={onLogout}>
            <LogOut size={13} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="admin-main">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 22 }}>
          <div>
            <h1 className="section-heading" style={{ fontSize: 26 }}>
              {section === 'overview' && 'Platform Overview'}
              {section === 'orders' && 'Orders, Hub Inspection & Payouts'}
              {section === 'listings' && 'Listings & Auction Control'}
              {section === 'users' && 'User & Role Management'}
              {section === 'broadcasts' && 'Drop Broadcasts & Subscribers'}
              {section === 'inbox' && 'Support Concierge Inbox'}
              {section === 'settings' && 'Platform Settings & Fees'}
            </h1>
            <p className="section-sub">
              OCTION™ CONTROL CENTER · 10% COMMISSION · PLATFORM-CONTROLLED HUB LOGISTICS
            </p>
          </div>

          <button type="button" className="btn-secondary" onClick={load}>
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>
        </div>

        {notice && (
          <div className="banner-notice emerald" style={{ marginBottom: 18 }}>
            <CheckCircle2 size={16} />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="banner-notice live" style={{ marginBottom: 18 }}>
            <span>{error}</span>
          </div>
        )}

        {loading || !data ? (
          <div className="empty-card">
            <h3>Loading Admin Portal…</h3>
          </div>
        ) : (
          <>
            {/* ---- 1. OVERVIEW ---- */}
            {section === 'overview' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                <div className="kpi-grid">
                  <div className="kpi-card">
                    <div className="metric-label">Platform Revenue (10% + Handling)</div>
                    <div className="metric-value" style={{ color: 'var(--emerald)' }}>
                      {formatCurrency(data.stats.platformRevenue)}
                    </div>
                    <div className="metric-sub">Paid GMV: {formatCurrency(data.stats.totalGmv)}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="metric-label">Seller Payouts Held</div>
                    <div className="metric-value">{formatCurrency(data.stats.pendingPayouts)}</div>
                    <div className="metric-sub">90% released upon delivery</div>
                  </div>
                  <div className="kpi-card">
                    <div className="metric-label">Seller Payouts Released</div>
                    <div className="metric-value">{formatCurrency(data.stats.releasedPayouts)}</div>
                    <div className="metric-sub">Completed Hub deliveries</div>
                  </div>
                  <div className="kpi-card">
                    <div className="metric-label">Floor Activity</div>
                    <div className="metric-value">{data.stats.activeLots} Live / {data.stats.soldLots} Sold</div>
                    <div className="metric-sub">
                      {data.stats.totalUsers} users · {data.stats.totalBids ?? 0} total bids
                    </div>
                  </div>
                </div>

                {/* Hub Action Queue */}
                <div className="admin-panel-card">
                  <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="metric-label" style={{ margin: 0 }}>HUB ACTION QUEUE ({actionQueueCount})</span>
                    <button type="button" className="btn-secondary" style={{ padding: '5px 10px', fontSize: 11 }} onClick={() => setSection('orders')}>
                      Manage All Orders
                    </button>
                  </div>
                  {actionQueueCount === 0 ? (
                    <div style={{ padding: 24, fontSize: 13, color: 'var(--ink-muted)' }}>
                      No paid orders currently waiting at the Oction Hub.
                    </div>
                  ) : (
                    <div className="admin-table-wrap">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Order / Drop</th>
                            <th>Buyer / Seller</th>
                            <th>Stage</th>
                            <th>Oction Rev</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.orders
                            .filter((o) => o.status === 'paid' && o.deliveryStage !== 'delivered')
                            .map((ord) => (
                              <tr key={ord.id}>
                                <td>
                                  <strong>{ord.lotNumber}</strong> · {ord.lotTitle}
                                </td>
                                <td style={{ color: 'var(--ink-muted)' }}>
                                  {ord.buyerName} ← {ord.sellerName}
                                </td>
                                <td>
                                  <span className="status-pill amber">{ord.deliveryStage.replace(/_/g, ' ')}</span>
                                </td>
                                <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                                  {formatCurrency(ord.platformRevenueUsd)}
                                </td>
                                <td>
                                  <button type="button" className="btn-primary" style={{ padding: '6px 11px', fontSize: 11 }} onClick={() => setSection('orders')}>
                                    Process Hub
                                  </button>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Recent Floor Activity */}
                <div className="admin-panel-card">
                  <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
                    <span className="metric-label" style={{ margin: 0 }}>RECENT FLOOR EVENTS</span>
                  </div>
                  <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {activity.slice(0, 8).map((a) => (
                      <div key={a.id} className="ledger-row">
                        <span style={{ fontSize: 13 }}>{a.message}</span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-subtle)', flexShrink: 0 }}>
                          {formatRelativeTime(a.timestamp, now)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ---- 2. ORDERS & HUB ---- */}
            {section === 'orders' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(['all', 'action_needed', 'delivered'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`chip ${orderFilter === f ? 'active' : ''}`}
                      onClick={() => setOrderFilter(f)}
                    >
                      {f === 'all' ? `All Orders (${data.orders.length})` : f === 'action_needed' ? `Needs Hub Action (${actionQueueCount})` : 'Delivered & Paid Out'}
                    </button>
                  ))}
                </div>

                {filteredOrders.length === 0 ? (
                  <div className="empty-card">
                    <h3>No Orders in This View</h3>
                    <p>Hammer a live listing from the Listings section and complete Paystack checkout to process an order through the Hub.</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {filteredOrders.map((ord) => {
                      const disp = dispatchInputs[ord.id] || { carrier: ord.carrier || 'DHL Express', tracking: '' };
                      return (
                        <div key={ord.id} className="admin-panel-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                            <div>
                              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                                <span className="lot-number-tag">{ord.lotNumber}</span>
                                <span className={`status-pill ${ord.status === 'paid' ? 'emerald' : ord.status === 'cancelled' ? 'live' : 'amber'}`}>
                                  {ord.deliveryStage.replace(/_/g, ' ')}
                                </span>
                                <span className="status-pill neutral">PAYOUT: {ord.payoutStatus}</span>
                                {ord.status === 'crypto_pending' && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', width: '100%' }}>
                                <div style={{ flex: 1, minWidth: 220, background: 'var(--amber-soft)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '8px 10px', fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>
                                  <strong>CRYPTO TX:</strong> {ord.cryptoPayment?.amount} ({ord.cryptoPayment?.network}) · Hash: {ord.cryptoPayment?.txHash}
                                </div>
                                <button
                                  type="button"
                                  className="btn-primary"
                                  disabled={busyId === ord.id}
                                  onClick={() => handleConfirmCrypto(ord)}
                                >
                                  <CheckCircle2 size={14} />
                                  <span>Confirm On-Chain Crypto Receipt</span>
                                </button>
                              </div>
                            )}

                            {ord.status === 'pending_payment' && (
                                  <span
                                    className={`status-pill ${
                                      (ord.paymentDeadlineAt || ord.createdAt + 86400000) - now <= 0 ? 'live' : 'neutral'
                                    }`}
                                  >
                                    <Clock size={11} />
                                    <span>
                                      {(ord.paymentDeadlineAt || ord.createdAt + 86400000) - now <= 0
                                        ? 'PAYMENT OVERDUE'
                                        : `DUE IN ${formatCountdown(ord.paymentDeadlineAt || ord.createdAt + 86400000, now).text}`}
                                    </span>
                                  </span>
                                )}
                              </div>
                              <div style={{ fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 700, textTransform: 'uppercase' }}>
                                {ord.lotTitle}
                              </div>
                              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                                Order {ord.id} · Buyer {ord.buyerName} ({ord.buyerPaddle}) · Seller {ord.sellerName}
                                {ord.verifiedVia && ` · Verified via ${ord.verifiedVia.toUpperCase()}`}
                              </div>
                            </div>

                            <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                              <div>Hammer: <strong>{formatCurrency(ord.subtotalUsd)}</strong></div>
                              <div style={{ color: 'var(--emerald)' }}>Oction Rev (10% + Handling): <strong>{formatCurrency(ord.platformRevenueUsd)}</strong></div>
                              <div style={{ color: 'var(--ink-muted)' }}>Seller Net (90%): {formatCurrency(ord.sellerPayoutUsd)}</div>
                            </div>
                          </div>

                          {/* Buyer Shipping + Seller Payout Details Grid */}
                          <div className="form-grid-2">
                            {ord.shippingAddress ? (
                              <div style={{ background: 'var(--surface-alt)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '10px 12px', fontSize: 12.5 }}>
                                <div className="metric-label" style={{ marginBottom: 3 }}>SHIP-TO BUYER ADDRESS</div>
                                <div>
                                  <strong>{ord.shippingAddress.fullName}</strong>
                                  {ord.shippingAddress.phone ? ` · ${ord.shippingAddress.phone}` : ''}
                                </div>
                                <div style={{ color: 'var(--ink-muted)', marginTop: 2 }}>
                                  {[
                                    ord.shippingAddress.line1,
                                    ord.shippingAddress.line2,
                                    ord.shippingAddress.city,
                                    ord.shippingAddress.state,
                                    ord.shippingAddress.postalCode,
                                    ord.shippingAddress.country,
                                  ]
                                    .filter(Boolean)
                                    .join(', ')}
                                </div>
                                {ord.shippingAddress.deliveryNotes && (
                                  <div style={{ fontSize: 11.5, color: 'var(--ink-subtle)', marginTop: 3 }}>
                                    Courier note: {ord.shippingAddress.deliveryNotes}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div style={{ background: 'var(--surface-alt)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '10px 12px', fontSize: 12, color: 'var(--ink-subtle)', fontFamily: 'var(--font-mono)' }}>
                                Shipping address will be saved once buyer completes Paystack checkout.
                              </div>
                            )}

                            <div style={{ background: 'var(--surface-alt)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '10px 12px', fontSize: 12.5 }}>
                              <div className="metric-label" style={{ marginBottom: 3, display: 'flex', alignItems: 'center', gap: 5 }}>
                                <Building2 size={11} />
                                <span>SELLER PAYOUT BANK (90% NET)</span>
                              </div>
                              {ord.sellerPayoutDetails?.accountNumber ? (
                                <>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                    <strong>
                                      {ord.sellerPayoutDetails.bankName} ({ord.sellerPayoutDetails.currency})
                                    </strong>
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      style={{ padding: '2px 8px', fontSize: 10.5 }}
                                      onClick={() => {
                                        navigator.clipboard?.writeText(ord.sellerPayoutDetails!.accountNumber);
                                        flashNotice('Copied seller account number.');
                                      }}
                                    >
                                      <Copy size={11} />
                                      <span>Copy Acct</span>
                                    </button>
                                  </div>
                                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink)', marginTop: 2 }}>
                                    {ord.sellerPayoutDetails.accountNumber} · {ord.sellerPayoutDetails.accountName}
                                  </div>
                                </>
                              ) : (
                                <div style={{ fontSize: 12, color: 'var(--ink-subtle)', fontFamily: 'var(--font-mono)' }}>
                                  Seller has not saved bank payout details yet.
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Custom carrier/tracking input when inspecting at Hub */}
                          {ord.deliveryStage === 'hub_inspecting' && (
                            <div className="form-grid-2" style={{ background: 'var(--surface-alt)', padding: 12, borderRadius: 'var(--radius-sm)' }}>
                              <div className="field">
                                <label>Carrier</label>
                                <input
                                  value={disp.carrier}
                                  onChange={(e) =>
                                    setDispatchInputs((prev) => ({
                                      ...prev,
                                      [ord.id]: { ...disp, carrier: e.target.value },
                                    }))
                                  }
                                />
                              </div>
                              <div className="field">
                                <label>Outbound Tracking # (optional — auto-generates)</label>
                                <input
                                  placeholder="e.g. DHL-9940281"
                                  value={disp.tracking}
                                  onChange={(e) =>
                                    setDispatchInputs((prev) => ({
                                      ...prev,
                                      [ord.id]: { ...disp, tracking: e.target.value },
                                    }))
                                  }
                                />
                              </div>
                            </div>
                          )}

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                            <button type="button" className="btn-secondary" onClick={() => onOpenOrderTracking(ord)}>
                              Tracking & Delivery Chat ({(ord.messages || []).length})
                            </button>

                            {ord.status === 'crypto_pending' && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', width: '100%' }}>
                                <div style={{ flex: 1, minWidth: 220, background: 'var(--amber-soft)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '8px 10px', fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>
                                  <strong>CRYPTO TX:</strong> {ord.cryptoPayment?.amount} ({ord.cryptoPayment?.network}) · Hash: {ord.cryptoPayment?.txHash}
                                </div>
                                <button
                                  type="button"
                                  className="btn-primary"
                                  disabled={busyId === ord.id}
                                  onClick={() => handleConfirmCrypto(ord)}
                                >
                                  <CheckCircle2 size={14} />
                                  <span>Confirm On-Chain Crypto Receipt</span>
                                </button>
                              </div>
                            )}

                            {ord.status === 'pending_payment' && (
                              <>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  disabled={busyId === ord.id}
                                  onClick={() => handleOfferRunnerUp(ord)}
                                >
                                  <UserPlus size={14} />
                                  <span>Offer to Runner-Up</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ color: 'var(--live)' }}
                                  disabled={busyId === ord.id}
                                  onClick={() => handleRelistUnpaid(ord)}
                                >
                                  <RotateCcw size={14} />
                                  <span>Cancel & Relist (+24h)</span>
                                </button>
                              </>
                            )}

                            {ord.status === 'paid' && (ord.deliveryStage === 'paid' || ord.deliveryStage === 'seller_shipped_to_hub') && (
                              <button
                                type="button"
                                className="btn-primary"
                                disabled={busyId === ord.id}
                                onClick={() => handleAdvanceStage(ord, 'hub_inspecting')}
                              >
                                <CheckCircle2 size={14} />
                                <span>Confirm Hub Receipt & Inspect</span>
                              </button>
                            )}

                            {ord.deliveryStage === 'hub_inspecting' && (
                              <button
                                type="button"
                                className="btn-primary"
                                disabled={busyId === ord.id}
                                onClick={() => handleAdvanceStage(ord, 'shipped_to_buyer')}
                              >
                                <Truck size={14} />
                                <span>Generate Label & Ship to Buyer</span>
                              </button>
                            )}

                            {ord.deliveryStage === 'shipped_to_buyer' && (
                              <button
                                type="button"
                                className="btn-primary"
                                disabled={busyId === ord.id}
                                onClick={() => handleAdvanceStage(ord, 'delivered')}
                              >
                                <DollarSign size={14} />
                                <span>Mark Delivered & Release 90% Payout</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ---- 3. LISTINGS ---- */}
            {section === 'listings' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {(['all', 'live', 'sold', 'unsold'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        className={`chip ${listingStatus === st ? 'active' : ''}`}
                        onClick={() => setListingStatus(st)}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  <div className="search-box">
                    <Search size={14} />
                    <input
                      type="search"
                      placeholder="Filter drop, title, artist…"
                      value={listingQuery}
                      onChange={(e) => setListingQuery(e.target.value)}
                    />
                  </div>
                </div>

                <div className="admin-panel-card">
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Piece</th>
                          <th>Status</th>
                          <th>Bid / Bids</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredLots.map((lot) => (
                          <tr key={lot.id}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                <img
                                  src={lot.imageUrl}
                                  alt={lot.title}
                                  style={{ width: 42, height: 54, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--border)' }}
                                />
                                <div>
                                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-subtle)' }}>
                                    {lot.lotNumber} · {lot.category}
                                  </div>
                                  <div style={{ fontWeight: 700 }}>{lot.title}</div>
                                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{lot.creator}</div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className={`status-pill ${lot.status === 'live' ? 'emerald' : lot.status === 'sold' ? 'amber' : 'neutral'}`}>
                                {lot.status}
                              </span>
                            </td>
                            <td style={{ fontFamily: 'var(--font-mono)' }}>
                              <strong>{formatCurrency(lot.currentBid)}</strong>
                              <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{lot.bidCount} bids</div>
                            </td>
                            <td>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                {lot.status === 'live' && (
                                  <button
                                    type="button"
                                    className="btn-primary"
                                    style={{ padding: '5px 9px', fontSize: 11 }}
                                    disabled={busyId === lot.id}
                                    onClick={() => handleSettleLot(lot.id)}
                                  >
                                    <Gavel size={12} />
                                    <span>Hammer</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ padding: '5px 9px', fontSize: 11 }}
                                  disabled={busyId === lot.id}
                                  onClick={() => handleExtendLot(lot.id)}
                                >
                                  <Clock size={12} />
                                  <span>+24h</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ padding: '5px 9px', fontSize: 11 }}
                                  disabled={busyId === lot.id}
                                  onClick={() => handleToggleFeatured(lot.id, lot.featured)}
                                >
                                  <Star size={12} fill={lot.featured ? 'currentColor' : 'none'} />
                                  <span>{lot.featured ? 'Headliner' : 'Feature'}</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ padding: '5px 9px', fontSize: 11 }}
                                  onClick={() => onOpenDrop(lot.id)}
                                  title="Open drop room"
                                >
                                  <ExternalLink size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ padding: '5px 9px', fontSize: 11, color: 'var(--live)' }}
                                  disabled={busyId === lot.id}
                                  onClick={() => handleDeleteLot(lot.id, lot.lotNumber)}
                                  title="Delete listing"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ---- 4. USERS ---- */}
            {section === 'users' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="search-box">
                  <Search size={14} />
                  <input
                    type="search"
                    placeholder="Search handle, email, tag, city…"
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                  />
                </div>

                <div className="admin-panel-card">
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Tag & Handle</th>
                          <th>Email</th>
                          <th>City</th>
                          <th>Role</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredUsers.map((u) => {
                          const isSelf = u.id === user.id;
                          return (
                            <tr key={u.id}>
                              <td>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <span className="ledger-paddle">{u.paddle}</span>
                                  <strong>{u.name}</strong>
                                  {u.verifiedCreator && (
                                    <span className="status-pill emerald" style={{ fontSize: 10 }}>
                                      <BadgeCheck size={11} />
                                      <span>Verified</span>
                                    </span>
                                  )}
                                  {Boolean(u.nonPaymentStrikes) && (
                                    <span className="status-pill live" style={{ fontSize: 10 }}>
                                      {u.nonPaymentStrikes} strike{u.nonPaymentStrikes === 1 ? '' : 's'}
                                    </span>
                                  )}
                                  {isSelf && <span style={{ fontSize: 11, color: 'var(--ink-subtle)' }}>(You)</span>}
                                </div>
                              </td>
                              <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)' }}>{u.email}</td>
                              <td>{u.city}</td>
                              <td>
                                <select
                                  className="select-pill"
                                  style={{ padding: '5px 8px', fontSize: 11.5 }}
                                  disabled={isSelf || busyId === u.id}
                                  value={u.role}
                                  onChange={(e) => handleUserRole(u.id, e.target.value as 'collector' | 'creator' | 'admin')}
                                >
                                  <option value="collector">Collector</option>
                                  <option value="creator">Creator</option>
                                  <option value="admin">Admin</option>
                                </select>
                              </td>
                              <td>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    className="btn-secondary"
                                    disabled={busyId === u.id}
                                    style={{
                                      padding: '5px 9px',
                                      fontSize: 11,
                                      color: u.verifiedCreator ? 'var(--emerald)' : 'var(--ink-muted)',
                                    }}
                                    onClick={() => handleToggleVerified(u)}
                                  >
                                    <BadgeCheck size={12} />
                                    <span>{u.verifiedCreator ? 'Verified' : 'Verify'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-secondary"
                                    disabled={isSelf || busyId === u.id}
                                    style={{
                                      padding: '5px 10px',
                                      fontSize: 11,
                                      color: u.suspended ? 'var(--emerald)' : 'var(--live)',
                                    }}
                                    onClick={() => handleToggleSuspend(u)}
                                  >
                                    <Ban size={12} />
                                    <span>{u.suspended ? 'Restore' : 'Suspend'}</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ---- 5. MARKETING DROP BROADCASTS ---- */}
            {section === 'broadcasts' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 760 }}>
                <div className="admin-panel-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div className="metric-label" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Megaphone size={12} />
                      <span>COMPOSE DROP BROADCAST</span>
                    </div>
                    <span className={`status-pill ${data.emailLive ? 'emerald' : 'amber'}`}>
                      {data.emailLive ? 'RESEND LIVE' : 'LOG-ONLY · ADD RESEND_API_KEY'}
                    </span>
                  </div>

                  <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)', lineHeight: 1.5 }}>
                    Every drop broadcast automatically includes a 1-click <strong>Unsubscribe</strong> footer link and <code>List-Unsubscribe</code> header. Always send a <strong>Test Preview</strong> to yourself first before broadcasting to all <strong>{activeSubscribersCount}</strong> opted-in subscribers.
                  </p>

                  <div className="form-grid-2">
                    <div className="field">
                      <label htmlFor="bc-subj">Email Subject</label>
                      <input
                        id="bc-subj"
                        placeholder="e.g. DROP 009 is Live — 1-of-1 Hand-Painted Leather"
                        value={bcSubject}
                        onChange={(e) => setBcSubject(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="bc-head">Headline (Optional)</label>
                      <input
                        id="bc-head"
                        placeholder="Defaults to subject"
                        value={bcHeadline}
                        onChange={(e) => setBcHeadline(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="bc-lot">Feature a Live Drop (Optional — adds direct Bid CTA & ₦ price)</label>
                    <select
                      id="bc-lot"
                      className="select-pill"
                      style={{ width: '100%', padding: '9px 12px', fontSize: 13 }}
                      value={bcLotId}
                      onChange={(e) => setBcLotId(e.target.value)}
                    >
                      <option value="">No specific drop (Link to Live Floor)</option>
                      {data.lots
                        .filter((l) => l.status === 'live')
                        .map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.lotNumber} · {l.title} ({formatCurrency(l.currentBid)})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="bc-msg">Message Body</label>
                    <textarea
                      id="bc-msg"
                      rows={4}
                      placeholder="Announce your upcoming or live 1-of-1 drop, creator story, and 24-hour bidding window..."
                      value={bcMessage}
                      onChange={(e) => setBcMessage(e.target.value)}
                    />
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'flex-end', paddingTop: 4 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busyId !== null || !bcSubject.trim() || !bcMessage.trim()}
                      onClick={() => handleSendBroadcast(true)}
                    >
                      <Mail size={14} />
                      <span>{busyId === 'bc-test' ? 'Sending Test…' : `Send Test to ${user.email}`}</span>
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={busyId !== null || !bcSubject.trim() || !bcMessage.trim() || activeSubscribersCount === 0}
                      onClick={() => handleSendBroadcast(false)}
                    >
                      <Send size={14} />
                      <span>{busyId === 'bc-send' ? 'Broadcasting…' : `Send to ${activeSubscribersCount} Subscribers`}</span>
                    </button>
                  </div>
                </div>

                {/* Opt-In Subscribers */}
                <div className="admin-panel-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div className="metric-label" style={{ margin: 0 }}>
                      OPT-IN DROP LIST ({activeSubscribersCount} ACTIVE / {(data.subscribers || []).length} TOTAL)
                    </div>
                  </div>
                  {(data.subscribers || []).length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                      No subscribers yet. Visitors can opt in via <strong>Drop Alerts</strong> in the footer.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {(data.subscribers || []).map((sub) => (
                        <div key={sub.id} className="ledger-row" style={{ fontSize: 12.5 }}>
                          <div>
                            <strong>{sub.email}</strong>
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
                              {sub.name} · {sub.source} · {formatRelativeTime(sub.createdAt, now)}
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span className={`status-pill ${sub.subscribed ? 'emerald' : 'neutral'}`} style={{ fontSize: 10 }}>
                              {sub.subscribed ? 'subscribed' : 'unsubscribed'}
                            </span>
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ padding: '4px 8px', fontSize: 11, color: 'var(--live)' }}
                              disabled={busyId === sub.id}
                              onClick={() => handleDeleteSubscriber(sub.id)}
                              title="Remove subscriber"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Past Broadcasts */}
                {(data.broadcasts || []).length > 0 && (
                  <div className="admin-panel-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="metric-label" style={{ margin: 0 }}>BROADCAST HISTORY</div>
                    {(data.broadcasts || []).map((b) => (
                      <div key={b.id} className="ledger-row" style={{ fontSize: 12.5 }}>
                        <div>
                          <strong>{b.testOnly ? `[TEST] ${b.subject}` : b.subject}</strong>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
                            {b.sentCount}/{b.recipientCount} delivered{b.dropNumber ? ` · ${b.dropNumber}` : ''} · by {b.sentBy}
                          </div>
                        </div>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-subtle)' }}>
                          {formatRelativeTime(b.sentAt, now)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ---- 6. SUPPORT CONCIERGE INBOX ---- */}
            {section === 'inbox' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {(['open', 'resolved', 'all'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        className={`chip ${inboxFilter === f ? 'active' : ''}`}
                        onClick={() => setInboxFilter(f)}
                      >
                        {f === 'open' ? `Open (${openInboxCount})` : f === 'resolved' ? 'Resolved' : `All (${(data.supportThreads || []).length})`}
                      </button>
                    ))}
                  </div>
                  <span className={`status-pill ${data.emailLive ? 'emerald' : 'amber'}`}>
                    {data.emailLive ? 'EMAIL REPLIES LIVE' : 'REPLIES LOG-ONLY UNTIL RESEND_API_KEY SET'}
                  </span>
                </div>

                {filteredThreads.length === 0 ? (
                  <div className="empty-card">
                    <h3>Support Inbox Is Clear</h3>
                    <p>Customer inquiries from the footer Support form and inbound emails sent to your custom domain webhook appear here.</p>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16, alignItems: 'start' }}>
                    <div className="admin-panel-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {filteredThreads.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setActiveThreadId(t.id)}
                          style={{
                            textAlign: 'left',
                            padding: '10px 12px',
                            borderRadius: 'var(--radius-sm)',
                            border: `1px solid ${activeThread?.id === t.id ? 'var(--ink)' : 'var(--border)'}`,
                            background: activeThread?.id === t.id ? 'var(--surface-alt)' : 'transparent',
                            color: 'var(--ink)',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontSize: 13 }}>{t.subject}</strong>
                            <span className={`status-pill ${t.status === 'open' ? 'amber' : 'emerald'}`} style={{ fontSize: 9.5 }}>
                              {t.status}
                            </span>
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
                            {t.fromName} · {t.fromEmail}
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-subtle)', display: 'flex', justifyContent: 'space-between' }}>
                            <span>{t.source === 'email' ? 'INBOUND EMAIL' : 'WEB CONCIERGE'} · {t.messages.length} msg</span>
                            <span>{formatRelativeTime(t.updatedAt, now)}</span>
                          </div>
                        </button>
                      ))}
                    </div>

                    {activeThread && (
                      <div className="admin-panel-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
                          <div>
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-subtle)' }}>
                              {activeThread.id} · {activeThread.source === 'email' ? 'Inbound Email' : 'Web Form'}
                              {activeThread.orderRef ? ` · Ref: ${activeThread.orderRef}` : ''}
                            </div>
                            <h3 style={{ margin: '4px 0 2px', fontSize: 16 }}>{activeThread.subject}</h3>
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                              From: {activeThread.fromName} &lt;{activeThread.fromEmail}&gt;
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '6px 10px', fontSize: 11 }}
                            disabled={busyId === activeThread.id}
                            onClick={() => handleToggleThreadStatus(activeThread)}
                          >
                            <CheckCircle2 size={13} />
                            <span>{activeThread.status === 'open' ? 'Mark Resolved' : 'Reopen'}</span>
                          </button>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 340, overflowY: 'auto' }}>
                          {activeThread.messages.map((m) => (
                            <div
                              key={m.id}
                              style={{
                                padding: '10px 12px',
                                borderRadius: 'var(--radius-sm)',
                                border: '1px solid var(--border)',
                                background: m.direction === 'outbound' ? 'var(--surface-alt)' : 'transparent',
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--ink-muted)', marginBottom: 6 }}>
                                <span>{m.direction === 'outbound' ? `↑ ${m.senderName}` : `↓ ${m.senderName}`}</span>
                                <span>{formatRelativeTime(m.timestamp, now)}</span>
                              </div>
                              <div style={{ fontSize: 13, lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                                {m.text}
                              </div>
                            </div>
                          ))}
                        </div>

                        <form onSubmit={handleInboxReply} style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                          <div className="field">
                            <label htmlFor="inbox-reply">Email Reply to {activeThread.fromEmail}</label>
                            <textarea
                              id="inbox-reply"
                              rows={3}
                              required
                              placeholder="Write your reply — sent via Resend directly to the collector's email…"
                              value={replyDraft}
                              onChange={(e) => setReplyDraft(e.target.value)}
                            />
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button type="submit" className="btn-primary" disabled={busyId === 'inbox-reply' || !replyDraft.trim()}>
                              <Send size={13} />
                              <span>{busyId === 'inbox-reply' ? 'Sending Reply…' : 'Send Email Reply'}</span>
                            </button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                )}

                {/* Resend Inbound Receiving Webhook Setup Card (for when custom domain is added) */}
                <div className="admin-panel-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 760 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div className="metric-label" style={{ margin: 0 }}>RESEND INBOUND RECEIVING WEBHOOK (CUSTOM DOMAIN READY)</div>
                    <span className={`status-pill ${data.inboundWebhookSecretSet ? 'emerald' : 'neutral'}`}>
                      {data.inboundWebhookSecretSet ? 'WEBHOOK SECRET SIGNED' : 'READY FOR DOMAIN'}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-muted)', lineHeight: 1.5 }}>
                    Once you connect your custom domain in Resend, turn on <strong>Receiving</strong> and add a webhook for <code>email.received</code> pointing here so emails sent to <code>support@yourdomain.com</code> land right in this inbox:
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      readOnly
                      value={`${window.location.origin}/api/webhooks/resend-inbound`}
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 12, flex: 1, minWidth: 0 }}
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        navigator.clipboard?.writeText(`${window.location.origin}/api/webhooks/resend-inbound`);
                        flashNotice('Copied Resend Inbound Webhook URL.');
                      }}
                    >
                      <Copy size={13} />
                      <span>Copy</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ---- 7. SETTINGS ---- */}
            {section === 'settings' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 680 }}>
                <form onSubmit={handleSaveSettings} className="admin-panel-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="metric-label">OCTION ECONOMICS & HUB LOGISTICS</div>

                  <div className="form-grid-2">
                    <div className="field">
                      <label htmlFor="set-comm">Platform Commission (%)</label>
                      <input
                        id="set-comm"
                        type="number"
                        min={1}
                        max={30}
                        value={commissionPct}
                        onChange={(e) => setCommissionPct(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="set-ngn">NGN Exchange Rate (₦ per $1)</label>
                      <input
                        id="set-ngn"
                        type="number"
                        min={100}
                        max={10000}
                        value={ngnRate}
                        onChange={(e) => setNgnRate(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-grid-2">
                    <div className="field">
                      <label htmlFor="set-hub">Designated Oction Verification Hub Address</label>
                      <input
                        id="set-hub"
                        value={hubAddress}
                        onChange={(e) => setHubAddress(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="set-deadline">Winner Payment Window (Hours)</label>
                      <input
                        id="set-deadline"
                        type="number"
                        min={1}
                        max={168}
                        value={paymentWindowHours}
                        onChange={(e) => setPaymentWindowHours(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-grid-2">
                    <div className="field">
                      <label htmlFor="set-gbp">GBP Rate (£ per $1)</label>
                      <input id="set-gbp" type="number" step="0.01" value={gbpRate} onChange={(e) => setGbpRate(e.target.value)} />
                    </div>
                    <div className="field">
                      <label htmlFor="set-eur">EUR Rate (€ per $1)</label>
                      <input id="set-eur" type="number" step="0.01" value={eurRate} onChange={(e) => setEurRate(e.target.value)} />
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="set-evm">Crypto Treasury · USDC / USDT / ETH (EVM: Base, Polygon, ETH)</label>
                    <input id="set-evm" value={walletEvm} onChange={(e) => setWalletEvm(e.target.value)} style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }} />
                  </div>

                  <div className="form-grid-2">
                    <div className="field">
                      <label htmlFor="set-trc">USDT (TRC-20 Tron Wallet)</label>
                      <input id="set-trc" value={walletTrc20} onChange={(e) => setWalletTrc20(e.target.value)} style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }} />
                    </div>
                    <div className="field">
                      <label htmlFor="set-btc">Bitcoin (BTC Wallet)</label>
                      <input id="set-btc" value={walletBtc} onChange={(e) => setWalletBtc(e.target.value)} style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }} />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6 }}>
                    <span className={`status-pill ${paymentConfig.paystackLive ? 'emerald' : 'amber'}`}>
                      Paystack: {paymentConfig.paystackLive ? 'Live Key Active' : 'Test Sandbox Mode'}
                    </span>
                    <button type="submit" className="btn-primary" disabled={busyId === 'settings'}>
                      <Save size={14} />
                      <span>{busyId === 'settings' ? 'Saving…' : 'Save Settings'}</span>
                    </button>
                  </div>
                </form>

                {/* Paystack Live Gateway & Signed Webhook Configuration */}
                <div className="admin-panel-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div className="metric-label" style={{ margin: 0 }}>PAYSTACK LIVE GATEWAY & WEBHOOK</div>
                    <span className={`status-pill ${paymentConfig.paystackLive ? 'emerald' : 'amber'}`}>
                      {paymentConfig.paystackLive ? 'LIVE SECRET ACTIVE' : 'SANDBOX · ADD SECRET KEY'}
                    </span>
                  </div>

                  <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)', lineHeight: 1.5 }}>
                    Paste this signed webhook URL in your Paystack Dashboard under <strong>Settings → API Keys & Webhooks</strong>.
                    Every webhook is verified using <code>HMAC-SHA512</code> against <code>x-paystack-signature</code> so paid orders confirm automatically even if a buyer closes their tab.
                  </p>

                  <div className="field">
                    <label>Live Paystack Webhook URL</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        readOnly
                        value={`${window.location.origin}/api/webhooks/paystack`}
                        style={{ fontFamily: 'var(--font-mono)', fontSize: 12, flex: 1, minWidth: 0 }}
                      />
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          navigator.clipboard?.writeText(`${window.location.origin}/api/webhooks/paystack`);
                          flashNotice('Copied Paystack Webhook URL.');
                        }}
                      >
                        <Copy size={13} />
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>

                  <div className="field">
                    <label>Paystack Callback URL</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        readOnly
                        value={`${window.location.origin}/`}
                        style={{ fontFamily: 'var(--font-mono)', fontSize: 12, flex: 1, minWidth: 0 }}
                      />
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          navigator.clipboard?.writeText(`${window.location.origin}/`);
                          flashNotice('Copied Paystack Callback URL.');
                        }}
                      >
                        <Copy size={13} />
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>

                  <div style={{ background: 'var(--surface-alt)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: 12, fontSize: 12, color: 'var(--ink-muted)', lineHeight: 1.6 }}>
                    <strong>Going Live Checklist:</strong>
                    <br />1. Cloudflare Dashboard → <strong>Workers & Pages → oction → Settings → Variables and Secrets</strong> → Add secret <code>PAYSTACK_SECRET_KEY</code> (your <code>sk_live_…</code> or <code>sk_test_…</code> key) + optional <code>JWT_SECRET</code>.
                    <br />2. Paystack Dashboard → <strong>Settings → API Keys & Webhooks</strong> → Paste the Webhook URL & Callback URL above.
                  </div>
                </div>

                {/* Transactional Email Gateway & Recent Outbox */}
                <div className="admin-panel-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div className="metric-label" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Mail size={12} />
                      <span>TRANSACTIONAL EMAIL GATEWAY & OUTBOX</span>
                    </div>
                    <span className={`status-pill ${data.emailLive ? 'emerald' : 'amber'}`}>
                      {data.emailLive ? 'RESEND LIVE ACTIVE' : 'LOG-ONLY · ADD RESEND_API_KEY'}
                    </span>
                  </div>

                  <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)', lineHeight: 1.5 }}>
                    Sender: <code>{data.emailFrom || 'OCTION™ <onboarding@resend.dev>'}</code> · Sends Welcome, Password Resets, Outbid Alerts, Auction Won (24h), Paystack/Crypto Receipts, Hub Tracking, 90% Payout Released, Drop Broadcasts & Support Replies — with Resend idempotency keys and backoff retries.
                  </p>

                  {(data.emailLog || []).length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--ink-subtle)', fontFamily: 'var(--font-mono)', padding: 12, border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
                      No outbound email events logged yet. Trigger Forgot Password or send a Test Broadcast to see live dispatches here.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {(data.emailLog || []).slice(0, 10).map((em) => (
                        <div key={em.id} className="ledger-row" style={{ fontSize: 12 }}>
                          <div>
                            <strong style={{ color: 'var(--ink)' }}>{em.subject}</strong>
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
                              To: {em.to} · {em.type}
                              {em.error ? ` · ${em.error}` : ''}
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                            {em.resendId && (
                              <a
                                href={`https://resend.com/emails/${em.resendId}?tab=insights`}
                                target="_blank"
                                rel="noreferrer"
                                style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-muted)', textDecoration: 'underline' }}
                              >
                                Insights
                              </a>
                            )}
                            <span className={`status-pill ${em.status === 'sent' ? 'emerald' : em.status === 'failed' ? 'live' : 'neutral'}`} style={{ fontSize: 10 }}>
                              {em.status}
                            </span>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-subtle)' }}>
                              {formatRelativeTime(em.timestamp, now)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cloudflare R2 Photo Storage Status */}
                <div className="admin-panel-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div className="metric-label" style={{ margin: 0 }}>CLOUDFLARE R2 PHOTO STORAGE</div>
                    <span className={`status-pill ${data.storageMode === 'r2' ? 'emerald' : 'neutral'}`}>
                      {data.storageMode === 'r2' ? 'R2 BUCKET ACTIVE' : 'SQLITE + WEBP COMPRESSION (R2 READY)'}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)', lineHeight: 1.5 }}>
                    All seller photos are automatically compressed to crisp WebP before upload. To switch storage to unlimited Cloudflare R2 (10 GB/month free), enable R2 in Cloudflare Dashboard, create bucket <code>oction-uploads</code>, and bind it as <code>UPLOADS_BUCKET</code> on Worker <code>oction</code>.
                  </p>
                </div>

                <div className="admin-panel-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="metric-label">FLOOR CONTROLS & TESTING</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <button type="button" className="btn-secondary" onClick={onToggleLiveFloor}>
                      <Radio size={14} />
                      <span>Demo Auto-Bids: {liveFloorEnabled ? 'ON' : 'OFF'}</span>
                    </button>
                    <button type="button" className="btn-secondary" style={{ color: 'var(--live)' }} onClick={onResetDemo}>
                      <RotateCcw size={14} />
                      <span>Reset Demo Floor Catalogue</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
