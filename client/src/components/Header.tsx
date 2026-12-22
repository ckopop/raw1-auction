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
import type { ActivityItem, NavView, ThemeMode, UserAccount } from '../types';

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

  const marqueeItems = [
    ...activity.slice(0, 5).map((a) => ({
      id: a.id,
      badge: a.paddle,
      text: a.message,
      lotId: a.lotId,
    })),
    {
      id: 'tag-1',
      badge: '1OF1',
      text: 'NO COPIES // NO RESTOCKS // VERIFIED STREET ART & CUSTOM GARMS',
      lotId: undefined,
    },
    {
      id: 'tag-2',
      badge: 'OCTION HUB',
      text: '10% COMMISSION · PLATFORM-CONTROLLED INSPECTION & TRACKED GLOBAL DELIVERY',
      lotId: undefined,
    },
  ];

  return (
    <>
      <div className="ticker-bar">
        <div className="ticker-inner">
          <div className="ticker-live-pill">
            <span className="pulse-dot" />
            <span>WAREHOUSE LIVE · SSE</span>
          </div>

          <div className="ticker-feed">
            {latest ? (
              <button type="button" onClick={() => onOpenLotById(latest.lotId)}>
                ⚡ {latest.message}
              </button>
            ) : (
              <span>NO COPIES · NO RESTOCKS · STREET ART, CUSTOM GARMS & RARE OBJECTS</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={onToggleTheme}
              title="Switch between Dark Warehouse Mode and Daylight Poster Mode"
            >
              {theme === 'warehouse' ? <Sun size={13} /> : <Moon size={13} />}
              <span>{theme === 'warehouse' ? 'Poster Light' : 'Warehouse Dark'}</span>
            </button>

            <button
              type="button"
              className={`floor-toggle ${liveFloorEnabled ? 'active' : ''}`}
              onClick={onToggleLiveFloor}
              title="Toggle simulated street collectors bidding & chatting live on the floor"
            >
              <Radio size={13} />
              <span>Hype Bots: {liveFloorEnabled ? 'ON' : 'OFF'}</span>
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

      {/* Animated Spray-Paint Street Marquee Ribbon */}
      <div className="spray-marquee" aria-label="Live street drop marquee">
        <div className="marquee-track">
          {[...marqueeItems, ...marqueeItems].map((item, idx) => (
            <div key={`${item.id}-${idx}`} className="marquee-item">
              <span className="marquee-pill">{item.badge}</span>
              {item.lotId ? (
                <button
                  type="button"
                  className="marquee-link"
                  onClick={() => onOpenLotById(item.lotId!)}
                >
                  {item.text}
                </button>
              ) : (
                <span>{item.text}</span>
              )}
              <span style={{ color: '#ff3b1f', fontWeight: 900 }}>★</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export function Footer() {
  return (
    <footer
      style={{
        borderTop: '3px solid var(--lime)',
        background: '#060608',
        padding: '28px 24px',
        color: '#f3efe6',
        fontSize: '12.5px',
      }}
    >
      <div
        style={{
          maxWidth: '1400px',
          margin: '0 auto',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span
            style={{
              background: 'var(--lime)',
              color: '#0b0b0e',
              fontFamily: 'var(--font-display)',
              fontWeight: 800,
              fontSize: '16px',
              padding: '3px 9px',
              border: '2px solid #fff',
            }}
          >
            OCTION™
          </span>
          <span style={{ fontFamily: 'var(--font-mono)' }}>
            NO RESTOCKS. 1-OF-1 ONLY. 10% COMMISSION · PLATFORM-CONTROLLED HUB DELIVERY.
          </span>
        </div>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            color: 'var(--yellow)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Zap size={13} />
          <span>2M SNIPE SHIELD · AUTO-BID PROXY · LIVE FLOOR CHAT · WORLDWIDE DROP</span>
          <Sparkles size={13} />
        </div>
      </div>
    </footer>
  );
}
