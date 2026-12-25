import type { Lot } from '../types';
import { formatCurrency } from './format';

export function buildDropUrl(lotId: string): string {
  return `${window.location.origin}/drop/${encodeURIComponent(lotId)}`;
}

export function buildShareText(lot: Lot): string {
  return `Bid live on my 1-of-1 piece on OCTION™: ${lot.lotNumber} · ${lot.title} (currently ${formatCurrency(lot.currentBid)} — no copies, no restocks)`;
}

export async function copyDropLink(lotId: string): Promise<string> {
  const url = buildDropUrl(lotId);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(url);
    return url;
  }
  const ta = document.createElement('textarea');
  ta.value = url;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
  return url;
}

export async function triggerNativeOrCopyShare(lot: Lot): Promise<'shared' | 'copied'> {
  const url = buildDropUrl(lot.id);
  const text = buildShareText(lot);
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: `${lot.lotNumber} · ${lot.title}`, text, url });
      return 'shared';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return 'shared';
    }
  }
  await copyDropLink(lot.id);
  return 'copied';
}

export function getWhatsAppShareUrl(lot: Lot): string {
  const url = buildDropUrl(lot.id);
  const text = `${buildShareText(lot)} ${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function getXShareUrl(lot: Lot): string {
  const url = buildDropUrl(lot.id);
  const text = buildShareText(lot);
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
}
