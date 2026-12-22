import { useState } from 'react';
import { RotateCcw, UserCheck, X } from 'lucide-react';
import type { CollectorProfile } from '../types';

interface ProfileModalProps {
  collector: CollectorProfile;
  presets: CollectorProfile[];
  onSave: (profile: CollectorProfile) => void;
  onResetDemo: () => Promise<void>;
  onClose: () => void;
}

export function ProfileModal({
  collector,
  presets,
  onSave,
  onResetDemo,
  onClose,
}: ProfileModalProps) {
  const [name, setName] = useState(collector.name);
  const [paddle, setPaddle] = useState(collector.paddle);
  const [city, setCity] = useState(collector.city);
  const [resetting, setResetting] = useState(false);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      id: collector.id,
      name: name.trim() || '@collector',
      paddle: paddle.trim().startsWith('#') ? paddle.trim() : `#${paddle.trim() || '408'}`,
      city: city.trim() || 'London',
    });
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
            <span className="eyebrow" style={{ background: '#0d0d0d', color: '#c8ff2e' }}>
              BIDDER PASS
            </span>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 26, margin: '6px 0 0', fontWeight: 800, textTransform: 'uppercase' }}>
              Your Tag & Handle
            </h2>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="form-body">
          <div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', marginBottom: 8 }}>
              Switch Bidder Tag (test live head-to-head bid wars!)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`chip ${collector.id === p.id ? 'active' : ''}`}
                  onClick={() => {
                    onSave(p);
                    onClose();
                  }}
                >
                  <strong style={{ fontFamily: 'var(--font-mono)', marginRight: 6 }}>{p.paddle}</strong>
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14, borderTop: '2.5px dashed var(--ink)', paddingTop: 18 }}>
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="p-name">Handle / Crew Name</label>
                <input id="p-name" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="p-paddle">Tag Number</label>
                <input id="p-paddle" value={paddle} onChange={(e) => setPaddle(e.target.value)} />
              </div>
            </div>

            <div className="field">
              <label htmlFor="p-city">City</label>
              <input id="p-city" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>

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

              <button type="submit" className="btn-primary">
                <UserCheck size={15} />
                <span>Lock In Tag</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
