# OCTION™ — 1-of-1 Unique Pieces Auction Platform

A full-stack real-time global auction platform built exclusively for unique, one-of-a-kind physical pieces — clothing, street art, tufted rugs, sculptural objects, skate decks, footwear, and bespoke collectibles — powered by a bold Slawn-inspired Dark Warehouse / Poster Light neo-brutalist UI.

## Core Model (Oction Product Foundation)

- **1-of-1 Focus:** Open worldwide supply for unique / one-of-a-kind pieces only.
- **Exact Money Flow & Fee Logic:**
  - **10% Commission:** Deducted from the final hammer price (`sellerPayout = finalPrice * 0.90`).
  - **Buyer Pays:** `finalPrice + actualShipping + handlingFee` (tiered: \$12+\$3 ≤ \$120 · \$18+\$4 ≤ \$450 · \$35+\$8 > \$450).
  - **Platform Revenue:** `10% commission + handlingFee`.
- **Platform-Controlled Delivery:** After Paystack payment, the seller ships to the Oction Verification & Logistics Hub → Oction inspects & packages the piece → generates tracked buyer shipping → releases 90% seller payout upon delivery.

## Key Features

- **Real User Accounts & Auth** — `crypto.scrypt` salted password hashes + signed `HttpOnly` session cookies, unique Bidder Tags (`#408`, `#719`), and Admin role support.
- **Seller Tools** — Multi-photo uploads (up to 5 photos), 3/5/7-day standard auction durations, Active/Sold/Unsold listing views, live **Seller Earnings after 10% commission**, and Hub shipment tracking.
- **Buyer Tools & Paystack Checkout** — Live SSE bidding, watchlist, multi-photo gallery inspection, Paystack Checkout (Cards, Instant Bank Transfer, USSD in NGN `₦` / USD `$`), 5-stage **Order Tracking**, and direct **Delivery Messaging**.
- **Admin Panel** — Platform revenue & GMV KPIs, Hub delivery stage management (confirm receipt → generate buyer tracking label → mark delivered & release 90% payout), user overview, and listing moderation.

## Getting Started

```bash
npm install

# Development (API on :4000 + Vite HMR on :5173)
npm run dev

# Production build & run (serves app + API on http://127.0.0.1:4000)
npm run build
npm start
```

See `.env.example` to connect your live `PAYSTACK_SECRET_KEY`.
