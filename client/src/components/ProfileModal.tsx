import { useState } from 'react';
import { BadgeCheck, Building2, LogOut, RotateCcw, UserCheck, X } from 'lucide-react';
import type { SellerPayoutDetails, UserAccount } from '../types';

interface ProfileModalProps {
  user: UserAccount;
  onUpdateProfile: (payload: {
    name: string;
    city: string;
    role: 'collector' | 'creator';
    payoutDetails?: SellerPayoutDetails;
  }) => Promise<void>;
  onLogout: () => Promise<void>;
  onResetDemo: () => Promise<void>;
  onClose: () => void;
}

export function ProfileModal({
  user,
  onUpdateProfile,
  onLogout,
  onResetDemo,
  onClose,
}: ProfileModalProps) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [role, setRole] = useState<'collector' | 'creator'>(
    user.role === 'creator' ? 'creator' : 'collector'
  );
  const [bankName, setBankName] = useState(user.payoutDetails?.bankName || '');
  const [accountNumber, setAccountNumber] = useState(user.payoutDetails?.accountNumber || '');
  const [accountName, setAccountName] = useState(user.payoutDetails?.accountName || '');
  const [payoutCurrency, setPayoutCurrency] = useState<'NGN' | 'GBP' | 'USD'>(
    user.payoutDetails?.currency || 'NGN'
  );
  const [instagramHandle, setInstagramHandle] = useState(user.payoutDetails?.instagramHandle || '');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const hasPayout = Boolean(
        bankName.trim() || accountNumber.trim() || accountName.trim() || instagramHandle.trim()
      );
      await onUpdateProfile({
        name: name.trim() || user.name,
        city: city.trim() || user.city,
        role,
        ...(hasPayout
          ? {
              payoutDetails: {
                bankName: bankName.trim(),
                accountNumber: accountNumber.trim(),
                accountName: accountName.trim(),
                currency: payoutCurrency,
                instagramHandle: instagramHandle.trim(),
              },
            }
          : {}),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update account.');
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoutClick() {
    await onLogout();
    onClose();
  }

  async function handleReset() {
    setResetting(true);
    try {
      await onResetDemo();
      onClose();
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="eyebrow">
              VERIFIED ACCOUNT · TAG {user.paddle}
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
              Your Oction Account
            </h2>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="form-body">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              background: 'var(--surface-alt)',
              border: '2.5px solid var(--border)',
              padding: '12px 14px',
            }}
          >
            <div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
                SIGNED IN AS
              </div>
              <div style={{ fontWeight: 800, fontSize: 15, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span>{user.email}</span>
                <span className="ledger-paddle">{user.paddle}</span>
                {user.verifiedCreator && (
                  <span className="status-pill emerald" style={{ fontSize: 10 }}>
                    <BadgeCheck size={11} />
                    <span>Verified Creator</span>
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              className="btn-secondary"
              onClick={handleLogoutClick}
              style={{ fontSize: 11.5 }}
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>

          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="p-name">Handle / Crew Name</label>
                <input id="p-name" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="p-city">City</label>
                <input id="p-city" value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
            </div>

            <div className="field">
              <label htmlFor="p-role">Account Role</label>
              <select
                id="p-role"
                value={role}
                onChange={(e) => setRole(e.target.value as 'collector' | 'creator')}
              >
                <option value="collector">Collector (Bidding & Copping)</option>
                <option value="creator">Creator / Artist (Dropping 1-of-1 Pieces)</option>
              </select>
            </div>

            {/* Seller Payout Bank Details (for 90% settlement after Hub delivery) */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Building2 size={14} color="var(--ink-muted)" />
                <span className="metric-label" style={{ margin: 0 }}>SELLER PAYOUT DETAILS (90% SETTLEMENT)</span>
              </div>
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="p-bank">Bank Name</label>
                  <input
                    id="p-bank"
                    placeholder="GTBank / Access / Monzo / Chase"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="p-curr">Payout Currency</label>
                  <select
                    id="p-curr"
                    value={payoutCurrency}
                    onChange={(e) => setPayoutCurrency(e.target.value as 'NGN' | 'GBP' | 'USD')}
                  >
                    <option value="NGN">NGN (₦ Nigerian Bank)</option>
                    <option value="GBP">GBP (£ UK Faster Payments)</option>
                    <option value="USD">USD ($ Wire / ACH)</option>
                  </select>
                </div>
              </div>
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="p-acct-num">Account Number / IBAN</label>
                  <input
                    id="p-acct-num"
                    placeholder="0123456789"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="p-acct-name">Account Holder Name</label>
                  <input
                    id="p-acct-name"
                    placeholder="Chigozie Okeke"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="p-ig">Instagram / Portfolio Handle (Optional)</label>
                <input
                  id="p-ig"
                  placeholder="@yourstudio"
                  value={instagramHandle}
                  onChange={(e) => setInstagramHandle(e.target.value)}
                />
              </div>
            </div>

            {error && <div className="banner-notice live">{error}</div>}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8 }}>
              <button
                type="button"
                className="btn-secondary"
                disabled={resetting}
                onClick={handleReset}
                title="Reset all 8 street drops and timers"
              >
                <RotateCcw size={14} />
                <span>{resetting ? 'Resetting…' : 'Reset Demo Floor'}</span>
              </button>

              <button type="submit" className="btn-primary" disabled={saving}>
                <UserCheck size={15} />
                <span>{saving ? 'Saving…' : 'Save Profile'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
