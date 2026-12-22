import { useState } from 'react';
import { Flame, KeyRound, LogIn, ShieldCheck, UserPlus, X } from 'lucide-react';
import { loginAccount, registerAccount } from '../api';
import type { UserAccount } from '../types';

interface AuthModalProps {
  initialTab?: 'login' | 'register';
  reason?: string | null;
  onAuthenticated: (user: UserAccount) => void;
  onClose: () => void;
}

export function AuthModal({
  initialTab = 'login',
  reason,
  onAuthenticated,
  onClose,
}: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'register'>(initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Lagos');
  const [role, setRole] = useState<'collector' | 'creator'>('collector');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        tab === 'login'
          ? await loginAccount({ email, password })
          : await registerAccount({ email, password, name, city, role });
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickDemoLogin(demoEmail: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await loginAccount({ email: demoEmail, password: 'octiondemo' });
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="eyebrow" style={{ background: '#0d0d0d', color: '#c8ff2e' }}>
              <Flame size={12} />
              <span>OCTION™ MEMBER ACCESS</span>
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 26,
                margin: '6px 0 0',
                fontWeight: 800,
                textTransform: 'uppercase',
              }}
            >
              {tab === 'login' ? 'Sign In To The Floor' : 'Claim Your Bidder Tag'}
            </h2>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="form-body">
          {reason && (
            <div className="banner-notice amber">
              <KeyRound size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{reason}</span>
            </div>
          )}

          <div className="mode-switch">
            <button
              type="button"
              className={`mode-btn ${tab === 'login' ? 'active' : ''}`}
              onClick={() => {
                setTab('login');
                setError(null);
              }}
            >
              <LogIn size={13} style={{ display: 'inline', marginRight: 6, verticalAlign: '-2px' }} />
              Sign In
            </button>
            <button
              type="button"
              className={`mode-btn ${tab === 'register' ? 'active' : ''}`}
              onClick={() => {
                setTab('register');
                setError(null);
              }}
            >
              <UserPlus size={13} style={{ display: 'inline', marginRight: 6, verticalAlign: '-2px' }} />
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="field">
              <label htmlFor="auth-email">Email Address *</label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="auth-pass">Password *</label>
              <input
                id="auth-pass"
                type="password"
                required
                minLength={6}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                placeholder="Min 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {tab === 'register' && (
              <>
                <div className="form-grid-2">
                  <div className="field">
                    <label htmlFor="auth-name">Handle / Display Name *</label>
                    <input
                      id="auth-name"
                      required
                      placeholder="@yourhandle"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="auth-city">City</label>
                    <input
                      id="auth-city"
                      placeholder="Lagos / London / NYC"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="auth-role">I&apos;m Here To</label>
                  <select
                    id="auth-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'collector' | 'creator')}
                  >
                    <option value="collector">Collect & Bid on 1-of-1 Pieces</option>
                    <option value="creator">Drop & Sell My Own 1-of-1 Art / Garms</option>
                  </select>
                </div>
              </>
            )}

            {error && <div className="banner-notice live">{error}</div>}

            <button type="submit" className="btn-primary" disabled={loading} style={{ width: '100%' }}>
              <ShieldCheck size={16} />
              <span>
                {loading
                  ? 'AUTHENTICATING…'
                  : tab === 'login'
                    ? 'SIGN IN & ENTER FLOOR'
                    : 'CREATE ACCOUNT & GET TAG'}
              </span>
            </button>
          </form>

          {/* Instant demo accounts for testing head-to-head real accounts */}
          <div style={{ borderTop: '2.5px dashed var(--border)', paddingTop: 14 }}>
            <div className="metric-label" style={{ marginBottom: 8 }}>
              INSTANT TEST ACCOUNTS (REAL SCRYPT + HTTP-ONLY COOKIE)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="btn-secondary"
                disabled={loading}
                onClick={() => handleQuickDemoLogin('okeke@oction.club')}
                style={{ fontSize: 11.5 }}
              >
                <span>Sign in as @okeke.raw (Admin + #408)</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={loading}
                onClick={() => handleQuickDemoLogin('zara@oction.club')}
                style={{ fontSize: 11.5 }}
              >
                <span>Sign in as @zara.lagos (Seller + #719)</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
