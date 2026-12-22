import type { ActivityItem, ChatComment, Lot, LotReactions, ReactionKey, SortOption, StatusFilter } from './types';

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchMeta() {
  const res = await fetch('/api/meta');
  return handleJson<{ categories: string[]; liveFloorEnabled: boolean; serverTime: number }>(res);
}

export async function fetchLots(params: {
  category?: string;
  status?: StatusFilter;
  q?: string;
  sort?: SortOption;
  collectorId?: string;
}) {
  const sp = new URLSearchParams();
  if (params.category && params.category !== 'All') sp.set('category', params.category);
  if (params.status && params.status !== 'all') sp.set('status', params.status);
  if (params.q && params.q.trim()) sp.set('q', params.q.trim());
  if (params.sort && params.sort !== 'curated') sp.set('sort', params.sort);
  if (params.collectorId) sp.set('collectorId', params.collectorId);

  const res = await fetch(`/api/lots?${sp.toString()}`);
  return handleJson<{ lots: Lot[]; totalCount: number; liveCount: number; serverTime: number }>(res);
}

export async function fetchLot(id: string, collectorId?: string) {
  const q = collectorId ? `?collectorId=${encodeURIComponent(collectorId)}` : '';
  const res = await fetch(`/api/lots/${encodeURIComponent(id)}${q}`);
  return handleJson<{ lot: Lot; serverTime: number }>(res);
}

export async function placeBid(
  lotId: string,
  payload: {
    bidderId: string;
    bidderName: string;
    paddle: string;
    amount: number;
    mode: 'manual' | 'proxy';
  }
) {
  const res = await fetch(`/api/lots/${encodeURIComponent(lotId)}/bids`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{
    lot: Lot;
    extended: boolean;
    callerWonLead: boolean;
    statusMessage: string;
  }>(res);
}

export async function executeBuyNow(
  lotId: string,
  payload: { bidderId: string; bidderName: string; paddle: string }
) {
  const res = await fetch(`/api/lots/${encodeURIComponent(lotId)}/buy-now`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ lot: Lot; statusMessage: string }>(res);
}

export async function toggleWatchLot(lotId: string, collectorId: string) {
  const res = await fetch(`/api/lots/${encodeURIComponent(lotId)}/watch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ collectorId }),
  });
  return handleJson<{ lot: Lot }>(res);
}

export async function simulateRivalBid(lotId: string, collectorId: string) {
  const res = await fetch(`/api/lots/${encodeURIComponent(lotId)}/simulate-bid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ collectorId }),
  });
  return handleJson<{
    lot: Lot;
    rival: { id: string; name: string; paddle: string; city: string };
    extended: boolean;
  }>(res);
}

export async function consignNewLot(formData: FormData) {
  const res = await fetch('/api/lots', {
    method: 'POST',
    body: formData,
  });
  return handleJson<{ lot: Lot }>(res);
}

export async function fetchActivity() {
  const res = await fetch('/api/activity');
  return handleJson<{ activity: ActivityItem[] }>(res);
}

export async function setLiveFloorMode(enabled: boolean) {
  const res = await fetch('/api/floor-mode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  return handleJson<{ liveFloorEnabled: boolean }>(res);
}

export async function resetDemoCatalogue() {
  const res = await fetch('/api/reset-demo', { method: 'POST' });
  return handleJson<{ ok: boolean; count: number }>(res);
}

export async function postRoomChat(
  lotId: string,
  payload: { senderId: string; senderName: string; paddle: string; text: string }
) {
  const res = await fetch(`/api/lots/${encodeURIComponent(lotId)}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ comment: ChatComment }>(res);
}

export async function sendHypeReaction(
  lotId: string,
  payload: { reaction: ReactionKey; paddle: string; senderName: string }
) {
  const res = await fetch(`/api/lots/${encodeURIComponent(lotId)}/react`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ lotId: string; reaction: ReactionKey; count: number; reactions: LotReactions }>(res);
}
