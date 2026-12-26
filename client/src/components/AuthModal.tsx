import { useState } from 'react';
import { ArrowLeft, Flame, KeyRound, LogIn, Mail, ShieldCheck, UserPlus, X } from 'lucide-react';
import { confirmPasswordReset, loginAccount, registerAccount, requestPasswordReset } from '../api';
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
  const [tab, setTab] = useState<'login' | 'register' | 'reset'>(initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Lagos');
  const [role, setRole] = useState<'collector' | 'creator'>('collector');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [sandboxCode, setSandboxCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === 'reset') {
        if (!resetSent) {
          const res = await requestPasswordReset(email);
          setResetSent(true);
          setResetNotice(res.message);
          setSandboxCode(res.sandboxCode || null);
        } else {
          const res = await confirmPasswordReset({ email, code: resetCode, newPassword });
          onAuthenticated(res.user);
          onClose();
        }
        return;
      }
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
            <span className="eyebrow">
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
              {tab === 'login'
                ? 'Sign In To The Floor'
                : tab === 'register'
                  ? 'Claim Your Bidder Tag'
                  : 'Reset Password'}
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

          {tab !== 'reset' ? (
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
          ) : (
            <button
              type="button"
              className="btn-secondary"
              style={{ alignSelf: 'flex-start', padding: '5px 10px', fontSize: 11.5 }}
              onClick={() => {
                setTab('login');
                setResetSent(false);
                setResetNotice(null);
                setSandboxCode(null);
                setError(null);
              }}
            >
              <ArrowLeft size={13} />
              <span>Back to Sign In</span>
            </button>
          )}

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

            {tab === 'reset' ? (
              <>
                {resetNotice && (
                  <div className="banner-notice emerald">
                    <Mail size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    <div>
                      <div>{resetNotice}</div>
                      {sandboxCode && (
                        <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, marginTop: 4 }}>
                          SANDBOX CODE: {sandboxCode}
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {resetSent && (
                  <>
                    <div className="field">
                      <label htmlFor="auth-code">6-Digit Reset Code *</label>
                      <input
                        id="auth-code"
                        required
                        placeholder="123456"
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        style={{ fontFamily: 'var(--font-mono)', letterSpacing: '0.14em' }}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="auth-newpass">New Password *</label>
                      <input
                        id="auth-newpass"
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        placeholder="Min 6 characters"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                    </div>
                  </>
                )}
              </>
            ) : (
              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="auth-pass">Password *</label>
                  {tab === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setTab('reset');
                        setResetSent(false);
                        setResetNotice(null);
                        setSandboxCode(null);
                        setError(null);
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        color: 'var(--ink-muted)',
                        fontSize: 11.5,
                        textDecoration: 'underline',
                        cursor: 'pointer',
                      }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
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
            )}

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
                  ? 'WORKING…'
                  : tab === 'login'
                    ? 'SIGN IN & ENTER FLOOR'
                    : tab === 'register'
                      ? 'CREATE ACCOUNT & GET TAG'
                      : resetSent
                        ? 'SET NEW PASSWORD & SIGN IN'
                        : 'SEND 6-DIGIT RESET CODE'}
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
