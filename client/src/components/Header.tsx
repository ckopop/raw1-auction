import { LogIn, Plus, Shield } from 'lucide-react';
import type { DisplayCurrency, LegalDocType, NavView, UserAccount } from '../types';

interface HeaderProps {
  activeView: NavView;
  onChangeView: (view: NavView) => void;
  user: UserAccount | null;
  currency: DisplayCurrency;
  onChangeCurrency: (c: DisplayCurrency) => void;
  onOpenProfile: () => void;
  onOpenAuth: (tab?: 'login' | 'register', reason?: string) => void;
  onOpenConsign: () => void;
  watchCount: number;
  outbidCount: number;
  activeBidCount: number;
  pendingCheckoutCount: number;
}

export function Header({
  activeView,
  onChangeView,
  user,
  currency,
  onChangeCurrency,
  onOpenProfile,
  onOpenAuth,
  onOpenConsign,
  watchCount,
  outbidCount,
  activeBidCount,
  pendingCheckoutCount,
}: HeaderProps) {
  return (
    <header className="site-header">
      <div className="header-inner">
        <button
          type="button"
          className="brand-btn"
          onClick={() => onChangeView('catalogue')}
        >
          <span className="brand-wordmark">OCTION™</span>
        </button>

        <nav className="main-nav" aria-label="Primary navigation">
          <button
            type="button"
            className={`nav-btn ${activeView === 'catalogue' ? 'active' : ''}`}
            onClick={() => onChangeView('catalogue')}
          >
            <span>Drops</span>
          </button>

          <button
            type="button"
            className={`nav-btn ${activeView === 'collection' ? 'active' : ''}`}
            onClick={() => onChangeView('collection')}
          >
            <span>My Stash</span>
            {pendingCheckoutCount > 0 ? (
              <span className="nav-badge alert">{pendingCheckoutCount}</span>
            ) : outbidCount > 0 ? (
              <span className="nav-badge alert">{outbidCount}</span>
            ) : activeBidCount > 0 ? (
              <span className="nav-badge">{activeBidCount}</span>
            ) : null}
          </button>

          <button
            type="button"
            className={`nav-btn ${activeView === 'watchlist' ? 'active' : ''}`}
            onClick={() => onChangeView('watchlist')}
          >
            <span>Saved</span>
            {watchCount > 0 && <span className="nav-badge">{watchCount}</span>}
          </button>

          {user?.role === 'admin' && (
            <button
              type="button"
              className={`nav-btn ${activeView === 'admin' ? 'active' : ''}`}
              onClick={() => onChangeView('admin')}
            >
              <Shield size={13} />
              <span>Admin</span>
            </button>
          )}
        </nav>

        <div className="header-actions">
          <select
            className="currency-select"
            aria-label="Display currency"
            value={currency}
            onChange={(e) => onChangeCurrency(e.target.value as DisplayCurrency)}
            title="Switch display currency (Naira is default)"
          >
            <option value="NGN">₦ NGN</option>
            <option value="USD">$ USD</option>
            <option value="GBP">£ GBP</option>
            <option value="EUR">€ EUR</option>
            <option value="USDC">USDC</option>
          </select>

          <button type="button" className="btn-secondary header-sell-btn" onClick={onOpenConsign}>
            <Plus size={14} />
            <span>Sell</span>
          </button>

          {user ? (
            <button
              type="button"
              className="paddle-btn"
              onClick={onOpenProfile}
              title="Account, payout bank & sign out"
            >
              <span>{user.name}</span>
              <span className="paddle-chip">{user.paddle}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              style={{ padding: '8px 15px', fontSize: 12 }}
              onClick={() => onOpenAuth('login')}
            >
              <LogIn size={13} />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

export function Footer({
  onOpenLegal,
  onOpenDropAlerts,
  onOpenSupport,
}: {
  onOpenLegal?: (doc: LegalDocType) => void;
  onOpenDropAlerts?: () => void;
  onOpenSupport?: () => void;
}) {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <span className="footer-wordmark">OCTION™</span>
          <span className="footer-tagline">1-of-1 Auctions · Verified Hub Delivery · NGN / FX / Crypto</span>
        </div>

        <nav className="footer-links">
          {(
            [
              ['terms', 'Terms'],
              ['privacy', 'Privacy'],
              ['authenticity', 'Authenticity'],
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
            >
              {label}
            </a>
          ))}
          <a
            href="#drop-alerts"
            onClick={(e) => {
              e.preventDefault();
              onOpenDropAlerts?.();
            }}
          >
            Drop Alerts
          </a>
          <a
            href="#support"
            onClick={(e) => {
              e.preventDefault();
              onOpenSupport?.();
            }}
          >
            Support
          </a>
        </nav>
      </div>
    </footer>
  );
}
