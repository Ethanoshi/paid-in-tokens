# Paid in Tokens

**Know what a token payment is worth before you say yes.**

Paid in Tokens shows what a token payment on Solana is really worth: the paper value, what you can actually sell it for, how to exit in stages, and a dry run of that exit on Solana mainnet.

This is my second hackathon project, built for the **Long Tail** hackathon by CoinGecko and Superteam.
Track: **Trading & Financial Markets**. Built by Ethan Satoshi ([@Ethanoshi](https://x.com/Ethanoshi)). Data by [CoinGecko API](https://www.coingecko.com/en/api).

> Read-only tool. Nothing is signed or sent. Not financial advice.

## Demo videos (X posts)

1. The idea: [$87.8M market cap, $22.5K of DEX liquidity](https://x.com/Ethanoshi/status/2131781540346769522)
2. It works, with real data on Solana: [Paid in Tokens works](https://x.com/Ethanoshi/status/2132440124025893277)
3. Full demo, results and lessons: [My second hackathon project is done](https://x.com/Ethanoshi/status/2132593174191427869)

![Offer check](screenshots/1-offer-check.png)

## The problem

Creators, KOLs, contractors and contributors are often paid in a project's own token. The offer is quoted in dollars at the screen price: "$5,000 in $TOKEN". But price x amount is not what you can take home:

- on thin Solana tokens, selling the whole payment moves the price against you
- the issuer may still hold mint or freeze authority
- most of the supply may sit in ten wallets
- the price may have bled since the day you were paid

Nobody checks this before saying yes. Paid in Tokens does, in about ten seconds, from live data.

**What the built-in study found** (run 2026-12-12 22:13 to 22:16 JST, 60 Solana-native tokens with a $2M to $200M CoinGecko market cap): selling a $10,000 payment lost a median **2.61%**, but **18 of 60** lost 5% or more, **14** lost 10% or more and **5** had no full sell route. One token had an $87.8M market cap and $22.5K of DEX liquidity; a $10K sell lost 36.5%. Full table in the app's Study tab and in `data/study.json`.

## Features

1. **Offer check.** Paste a token mint and the offer (USD value or token amount). You get:
   - *On paper*: amount x CoinGecko onchain price
   - *Sell all of it now*: a live Jupiter quote for the full amount to USDC, and the haircut
   - *Sell in stages*: the biggest chunk that sells within 1% of a small $50 reference trade, capped at 10% of 24h volume per day, with the estimated net and number of days
   - plain-English warnings: haircut, payment vs daily volume and DEX liquidity, mint and freeze authority (read from the mint account on Solana), top-10 holder share, price history
   - a sell-size ladder (5% to 100% of the offer), the price history of the most traded pool, and where the token trades
2. **Payment receipt.** Paste the payment transaction signature. The app reads the transaction from Solana, finds the token you received, prices it at the minute it landed (CoinGecko pool OHLCV), then compares with today's paper value and a live sell quote. One click turns it into an exit plan.
3. **Exit plan + mainnet dry run.** For a wallet that holds the token, the app builds the real Jupiter swap transaction for chunk 1 of the plan and runs `simulateTransaction` on Solana mainnet. It reports success or failure, compute units and the USDC the wallet would receive, next to the quote. Nothing is signed or sent.
4. **Study of 60 Solana tokens.** `npm run study` runs the offer check at $1,000 and $10,000 across a sample of Solana tokens and saves the results the Study tab shows.

## How CoinGecko API is used

CoinGecko data drives every number on the page except the sell quotes.

| Endpoint | Used for |
|---|---|
| `/onchain/networks/solana/tokens/{mint}` | price (paper value), market cap, total DEX reserve, 24h volume, decimals |
| `/onchain/networks/solana/tokens/{mint}/pools` | every pool: liquidity, 24h volume, DEX; picks the most traded pool for history |
| `/onchain/networks/solana/tokens/{mint}/info` | holder count, top-10 share, CoinGecko's mint/freeze flags (cross-checked against chain), GT score |
| `/onchain/networks/solana/pools/{pool}/ohlcv/day` | 7/30/90-day change, every 30-day holding outcome, typical daily move, chart |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` (fallback `hour`, `day`) with `before_timestamp` | price at the minute a payment landed |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | dev helper that finds a sample payment transaction |
| `/coins/markets?category=solana-ecosystem`, `/coins/list?include_platform=true` | study universe and Solana mints |

The key stays on the server (`.env`); the browser never sees it. Responses are cached on disk for 1 to 60 minutes.

## How Solana is used

- **Onchain reads (JSON-RPC, no keys):** `getAccountInfo` on the mint (mint authority, freeze authority, token program), `getTransaction` to parse a payment from pre/post token balances, `getTokenAccountsByOwner` for a wallet's balance.
- **Solana DEX liquidity:** live Jupiter quotes (`/swap/v1/quote`) across Solana pools for every sell size.
- **Execution dry-run:** Jupiter builds the real swap transaction (`/swap/v1/swap`); the app reads the transaction's static account keys (small v0 message parser, no SDK), then calls `simulateTransaction` on mainnet with `sigVerify: false`, `replaceRecentBlockhash: true` and asks for the post-state of those accounts to read the wallet's USDC balance after the swap.

No wallet connection, no private keys, no signing, no funds moved.

## Setup

Needs Node 20.6 or newer and a CoinGecko API key. There are no npm dependencies, so `npm install` has nothing to download.

```bash
git clone https://github.com/Ethanoshi/paid-in-tokens.git
cd paid-in-tokens
npm install                 # no dependencies; here for completeness
cp .env.example .env        # put your CoinGecko API key in COINGECKO_API_KEY (the onchain endpoints need an Analyst/Pro key)
npm start                   # open http://localhost:3210
```

Other commands:

```bash
npm run study               # optional: refresh data/study.json (about 3 minutes)
npm run selftest            # offline checks for the amount and stats helpers
```

Try: Study tab, click any token. Or "Check a payment I got" with
`4nwf32nhienVnNJ8jamFSjqmtJSaGVBa5YxC7QjMYn9LLincrvyrWej5Bs9FtGgBZUAiJARsGmNbQWin6sXBMFMG` (a public POPCAT transfer from 2026-11-17), then "Plan the exit" and "Simulate chunk 1".

## How the numbers are computed

- **Haircut** = 1 - (USDC out from the Jupiter quote / paper value). USDC is counted at $1. Quotes use a 0.5% slippage setting and ExactIn.
- **Reference trade**: a $50 sell, to separate "the screen price is off" from "your size moves the price".
- **Staged plan**: tries chunks of 100%, 50%, 25%, 10% and 5% of the offer; picks the biggest whose price is within 1% of the reference; at most 10% of 24h volume per day. It assumes pools refill and the price holds between chunks; the history panel shows what holding has looked like.
- **Holding history**: for every day with a candle 30 days later, the 30-day change. Median, worst, best and the share that ended down 25% or more. Past moves, not a forecast.
- **Warnings**: red at 5%+ haircut, 50%+ of daily volume, 5%+ of DEX liquidity, live mint or freeze authority, 80%+ top-10 share; amber at 2%+, 10%+, 50%+, under 31 days of history, or a $50 trade 2%+ away from the CoinGecko price.

## Limitations

- Quotes and simulations are point-in-time. A real sale later can differ.
- Liquidity totals come from CoinGecko's tracked pools; Jupiter may route through venues CoinGecko does not list (so the quote can beat a naive pool estimate).
- Top-10 holder share includes pools, exchanges and team wallets; it is a signal, not a verdict.
- A live mint authority is a fact, not proof of bad intent (some foundations keep it on purpose).
- The payment check picks the largest token received (SOL, USDC and USDT are skipped); pass your wallet if a transaction paid several wallets.
- The public Solana RPC is rate-limited; set `SOLANA_RPC` for heavy use.
- Study: a sample of 60 Solana-native tokens from CoinGecko's Solana ecosystem category, $2M to $200M market cap, excluding stablecoins, wrapped, bridged, staked and tokenized-stock assets and anything priced at $20 or more. Multi-chain tokens are excluded because their main liquidity is often off Solana.
- Not financial advice. It shows numbers; it does not tell anyone to buy or sell.

## Built during the hackathon

Everything here was built on 12 Dec 2026 (JST), inside the Long Tail build window. It is a new project, separate from Ethan's first entry (SolStock Board, Analytics track). Built with AI coding assistance; every figure in the posts comes from live calls recorded in `BUILD_LOG.md` and `data/`.

## Screenshots

Screenshots are from 12 Dec 2026, so live prices differ from today.

| | |
|---|---|
| ![Offer](screenshots/1-offer-check.png) | ![Payment](screenshots/2-payment-receipt.png) |
| ![Dry-run](screenshots/3b-dry-run-detail.png) | ![Study](screenshots/4-study-60-tokens.png) |

## Files

```
server.js            HTTP server and API routes (/api/payout, /api/receipt, /api/dryrun, /api/study)
lib/coingecko.js     paced, cached CoinGecko Pro client (key from env only)
lib/payout.js        offer analysis: paper value, quote ladder, staged plan, history, warnings
lib/receipt.js       payment transaction check and price-at-time
lib/execute.js       swap build + mainnet simulation (dry-run)
lib/jupiter.js       read-only Jupiter quote client
lib/solana.js        JSON-RPC client, token deltas, v0 static-key parser
public/              single-page UI
scripts/study.js     the 60-token study
data/study.json      latest study results
data/study_run*.json earlier study runs (run 1 exposed the multi-chain problem)
screenshots/         screenshots of each feature
BUILD_LOG.md         what was built, what broke and how it was fixed
```

The demo videos are on the X posts linked above. They are not stored in this repo.

Data by [CoinGecko API](https://www.coingecko.com/en/api). MIT license, see [LICENSE](LICENSE).
