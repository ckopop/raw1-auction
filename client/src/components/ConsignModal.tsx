import { useRef, useState } from 'react';
import { Flame, ImagePlus, Upload, X } from 'lucide-react';
import type { CollectorProfile } from '../types';
import { compressDropImages, formatBytes } from '../utils/imageCompress';
import { formatMoney, type CurrencyRates } from '../utils/format';
import type { DisplayCurrency } from '../types';
import { Disclosure } from './Disclosure';

interface ConsignModalProps {
  categories: string[];
  collector: CollectorProfile;
  currency: DisplayCurrency;
  rates: CurrencyRates;
  onClose: () => void;
  onSubmit: (formData: FormData) => Promise<void>;
}

const PRESET_PLATES = [
  { label: 'Painted Leather Jacket', url: '/lots/street-jacket.svg' },
  { label: 'Raw Aerosol Canvas', url: '/lots/slawn-canvas.svg' },
  { label: '600GSM Hoodie', url: '/lots/airbrush-hoodie.svg' },
  { label: 'Painted Chair', url: '/lots/street-chair.svg' },
  { label: 'Crown Signet Ring', url: '/lots/crown-ring.svg' },
];

export function ConsignModal({
  categories,
  collector,
  currency,
  rates,
  onClose,
  onSubmit,
}: ConsignModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([PRESET_PLATES[0].url]);
  const [selectedPreset, setSelectedPreset] = useState<string>(PRESET_PLATES[0].url);
  const [compressing, setCompressing] = useState(false);
  const [compressionNote, setCompressionNote] = useState<string | null>(null);

  const mult =
    currency === 'NGN'
      ? rates.ngnRate
      : currency === 'GBP'
        ? rates.gbpRate
        : currency === 'EUR'
          ? rates.eurRate
          : 1;
  const currencySymbol =
    currency === 'NGN' ? '₦' : currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : '$';
  const defaultStartLocal = currency === 'NGN' ? '150000' : String(Math.round(100 * mult));

  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('');
  const [category, setCategory] = useState(categories[0] || 'Customs & Garms');
  const [origin, setOrigin] = useState(collector.city || 'Lagos');
  const [year, setYear] = useState('2026');
  const [edition] = useState('1 OF 1 — NO COPIES');
  const [materials, setMaterials] = useState('');
  const [dimensions, setDimensions] = useState('');
  const [condition, setCondition] = useState('DS / Fresh Off Studio Wall');
  const [description, setDescription] = useState('');
  const [provenanceNote, setProvenanceNote] = useState('');
  const [startingPrice, setStartingPrice] = useState(defaultStartLocal);
  const [reservePrice, setReservePrice] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('1440');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enteredStart = Math.max(0, Number(startingPrice) || 0);
  const canonicalStartUsd = Math.max(50, Math.round(enteredStart / mult));
  const estCommission = Math.round(canonicalStartUsd * 0.10);
  const estNetPayout = canonicalStartUsd - estCommission;

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const rawFiles = Array.from(e.target.files || []).slice(0, 5);
    if (rawFiles.length === 0) return;
    setCompressing(true);
    setCompressionNote(null);
    try {
      const { files, originalTotal, compressedTotal } = await compressDropImages(rawFiles);
      setImageFiles(files);
      setPreviewUrls(files.map((f) => URL.createObjectURL(f)));
      if (compressedTotal < originalTotal) {
        setCompressionNote(
          `Optimized for fast upload: ${formatBytes(originalTotal)} → ${formatBytes(compressedTotal)}`
        );
      } else {
        setCompressionNote(`Total upload size: ${formatBytes(compressedTotal)}`);
      }
    } finally {
      setCompressing(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim() || !creator.trim()) {
      setError('Drop a piece title and artist / designer name first.');
      return;
    }

    const fd = new FormData();
    if (imageFiles.length > 0) {
      for (const f of imageFiles) {
        fd.append('images', f);
      }
    } else {
      fd.append('imageUrl', selectedPreset);
    }
    fd.append('title', title.trim());
    fd.append('creator', creator.trim());
    fd.append('category', category);
    fd.append('origin', origin.trim());
    fd.append('year', year.trim());
    fd.append('edition', edition.trim());
    fd.append('materials', materials.trim() || 'Hand-worked 1-of-1 materials');
    fd.append('dimensions', dimensions.trim() || 'Custom 1-of-1 sizing');
    fd.append('condition', condition);
    fd.append('description', description.trim());
    fd.append('provenanceNote', provenanceNote.trim());
    fd.append('startingPrice', String(canonicalStartUsd));
    if (reservePrice.trim()) {
      const enteredRes = Number(reservePrice);
      if (Number.isFinite(enteredRes) && enteredRes > 0) {
        fd.append('reservePrice', String(Math.round(enteredRes / mult)));
      }
    }
    fd.append('durationMinutes', durationMinutes);
    fd.append('consignorId', collector.id);
    fd.append('consignorName', collector.name);

    setSubmitting(true);
    try {
      await onSubmit(fd);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to drop piece.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="eyebrow">
              <Flame size={12} />
              <span>SUBMIT TO THE FLOOR</span>
            </span>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 26, margin: '6px 0 0', fontWeight: 800, textTransform: 'uppercase' }}>
              Drop a 1-of-1 Piece
            </h2>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="form-body" onSubmit={handleSubmit}>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <div className="upload-dropzone" onClick={() => fileRef.current?.click()}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
                <img src={previewUrls[0]} alt="Piece preview" className="upload-preview" />
                {previewUrls.length > 1 && (
                  <div style={{ display: 'flex', gap: 4 }}>
                    {previewUrls.slice(1, 5).map((u, idx) => (
                      <img
                        key={idx}
                        src={u}
                        alt={`Angle ${idx + 2}`}
                        style={{ width: 22, height: 22, objectFit: 'cover', border: '1.5px solid var(--border)' }}
                      />
                    ))}
                  </div>
                )}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', gap: 7, textTransform: 'uppercase' }}>
                  <Upload size={15} color="#ff3b1f" />
                  <span>
                    {compressing
                      ? 'Optimizing Photos for Fast Upload…'
                      : imageFiles.length > 0
                        ? `${imageFiles.length} Photo${imageFiles.length > 1 ? 's' : ''} Ready (Up to 5)`
                        : 'Upload Multiple Photos of Your 1/1 Piece (Up to 5)'}
                  </span>
                </div>
                <p style={{ margin: '4px 0 10px', fontSize: 12.5, color: 'var(--ink-muted)', fontWeight: 500 }}>
                  {compressionNote
                    ? compressionNote
                    : 'Auto-compresses phone photos to crisp WebP for fast uploads — or pick a studio plate below.'}
                </p>
                <div
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {PRESET_PLATES.map((p) => (
                    <button
                      key={p.url}
                      type="button"
                      className={`chip ${imageFiles.length === 0 && selectedPreset === p.url ? 'active' : ''}`}
                      style={{ padding: '4px 9px', fontSize: 10.5 }}
                      onClick={() => {
                        setImageFiles([]);
                        setSelectedPreset(p.url);
                        setPreviewUrls([p.url]);
                      }}
                    >
                      <ImagePlus size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="c-title">Piece Title *</label>
              <input
                id="c-title"
                required
                placeholder='e.g. "NO SLEEP" Hand-Painted Hoodie'
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="c-creator">Artist / Designer / Brand *</label>
              <input
                id="c-creator"
                required
                placeholder="e.g. @tunde.raw"
                value={creator}
                onChange={(e) => setCreator(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="c-cat">Category</label>
              <select id="c-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="c-dur">Auction Duration</label>
              <select
                id="c-dur"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
              >
                <option value="1440">24 Hours (1 Day)</option>
                <option value="4320">3 Days (Standard)</option>
                <option value="7200">5 Days (Standard)</option>
                <option value="10080">7 Days (Standard)</option>
                <option value="180">3 Hours (Quick Drop)</option>
                <option value="5">5 Minutes (Flash Test)</option>
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="c-start">
                Starting Bid ({currencySymbol} {currency}) *
              </label>
              <input
                id="c-start"
                type="number"
                min={Math.round(50 * mult)}
                required
                value={startingPrice}
                onChange={(e) => setStartingPrice(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="c-origin">City / Origin</label>
              <input
                id="c-origin"
                placeholder="e.g. Lagos / London / NYC"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
              />
            </div>
          </div>

          <Disclosure title="Optional Details & Reserve" meta="Story · Materials · Size · Reserve">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="field">
                <label htmlFor="c-desc">The Story</label>
                <textarea
                  id="c-desc"
                  rows={2}
                  placeholder="How was it made and why is it 1-of-1?"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="c-mat">Materials</label>
                  <input
                    id="c-mat"
                    placeholder="e.g. 600gsm cotton, acrylic"
                    value={materials}
                    onChange={(e) => setMaterials(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="c-dim">Sizing / Dimensions</label>
                  <input
                    id="c-dim"
                    placeholder="e.g. Boxy XL / 120 × 100 cm"
                    value={dimensions}
                    onChange={(e) => setDimensions(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid-3">
                <div className="field">
                  <label htmlFor="c-res">Reserve Price ({currencySymbol} {currency})</label>
                  <input
                    id="c-res"
                    type="number"
                    placeholder="Optional minimum"
                    value={reservePrice}
                    onChange={(e) => setReservePrice(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="c-cond">Condition</label>
                  <input id="c-cond" value={condition} onChange={(e) => setCondition(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="c-year">Year</label>
                  <input id="c-year" value={year} onChange={(e) => setYear(e.target.value)} />
                </div>
              </div>

              <div className="field">
                <label htmlFor="c-prov">Provenance Note</label>
                <input
                  id="c-prov"
                  placeholder="e.g. Painted live at Lagos pop-up"
                  value={provenanceNote}
                  onChange={(e) => setProvenanceNote(e.target.value)}
                />
              </div>
            </div>
          </Disclosure>

          <div className="banner-notice neutral" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: 12 }}>
              <strong>90% Seller Payout</strong> · Est. net at opening:{' '}
              <strong>{formatMoney(estNetPayout, currency, rates)}</strong> (10% fee:{' '}
              {formatMoney(estCommission, currency, rates)})
            </div>
          </div>

          {error && <div className="banner-notice live">{error}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 6 }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              <Flame size={15} />
              <span>{submitting ? 'DROPPING…' : 'DROP TO LIVE FLOOR'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
