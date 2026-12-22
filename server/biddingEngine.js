import crypto from 'node:crypto';

export function getMinIncrement(price) {
  if (price < 500) return 25;
  if (price < 2000) return 50;
  if (price < 5000) return 100;
  if (price < 15000) return 250;
  if (price < 50000) return 500;
  return 1000;
}

export function getNextMinimumBid(lot) {
  if (!lot.bids || lot.bids.length === 0) {
    return lot.startingPrice;
  }
  return lot.currentBid + getMinIncrement(lot.currentBid);
}

export function getLeadingBid(lot) {
  if (!lot.bids || lot.bids.length === 0) return null;
  return lot.bids[lot.bids.length - 1];
}

export function sanitizeLotForClient(lot, collectorId = '') {
  const leading = getLeadingBid(lot);
  const reserveMet =
    lot.reservePrice == null ||
    (lot.bids.length > 0 && lot.currentBid >= lot.reservePrice);
  const myProxy = collectorId && lot.proxyBids ? lot.proxyBids[collectorId] : null;
  const { proxyBids, ...rest } = lot;

  return {
    ...rest,
    images:
      Array.isArray(lot.images) && lot.images.length > 0
        ? lot.images
        : [lot.imageUrl],
    bidCount: lot.bids.length,
    minIncrement: getMinIncrement(lot.bids.length > 0 ? lot.currentBid : lot.startingPrice),
    nextMinimumBid: getNextMinimumBid(lot),
    reserveMet,
    leadingBidderId: leading ? leading.bidderId : null,
    leadingBidderName: leading ? leading.bidderName : null,
    leadingPaddle: leading ? leading.paddle : null,
    watcherCount: Array.isArray(lot.watchers) ? lot.watchers.length : 0,
    isWatching: Boolean(collectorId && Array.isArray(lot.watchers) && lot.watchers.includes(collectorId)),
    myMaxBid: myProxy ? myProxy.maxAmount : null,
    hasActiveProxy: Boolean(proxyBids && Object.keys(proxyBids).length > 0),
    paymentStatus: lot.paymentStatus || (lot.status === 'sold' ? 'pending_payment' : 'unpaid'),
    paymentProvider: lot.paymentProvider || null,
    paymentReference: lot.paymentReference || null,
    paidAt: lot.paidAt || null,
  };
}

/**
 * Places a manual or proxy (auto-bid) bid on a lot, resolving competing proxy bids
 * and applying 2-minute anti-sniping soft-close extensions.
 */
export function executeBid(lot, { bidderId, bidderName, paddle, amount, mode = 'manual' }) {
  const now = Date.now();
  if (lot.status !== 'live') {
    return { ok: false, error: 'This auction lot is no longer open for bidding.' };
  }
  if (now >= lot.endTime) {
    return { ok: false, error: 'Bidding time for this lot has expired.' };
  }

  const numericAmount = Math.round(Number(amount));
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { ok: false, error: 'Please enter a valid bid amount.' };
  }

  if (!lot.proxyBids) lot.proxyBids = {};

  const leading = getLeadingBid(lot);
  const nextMin = getNextMinimumBid(lot);

  // If the current leader wants to raise their own proxy ceiling without raising the floor
  if (leading && leading.bidderId === bidderId && mode === 'proxy') {
    const existingMax = lot.proxyBids[bidderId]?.maxAmount ?? lot.currentBid;
    if (numericAmount <= existingMax) {
      return {
        ok: false,
        error: `Your current maximum auto-bid is already $${existingMax.toLocaleString()}. Enter a higher ceiling to increase it.`,
      };
    }
    lot.proxyBids[bidderId] = {
      maxAmount: numericAmount,
      bidderName,
      paddle,
      placedAt: now,
    };
    return {
      ok: true,
      proxyOnlyUpdate: true,
      extended: false,
      newBids: [],
      outbidUserIds: [],
      statusMessage: `Maximum auto-bid raised to $${numericAmount.toLocaleString()}. You remain the leading bidder at $${lot.currentBid.toLocaleString()}.`,
    };
  }

  if (numericAmount < nextMin) {
    return {
      ok: false,
      error: `Minimum valid bid is $${nextMin.toLocaleString()} (increment $${getMinIncrement(lot.currentBid).toLocaleString()}).`,
    };
  }

  const newBids = [];
  const outbidSet = new Set();

  // Record incoming proxy ceiling if mode is proxy
  if (mode === 'proxy') {
    lot.proxyBids[bidderId] = {
      maxAmount: numericAmount,
      bidderName,
      paddle,
      placedAt: now,
    };
  }

  // Case 1: No existing bids yet
  if (!leading) {
    const openingBidAmount = mode === 'proxy' ? lot.startingPrice : numericAmount;
    const bidEntry = {
      id: `bid-${crypto.randomUUID().slice(0, 8)}`,
      bidderId,
      bidderName,
      paddle,
      amount: openingBidAmount,
      type: mode === 'proxy' ? 'auto' : 'manual',
      timestamp: now,
    };
    lot.bids.push(bidEntry);
    lot.currentBid = openingBidAmount;
    newBids.push(bidEntry);
  } else {
    // Case 2: Competing against an existing leading bidder
    const prevLeaderId = leading.bidderId;
    const prevLeaderProxy = lot.proxyBids[prevLeaderId];
    const prevLeaderMax = prevLeaderProxy ? prevLeaderProxy.maxAmount : lot.currentBid;

    if (prevLeaderId === bidderId) {
      // Leader explicitly placing a higher manual bid (e.g., trying to hit reserve)
      const bidEntry = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        bidderId,
        bidderName,
        paddle,
        amount: numericAmount,
        type: 'manual',
        timestamp: now,
      };
      lot.bids.push(bidEntry);
      lot.currentBid = numericAmount;
      newBids.push(bidEntry);
    } else if (prevLeaderMax >= numericAmount) {
      // Existing leader's proxy bid defends the lead!
      // First record the challenger's bid
      const challengerBid = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        bidderId,
        bidderName,
        paddle,
        amount: numericAmount,
        type: mode === 'proxy' ? 'auto' : 'manual',
        timestamp: now,
      };
      lot.bids.push(challengerBid);
      lot.currentBid = numericAmount;
      newBids.push(challengerBid);

      // If existing leader's max strictly exceeds challenger, or ties (earlier proxy wins ties in auction houses)
      const counterAmount = Math.min(
        prevLeaderMax,
        numericAmount + getMinIncrement(numericAmount)
      );
      const finalCounter = counterAmount > numericAmount ? counterAmount : prevLeaderMax;

      const defenseBid = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        bidderId: prevLeaderId,
        bidderName: prevLeaderProxy.bidderName,
        paddle: prevLeaderProxy.paddle,
        amount: finalCounter,
        type: 'auto',
        timestamp: now + 1,
      };
      lot.bids.push(defenseBid);
      lot.currentBid = finalCounter;
      newBids.push(defenseBid);
      outbidSet.add(bidderId);
    } else {
      // Challenger beats the existing leader (and their proxy ceiling if any)
      let winningPrice;
      if (mode === 'proxy') {
        if (prevLeaderMax > lot.currentBid) {
          // Existing proxy fought up to its ceiling first
          const rivalFinalBid = {
            id: `bid-${crypto.randomUUID().slice(0, 8)}`,
            bidderId: prevLeaderId,
            bidderName: prevLeaderProxy.bidderName,
            paddle: prevLeaderProxy.paddle,
            amount: prevLeaderMax,
            type: 'auto',
            timestamp: now,
          };
          lot.bids.push(rivalFinalBid);
          lot.currentBid = prevLeaderMax;
          newBids.push(rivalFinalBid);

          winningPrice = Math.min(
            numericAmount,
            prevLeaderMax + getMinIncrement(prevLeaderMax)
          );
        } else {
          winningPrice = nextMin;
        }
      } else {
        // Manual bid directly at numericAmount
        winningPrice = numericAmount;
      }

      const winBid = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        bidderId,
        bidderName,
        paddle,
        amount: winningPrice,
        type: mode === 'proxy' ? 'auto' : 'manual',
        timestamp: now + 1,
      };
      lot.bids.push(winBid);
      lot.currentBid = winningPrice;
      newBids.push(winBid);
      outbidSet.add(prevLeaderId);
    }
  }

  // Anti-sniping soft close: extend by 2 minutes if bid placed within final 2 minutes
  let extended = false;
  const remaining = lot.endTime - now;
  const SOFT_CLOSE_WINDOW = 2 * 60 * 1000;
  if (remaining > 0 && remaining <= SOFT_CLOSE_WINDOW) {
    lot.endTime = now + SOFT_CLOSE_WINDOW;
    lot.extensionsCount = (lot.extensionsCount || 0) + 1;
    extended = true;
  }

  const finalLeader = getLeadingBid(lot);
  const callerWonLead = finalLeader && finalLeader.bidderId === bidderId;

  let statusMessage = '';
  if (callerWonLead) {
    statusMessage =
      mode === 'proxy'
        ? `You lead at $${lot.currentBid.toLocaleString()} (auto-bid active up to $${numericAmount.toLocaleString()}).`
        : `Bid confirmed! You are now the highest bidder at $${lot.currentBid.toLocaleString()}.`;
  } else {
    statusMessage = `Instantly outbid by an existing maximum auto-bid! Current high bid is now $${lot.currentBid.toLocaleString()}.`;
  }

  return {
    ok: true,
    proxyOnlyUpdate: false,
    extended,
    newBids,
    outbidUserIds: Array.from(outbidSet),
    callerWonLead,
    statusMessage,
  };
}

export function executeBuyNow(lot, { bidderId, bidderName, paddle }) {
  const now = Date.now();
  if (lot.status !== 'live') {
    return { ok: false, error: 'This lot is no longer available.' };
  }
  if (!lot.buyNowPrice) {
    return { ok: false, error: 'Instant Buy Now is not offered on this lot.' };
  }
  if (lot.currentBid >= lot.buyNowPrice) {
    return { ok: false, error: 'Bidding has already surpassed the Buy Now price.' };
  }

  const prevLeader = getLeadingBid(lot);
  const outbidUserIds =
    prevLeader && prevLeader.bidderId !== bidderId ? [prevLeader.bidderId] : [];

  const buyBid = {
    id: `buy-${crypto.randomUUID().slice(0, 8)}`,
    bidderId,
    bidderName,
    paddle,
    amount: lot.buyNowPrice,
    type: 'buy-now',
    timestamp: now,
  };

  lot.bids.push(buyBid);
  lot.currentBid = lot.buyNowPrice;
  lot.status = 'sold';
  lot.endTime = now;

  return {
    ok: true,
    buyBid,
    outbidUserIds,
    statusMessage: `Acquired via Buy Now for $${lot.buyNowPrice.toLocaleString()}!`,
  };
}
