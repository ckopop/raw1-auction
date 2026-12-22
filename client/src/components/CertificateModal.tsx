import { Printer, ShieldCheck, X } from 'lucide-react';
import type { Lot } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';

interface CertificateModalProps {
  lot: Lot;
  onClose: () => void;
}

export function CertificateModal({ lot, onClose }: CertificateModalProps) {
  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet certificate" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="eyebrow" style={{ background: '#0d0d0d', color: '#c8ff2e' }}>
            VERIFIED 1/1 STREET COA
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-secondary" onClick={() => window.print()}>
              <Printer size={14} />
              <span>Print / PDF</span>
            </button>
            <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="cert-printable">
          <div className="cert-frame">
            <div className="cert-seal">1/1</div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.14em',
                color: 'var(--red)',
                textTransform: 'uppercase',
              }}
            >
              OCTION™ // OFFICIAL NO-COPIES REGISTRY
            </div>

            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 34,
                fontWeight: 800,
                textTransform: 'uppercase',
                margin: '12px 0 6px',
                lineHeight: 1.05,
              }}
            >
              1-OF-1 OWNERSHIP CERTIFICATE
            </h2>
            <p style={{ margin: '0 0 22px', fontSize: 13.5, fontWeight: 600, color: 'var(--ink-muted)' }}>
              Verified original. Never reproduced. Sole physical ownership locked via Oction Platform Hub.
            </p>

            <div
              style={{
                display: 'flex',
                gap: 20,
                alignItems: 'center',
                textAlign: 'left',
                background: '#f3efe6',
                padding: 16,
                border: '3px solid var(--ink)',
                boxShadow: '4px 4px 0 var(--ink)',
                marginBottom: 22,
              }}
            >
              <img
                src={lot.imageUrl}
                alt={lot.title}
                style={{ width: 92, height: 120, objectFit: 'cover', border: '2.5px solid var(--ink)' }}
              />
              <div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 700, color: 'var(--cobalt)' }}>
                  {lot.lotNumber} // {lot.edition}
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, textTransform: 'uppercase', lineHeight: 1.1 }}>
                  {lot.title}
                </div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, fontWeight: 700, color: 'var(--ink-muted)', marginTop: 4 }}>
                  BY {lot.creator.toUpperCase()} · {lot.origin.toUpperCase()} ({lot.year})
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginTop: 6 }}>
                  {lot.materials}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 14,
                textAlign: 'left',
                borderTop: '2.5px dashed var(--ink)',
                borderBottom: '2.5px dashed var(--ink)',
                padding: '16px 0',
                marginBottom: 20,
              }}
            >
              <div>
                <div className="metric-label">Copped By</div>
                <div style={{ fontWeight: 800, fontSize: 14 }}>
                  {lot.leadingBidderName || 'Collector'} ({lot.leadingPaddle})
                </div>
              </div>
              <div>
                <div className="metric-label">Hammer Price</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 17 }}>
                  {formatCurrency(lot.currentBid)}
                </div>
              </div>
              <div>
                <div className="metric-label">Locked On</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, fontWeight: 700 }}>{formatDateTime(lot.endTime)}</div>
              </div>
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
                fontWeight: 700,
                color: '#0b0b0e',
                background: 'var(--lime)',
                border: '2.5px solid #0b0b0e',
                boxShadow: '3px 3px 0 #0b0b0e',
                padding: '7px 14px',
              }}
            >
              <ShieldCheck size={15} />
              <span>
                STAMPED & VERIFIED · {lot.certificateId}
                {lot.paymentStatus === 'paid' && lot.paymentProvider
                  ? ` · PAID (${lot.paymentProvider.toUpperCase()})`
                  : ''}
              </span>
            </div>
            {lot.paymentReference && (
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#45423d', marginTop: 10 }}>
                PAYMENT REF: {lot.paymentReference}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
