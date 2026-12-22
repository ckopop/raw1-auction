# RAW1™ — 1OF1 Street Art & Custom Garm Auction

A full-stack real-time auction platform for one-of-a-kind physical pieces — custom hand-painted garments, street art canvases, tufted rugs, sculptural toys, skate decks, footwear, and bespoke jewelry — built with a bold Slawn-inspired neo-brutalist street-pop aesthetic.

## Features

- **Real User Accounts & Auth** — Email/password registration and sign-in powered by `crypto.scrypt` salted password hashes + signed `HttpOnly` JWT-style session cookies, unique auto-assigned Bidder Tags (`#408`, `#719`, etc.), and protected bidding/drop/chat endpoints.
- **Stripe + Paystack Dual Checkout** — Full settlement flow for won & Insta-Copped pieces supporting **Stripe** (USD global cards/Apple Pay) and **Paystack** (NGN cards, Bank Transfer, USSD). Works out-of-the-box in built-in sandbox mode, and switches automatically to live Stripe / Paystack REST APIs when `STRIPE_SECRET_KEY` or `PAYSTACK_SECRET_KEY` is added to `.env` (see `.env.example`).
- **Dark Warehouse & Poster Light Themes** — Neo-brutalist black borders, hard neon offset shadows, animated spray-paint marquee ticker, and one-click theme switching.
- **Real-Time Bidding Engine (SSE)** — Live updates across tabs via Server-Sent Events (`/api/stream`), dynamic auction increment ladder, reserve-price tracking, and instant **Insta-Cop (Buy Now)**.
- **Auto-Bid (Proxy) & 2-Minute Snipe Shield** — Confidential maximum auto-bidding that automatically defends your lead, plus automatic 2-minute anti-sniping extensions on late bids.
- **Live Floor Chat & Crowd Hype Reactions** — Per-drop real-time chat and animated hype reaction counters (`🔥 FIRE`, `💀 GRAIL`, `⚡ COP`, `👑 KING`) synced over SSE.
- **Drop a 1-of-1 Piece** — Upload real piece photography (`multer` multipart upload) or choose from street studio templates, set reserve/Insta-Cop prices and drop timers, and publish immediately.
- **Hype Bots & Bidder Tag Switcher** — Toggle simulated live floor bidding & crowd chat, trigger rival bids on demand, or switch between bidder tags (`#408`, `#719`, `#902`).
- **Printable 1-of-1 Street COA** — Digital Certificate of Ownership for every acquired work.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Lucide Icons, Custom Neo-Brutalist CSS
- **Backend:** Node.js, Express, Multer, Server-Sent Events (SSE), Atomic JSON Persistence

## Getting Started

```bash
npm install

# Development (API on :4000 + Vite HMR on :5173)
npm run dev

# Production build & run (serves app + API on http://127.0.0.1:4000)
npm run build
npm start
```
