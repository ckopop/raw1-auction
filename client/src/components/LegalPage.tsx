import { ArrowLeft, FileText, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import type { LegalDocType } from '../types';

interface LegalPageProps {
  doc: LegalDocType;
  onChangeDoc: (doc: LegalDocType) => void;
  onBackToFloor: () => void;
}

const TABS: { id: LegalDocType; label: string; icon: typeof FileText }[] = [
  { id: 'terms', label: 'Terms of Service', icon: FileText },
  { id: 'privacy', label: 'Privacy Policy', icon: Lock },
  { id: 'authenticity', label: 'Authenticity & Hub', icon: ShieldCheck },
  { id: 'refunds', label: 'Refunds & Disputes', icon: RefreshCw },
];

export function LegalPage({ doc, onChangeDoc, onBackToFloor }: LegalPageProps) {
  return (
    <div style={{ maxWidth: 880, margin: '0 auto', padding: '12px 0 48px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
        <button type="button" className="btn-secondary" onClick={onBackToFloor}>
          <ArrowLeft size={14} />
          <span>Back to Live Floor</span>
        </button>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-subtle)' }}>
          LAST UPDATED: DECEMBER 2026 · OCTION™ GLOBAL 1-OF-1 AUCTIONS
        </span>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 22 }}>
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              className={`chip ${doc === t.id ? 'active' : ''}`}
              onClick={() => onChangeDoc(t.id)}
            >
              <Icon size={12} style={{ display: 'inline', marginRight: 6, verticalAlign: '-2px' }} />
              {t.label}
            </button>
          );
        })}
      </div>

      <article className="admin-panel-card" style={{ padding: '30px 32px', display: 'flex', flexDirection: 'column', gap: 20, lineHeight: 1.7 }}>
        {doc === 'terms' && (
          <>
            <div>
              <span className="eyebrow">OCTION™ LEGAL</span>
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, textTransform: 'uppercase', margin: '10px 0 6px' }}>
                Terms of Service
              </h1>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 14 }}>
                By registering, bidding, or listing a 1-of-1 piece on OCTION™, you agree to the binding auction rules below.
              </p>
            </div>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>1. Pure 1-of-1 Auction Format</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                Every item listed on OCTION™ must be a genuine unique piece (1-of-1 custom garment, original artwork, handmade object, or verified rare collectible). Mass-produced replicas, counterfeit merchandise, and prohibited items are strictly banned and removed immediately.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>2. Binding Bids, Snipe Shield & Anti-Self-Bidding</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                All placed bids (manual or auto-proxy) are legally binding commitments to purchase if you hold the highest bid when the auction closes and any reserve price is met. Bids placed in the final 2 minutes automatically extend the clock by 2 minutes (Snipe Shield). Sellers are technically and contractually prohibited from bidding on their own listings or using shill accounts.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>3. Payment Window & Non-Payment Strikes</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                Winning bidders must settle payment via Paystack within the stated payment window (24 hours by default). Unpaid winning orders may be cancelled by Oction Admin, offered to the runner-up bidder, or relisted, and a non-payment strike will be recorded on the defaulting account. Repeat non-payment results in permanent account suspension.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>4. Fees & Seller Payouts</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                OCTION™ deducts a flat 10% platform commission from the final hammer price (sellers keep 90% net). Buyers pay the final hammer price plus tiered shipping and Hub handling fees displayed transparently before checkout. Seller payouts are held securely in escrow and released once Oction Hub confirms tracked delivery to the buyer.
              </p>
            </section>
          </>
        )}

        {doc === 'privacy' && (
          <>
            <div>
              <span className="eyebrow">OCTION™ DATA & SECURITY</span>
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, textTransform: 'uppercase', margin: '10px 0 6px' }}>
                Privacy Policy
              </h1>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 14 }}>
                How OCTION™ collects, protects, and uses your personal and transaction data.
              </p>
            </div>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>1. Information We Collect</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                We collect your account details (email, display handle, city, hashed password), auction activity (bids, watchlist, listings), delivery details provided at checkout (recipient name, phone/WhatsApp, shipping address), and optional seller payout bank information.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>2. Payment Security (Paystack PCI-DSS)</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                OCTION™ never stores your raw credit/debit card numbers or bank login credentials. All live payments are processed directly by Paystack under PCI-DSS security standards and verified via cryptographically signed HMAC-SHA512 webhooks.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>3. Private Buyer Shipping Addresses</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                Because OCTION™ operates Platform-Controlled Hub Delivery, sellers never see a buyer&apos;s home address or personal phone number. Sellers ship exclusively to the Oction Verification Hub; only Oction Hub staff and our courier partners access buyer shipping details to complete final delivery.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>4. Cookies, Data Deletion & Contact</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                We use secure, HttpOnly session cookies strictly for authentication and account security. To request account deletion or a copy of your data, email <strong style={{ color: 'var(--ink)' }}>support@oction.club</strong>.
              </p>
            </section>
          </>
        )}

        {doc === 'authenticity' && (
          <>
            <div>
              <span className="eyebrow">OCTION™ HUB GUARANTEE</span>
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, textTransform: 'uppercase', margin: '10px 0 6px' }}>
                Authenticity & Platform-Controlled Delivery
              </h1>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 14 }}>
                Every 1-of-1 piece passes through the Oction Verification & Logistics Hub before reaching the buyer.
              </p>
            </div>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>1. Five-Stage Hub Verification Pipeline</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                <strong>Stage 1 (Paid Escrow):</strong> Buyer completes Paystack checkout; funds are held safely by Oction.<br />
                <strong>Stage 2 (Seller → Hub):</strong> Seller ships the piece to the Oction Verification Hub (Lagos / London) with tracked inbound courier.<br />
                <strong>Stage 3 (Physical Inspection):</strong> Hub specialists verify the item matches listing photos, materials, dimensions, condition, and 1-of-1 provenance.<br />
                <strong>Stage 4 (Tracked Dispatch):</strong> Passed pieces are archivally repackaged and dispatched via tracked express courier to the buyer.<br />
                <strong>Stage 5 (Delivered & Payout):</strong> Upon confirmed buyer delivery, the 90% seller net payout is released.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>2. Digital Certificate of Authenticity (1/1 COA)</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                Each settled piece unlocks a unique serialized Oction 1-of-1 Certificate of Authenticity recording the creator, drop number, hammer price, settlement reference, and provenance history.
              </p>
            </section>
          </>
        )}

        {doc === 'refunds' && (
          <>
            <div>
              <span className="eyebrow">OCTION™ BUYER PROTECTION</span>
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, textTransform: 'uppercase', margin: '10px 0 6px' }}>
                Refunds, Cancellations & Disputes
              </h1>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 14 }}>
                Clear protection for both collectors and independent creators on every 1-of-1 sale.
              </p>
            </div>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>1. Automatic Full Refunds</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                Buyers receive a <strong>100% full refund</strong> (including shipping and handling fees) back to their original Paystack payment method if: (a) the seller fails to ship the piece to the Oction Hub within 5 business days of payment, or (b) the piece fails Oction Hub physical authenticity, condition, or description inspection.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>2. Final Sale After Hub Verification</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                Because every piece is a unique 1-of-1 work inspected in person at the Oction Hub prior to final dispatch, buyer remorse returns are not accepted once an item passes inspection and ships.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>3. Transit Damage & 48-Hour Dispute Window</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 13.5 }}>
                If a piece arrives damaged in transit or materially different from the Hub-inspected listing, open a message in <strong>Order Tracking & Delivery Help</strong> or email <strong style={{ color: 'var(--ink)' }}>support@oction.club</strong> with photos within <strong>48 hours</strong> of courier delivery. Escrow payout remains paused until Oction Support resolves the dispute.
              </p>
            </section>
          </>
        )}
      </article>
    </div>
  );
}
