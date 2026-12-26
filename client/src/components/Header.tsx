import {
  Flame,
  Gavel,
  Heart,
  LogIn,
  Moon,
  Plus,
  Radio,
  Shield,
  Sparkles,
  Sun,
  UserCheck,
  Zap,
} from 'lucide-react';
import type { ActivityItem, LegalDocType, NavView, ThemeMode, UserAccount } from '../types';

interface HeaderProps {
  activeView: NavView;
  onChangeView: (view: NavView) => void;
  user: UserAccount | null;
  onOpenProfile: () => void;
  onOpenAuth: (tab?: 'login' | 'register', reason?: string) => void;
  onOpenConsign: () => void;
  liveFloorEnabled: boolean;
  onToggleLiveFloor: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  activity: ActivityItem[];
  onOpenLotById: (lotId: string) => void;
  watchCount: number;
  outbidCount: number;
  activeBidCount: number;
  pendingCheckoutCount: number;
}

export function Header({
  activeView,
  onChangeView,
  user,
  onOpenProfile,
  onOpenAuth,
  onOpenConsign,
  liveFloorEnabled,
  onToggleLiveFloor,
  theme,
  onToggleTheme,
  activity,
  onOpenLotById,
  watchCount,
  outbidCount,
  activeBidCount,
  pendingCheckoutCount,
}: HeaderProps) {
  const latest = activity[0];

  return (
    <>
      <div className="ticker-bar">
        <div className="ticker-inner">
          <div className="ticker-live-pill">
            <span className="pulse-dot" />
            <span>LIVE FLOOR</span>
          </div>

          <div className="ticker-feed">
            {latest ? (
              <button type="button" onClick={() => onOpenLotById(latest.lotId)}>
                {latest.message}
              </button>
            ) : (
              <span>ONE-OF-ONE AUCTIONS · VERIFIED HUB DELIVERY</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={onToggleTheme}
              title="Switch between Dark and Light mode"
            >
              {theme === 'warehouse' ? <Sun size={12} /> : <Moon size={12} />}
              <span>{theme === 'warehouse' ? 'Light' : 'Dark'}</span>
            </button>

            <button
              type="button"
              className={`floor-toggle ${liveFloorEnabled ? 'active' : ''}`}
              onClick={onToggleLiveFloor}
              title="Toggle simulated live bidding activity"
            >
              <Radio size={12} />
              <span>Demo Bids: {liveFloorEnabled ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      </div>

      <header className="site-header">
        <div className="header-inner">
          <button
            type="button"
            className="brand-btn"
            onClick={() => onChangeView('catalogue')}
          >
            <div className="brand-stamp">
              <span className="brand-wordmark">OCTION™</span>
              <span className="brand-sub">1OF1 UNIQUE PIECES · WORLDWIDE</span>
            </div>
          </button>

          <nav className="main-nav" aria-label="Primary navigation">
            <button
              type="button"
              className={`nav-btn ${activeView === 'catalogue' ? 'active' : ''}`}
              onClick={() => onChangeView('catalogue')}
            >
              <Flame size={15} />
              <span>The Floor</span>
            </button>

            <button
              type="button"
              className={`nav-btn ${activeView === 'collection' ? 'active' : ''}`}
              onClick={() => onChangeView('collection')}
            >
              <Gavel size={15} />
              <span>My Stash</span>
              {pendingCheckoutCount > 0 ? (
                <span className="nav-badge alert">{pendingCheckoutCount} pay</span>
              ) : outbidCount > 0 ? (
                <span className="nav-badge alert">{outbidCount} outbid!</span>
              ) : activeBidCount > 0 ? (
                <span className="nav-badge">{activeBidCount}</span>
              ) : null}
            </button>

            <button
              type="button"
              className={`nav-btn ${activeView === 'watchlist' ? 'active' : ''}`}
              onClick={() => onChangeView('watchlist')}
            >
              <Heart size={15} />
              <span>Saved</span>
              {watchCount > 0 && <span className="nav-badge">{watchCount}</span>}
            </button>

            {user?.role === 'admin' && (
              <button
                type="button"
                className={`nav-btn ${activeView === 'admin' ? 'active' : ''}`}
                onClick={() => onChangeView('admin')}
              >
                <Shield size={15} />
                <span>Admin</span>
              </button>
            )}
          </nav>

          <div className="header-actions">
            <button type="button" className="btn-bronze" onClick={onOpenConsign}>
              <Plus size={15} />
              <span>Drop a Piece</span>
            </button>

            {user ? (
              <button
                type="button"
                className="paddle-btn"
                onClick={onOpenProfile}
                title="Account settings, orders & sign out"
              >
                <span className="paddle-chip">TAG {user.paddle}</span>
                <span>{user.name}</span>
                <UserCheck size={14} />
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary"
                onClick={() => onOpenAuth('login')}
              >
                <LogIn size={15} />
                <span>Sign In / Join</span>
              </button>
            )}
          </div>
        </div>
      </header>
    </>
  );
}

export function Footer({ onOpenLegal }: { onOpenLegal?: (doc: LegalDocType) => void }) {
  return (
    <footer
      style={{
        borderTop: '1px solid var(--border)',
        background: 'var(--surface)',
        padding: '26px 24px',
        color: 'var(--ink-muted)',
        fontSize: '12px',
      }}
    >
      <div
        style={{
          maxWidth: '1380px',
          margin: '0 auto',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span
            style={{
              color: 'var(--ink)',
              fontFamily: 'var(--font-display)',
              fontWeight: 800,
              fontSize: '15px',
              letterSpacing: '0.06em',
            }}
          >
            OCTION™
          </span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
            1-OF-1 UNIQUE PIECES · 10% COMMISSION · PLATFORM-CONTROLLED HUB DELIVERY
          </span>
        </div>

        <nav style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '16px', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
          {(
            [
              ['terms', 'Terms'],
              ['privacy', 'Privacy'],
              ['authenticity', 'Authenticity & Hub'],
              ['refunds', 'Refunds'],
            ] as const
          ).map(([doc, label]) => (
            <a
              key={doc}
              href={`/${doc}`}
              onClick={(e) => {
                if (onOpenLegal) {
                  e.preventDefault();
                  onOpenLegal(doc);
                }
              }}
              style={{ color: 'var(--ink-muted)', textDecoration: 'none' }}
            >
              {label}
            </a>
          ))}
          <a href="mailto:support@oction.club" style={{ color: 'var(--ink-subtle)', textDecoration: 'none' }}>
            support@oction.club
          </a>
        </nav>

        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--ink-subtle)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Zap size={12} />
          <span>2M SNIPE SHIELD · AUTO-BID · PAYSTACK CHECKOUT</span>
          <Sparkles size={12} />
        </div>
      </div>
    </footer>
  );
}
