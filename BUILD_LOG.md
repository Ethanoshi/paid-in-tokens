# Build log: Paid in Tokens

Ethan Satoshi's second Long Tail hackathon project. All times JST (UTC+9), Saturday 12 Dec 2026.
Times without seconds are approximate (within ~2 min). Numbers below are copied from live API responses, `data/server.log` (UTC timestamps converted) and `data/study*.{json,txt}`.

## 21:57 Track choice
- Hackathon page lists 5 tracks: Analytics, Data & Media (first project, SolStock Board, already entered), AI Agents, Consumer Apps, Trading & Financial Markets, Seeker Mobile Apps.
- Rules that shape the build: CoinGecko data must be core; the project must use Solana (onchain data, wallet, transaction, payment or program); one project per track; no templates, mock-ups or fabricated results; never commit keys.
- Seeker needs a native Android APK: skipped. AI Agents needs a reliable autonomous agent: possible, but an LLM-free agent would be thin. Consumer Apps "Pay with any token" is a listed prompt many builders will pick.
- Picked **Trading & Financial Markets** ("find, size, execute and manage positions"; lens: "are the numbers right, and is the risk handled?"). Idea: size and plan the exit of a token payment. Real user: creators and KOLs paid in project tokens (Ethan manages such creators).

## 21:59 First API checks
- CoinGecko onchain token, pools, info and top_holders endpoints: all HTTP 200 with the Analyst key.
- First observation: BONK showed a $166M market cap while its deepest single pool held $182K.
- Jupiter quote: first call returned 400 TOKEN_NOT_TRADABLE. Cause: a typo in the USDC mint I typed. Fixed; quotes return 200.
- Solana public RPC `getSlot`: OK.

## 22:00 Core engine running
- Server up on port 3210 (22:00:52). First offer check: BONK, $10,000 offer: Jupiter sell quote $9,935.20 (-0.65%), staged plan not needed, mint and freeze authority revoked onchain, 8.6 s end to end.

## 22:01 Study, attempt 1 (stopped)
- Sampled CoinGecko's solana-ecosystem category ($2M-$200M market cap). Multi-chain tokens dominated the worst results (one lost 49.7% on a $10K sell, another 65.7%) because their real liquidity is on other chains.
- Fix: Solana-native tokens only (one platform on CoinGecko). Eligible pool went from 289 to 137 tokens.

## 22:02-22:05 Study run 1 (`data/study_run1.json`)
- 59 of 60 tokens analysed. One failed with "bad amount".
- Root cause: CoinGecko had no onchain USD price for that token (CoinGecko market cap $14.5M, tracked DEX liquidity $0.71), so the token amount was Infinity. Now recorded as "no onchain USD price (no usable Solana pool)". Also hardened the amount converter for numbers above 1e21.

## 22:06 Payment check working
- Found a public POPCAT transfer to test with: 258,952 POPCAT received 2026-11-17 07:11 JST.
- Minute candle at 07:10 JST: $0.02841, so worth $7,357 when it landed. Paper value now $6,339 (-13.8%). Sellable now $6,264 (-14.9% vs when paid).

## 22:07-22:09 Study run 3 (`data/study_run3.json`)
- 60 of 60 analysed. Median $10K haircut 2.59%.

## 22:10 Execution dry-run
- Built the real Jupiter swap transaction for 20,000 POPCAT and simulated it on mainnet: success, 108,526 compute units. Quote $486.20.
- Problem: could not read the USDC result, because the wallet had no USDC account yet (Jupiter creates it inside the transaction).
- Fix: parse the transaction's static account keys (small v0 parser, no SDK) and ask the simulator for their post-state. Result: simulated $486.05 vs quote $486.03 (0.006% apart).

## 22:12 UI bug
- First browser test: clicking "Check offer" did nothing. The closing script tag in index.html had been written as an escaped string, so app.js never ran. Fixed.

## 22:13 Screenshots exposed a history bug
- Magic Eden (ME) showed "only 1 day of price history". The deepest pool ($355K liquidity) had $0 volume and was new. Fix: price history now uses the most traded pool (ME / USDC: 181 daily candles over 444 days). Same fix in the payment check and the study.
- Dry-run of the full POPCAT payment (22:13): simulated $6,275.60 vs quote $6,276.29 (-0.011%).

## 22:13-22:16 Study, final run (`data/study.json`, log `data/study_final.txt`)
Universe: 1,000 coins in solana-ecosystem, 480 in the $2M-$200M band, 137 Solana-native after exclusions, 60 sampled evenly by market cap. 191 CoinGecko calls, 118 Jupiter quotes.
- $1,000 payment: median haircut 0.80%
- $10,000 payment: median haircut 2.61%
- 34 of 60 lose 2% or more; 18 lose 5% or more; 14 lose 10% or more
- 5 have no full sell route for $10K (1 has no usable Solana pool price, 1 is marked not tradable by Jupiter, 3 cannot fill $10K)
- 18 + 5 = 23 of 60 lose 5%+ or cannot be sold in full
- By market cap: $2M-$10M median 4.31% (33 tokens); $10M-$50M 1.53% (19); $50M-$200M 0.97% (8)
- Median market cap / DEX liquidity: 23x
- Extreme case: $87.8M market cap, $22.5K DEX liquidity, a $10K sell loses 36.5%
- Mint authority still live: 11 of 60. Freeze authority live: 4 of 60.
- Down over the last 30 days: 47 of 56 with a 30-day candle.

## 22:17 Final screenshots
- ME, $10,000 offer: sell now $8,812 (-11.9%); 20 chunks of $500 over ~7 days ~ $9,934 if the price holds; offer = 55% of a day's volume; top 10 wallets 71%.
- POPCAT payment, 22:18: worth $7,357 when it landed, $6,339 on paper, $6,270 sellable (-14.8% vs when paid).
- Dry-run of 258,952 POPCAT: simulated $6,270.16 vs quote $6,270.18.

## Sun 13 Dec, 00:20-00:31 JST: Video 1 (Post 1) recorded
- `videos/video1-post1.mp4`: 60.0 s, 1920x1080, H.264 High, yuv420p, faststart, silent, 6.6 MB. Script: `videos/record_video1.py` (+ `overlay1.css`), log `videos/record_log1.json`, review frames `videos/review_frames1/`.
- Real app footage from http://localhost:3210 (Playwright + CDP screencast at 1.5x device scale), injected cards, captions, cursor, highlight boxes and a zoom.
- Study numbers on screen come from data/study.json (asserted in the script): 60 tokens, median $10K haircut 2.61%, 18 of 60 lose 5%+, and the $87.8M market cap / $22.5K DEX liquidity token whose $10K sell lost 36.5%.
- Live re-check of that token at 00:30 JST (shown, captions state no live numbers): $10,000 on paper, $6,371 sellable now (-36.3%), staged ~$9,509 over ~20 days; warnings: payment = 612% of a day's volume, 44.4% of DEX liquidity, top 10 wallets 86%.
- The token's name, ticker, logo and mint are blurred, to match Post 1 (which does not name it).
- Fixes during recording: highlight boxes were offset (main needed position:relative); the overlay attribution badge doubled the app's own badge at the top (now only shows after scrolling); the 7-10 s live-quote wait is cut down to 2.8 s of the "Live check" card; the first frame now shows "$87.8M market cap." (X uses it as the thumbnail); the app now prints liquidity under $100K with one decimal ($22.5K, not $23K) so the table matches the post.

## Challenges, in one line each
1. Multi-chain tokens make a Solana exit study lie. Solana-native only.
2. The deepest pool is not always the real market. Use the most traded pool for price history.
3. A market cap with no usable pool behind it breaks naive math (price null, amount Infinity).
4. Proving the plan executes without touching funds: build the real swap, simulate on mainnet, read post-state balances.

## Not done (yet)
- No wallet connect or signing in the browser (deliberate: read-only and dry-run only).
- No GitHub repo or push (waiting for Ethan's approval). Videos 2 and 3 not made yet.

## Sun 13 Dec, 00:35-00:50 JST: Video 1 revised after Ethan's feedback
- Feedback: "You need to mention in the video from start that it's My second hackathon project."
- Hook card, from frame 0 (the X thumbnail): a green-outlined label above "$87.8M market cap." reading "MY SECOND HACKATHON PROJECT" / "Long Tail × CoinGecko × Superteam". The $87.8M / $22.5K lines stay the hero.
- From the "Now imagine getting paid in that token." card (~4.4 s) to the end card: a small bottom-right badge "My 2nd hackathon project · Paid in Tokens".
- To stop the badge covering table rows or the onchain panel, the app area is clipped above a 54 px bottom strip (CSS px, 81 px at 1080p) and the badge sits in that strip. Captions were moved up (bottom 70 px) so they stay above the strip. The badge never meets the top-right "Data by CoinGecko API" label or the highlight boxes.
- The ~16.2 s card "So I built Paid in Tokens / My second Long Tail hackathon project" is unchanged.
- Re-recorded and re-rendered: videos/video1-post1.mp4, 60.0 s, 1920x1080, H.264, yuv420p, faststart, silent, 6.5 MB. Live re-check this take (00:48 JST): $10,000 on paper, $6,370 sellable now (-36.3%), staged ~$9,508. Captions still show no live numbers. Token name, ticker, logo and mint still blurred.
- Review frames regenerated (videos/review_frames1/, 20 frames plus rev2_first_and_mid29s.jpg) and checked: no collisions. The previous version is backed up in videos/v1_before_rev/.
- Not pushed, not posted. Videos 2 and 3 not made.

## Mon 14 Dec, 20:15-20:35 JST: Video 2 (Post 2) made
- videos/video2-post2.mp4: 67.9 s, 1920x1080, H.264 High, yuv420p, 30 fps, faststart, silent, 8.7 MB. Recorded with videos/record_video2.py (same CDP screencast pipeline as Video 1). The timeline log is in videos/record_log2.json.
- Frame 0: "MY SECOND HACKATHON PROJECT / Long Tail × CoinGecko × Superteam" label plus "Paid in Tokens works." From 3.5 s, a bottom-right badge in the clipped bottom strip.
- Scenes: ME $10K offer check (on paper / sell all now / sell in stages, then warnings) → POPCAT Nov 17 receipt (landed / on paper / sellable) → exit plan chunk 1 plus mainnet dry run (success, simulated vs quoted) → "Nothing signed. Nothing sent." → end card (@coingecko_api, @superteam, link, "Read-only tool. Not financial advice.").
- Captions are descriptive, with no hard-coded numbers. ME, POPCAT and the public POPCAT example wallet are not blurred. No key, .env, terminal or devtools in frame.
- Fixes across takes: highlight boxes use offsets so they survive zoom transforms; zoom is anchored on the left edge; trio zoom is 1.1 so the third card is not cut off; the dry-run table is shrunk to its content width; captions clear before zoom-out; live API waits are cut out.
- Live numbers (20:25 JST): ME $10K → sell now $8,804 (-12.0%), staged ~$9,921 (20 x $500, ~10 days). POPCAT $7,357 landed / $6,266 paper / $6,207 sellable. Dry run simulated $6,207.35 vs quoted $6,207.42. Post 2 updated in posts_v2_detailed.md (old version kept).
- Not pushed, not posted. Video 3 not made.

## Tue 15 Dec, 05:52-06:15 JST: Video 3 (Post 3 full demo) made
- videos/video3-post3-demo.mp4: 180.1 s, 1920x1080, H.264 High, yuv420p, 30 fps, faststart, silent, 19.7 MB. Recorded with videos/record_video3.py (same pipeline as Videos 1 and 2). The timeline log is in videos/record_log3.json. 4 live waits (5.0-7.9 s) were cut out.
- Scenes: hook with the "My second hackathon project" label from frame 0 → 3 problem cards → offer check on $10K ME (header data, on paper / sell now / stages, ladder plus staged rule, each warning with its data source) → POPCAT Nov 17 receipt (tx data, landed / paper / sellable) → exit plan (price history, onchain and holder checks) → mainnet dry run (success, simulated vs quoted) → "Nothing signed. Nothing sent." → data sources card → Study tab (60 tokens, 2.61% / 0.8%, 18 of 60, 14, 5, 23x, 47 of 56, 11 mint / 4 freeze, bands 4.31 / 1.53 / 0.97%, blurred token: $87.8M mcap, $22.5K liquidity, -36.50%) → what broke / what I fixed (2 cards) → 4 lessons → end card.
- Every study number in the captions was checked against data/study.json. Live parts use number-free captions. The worst-case token ticker stays blurred.
- QA fixes across 3 takes: zoom capped at 1.1-1.12 so no button or card is cut off; dry-run table shrunk to its content width; captions shortened to one line; the "what broke" items aligned to a fixed width; data-source columns widened.
- Live numbers (06:05-06:07 JST): ME $10K → sell now $8,835 (-11.7%), staged $9,956 (20 x $500, ~4 days, -0.4%). POPCAT $7,357 landed / $5,950 paper / $5,913 sellable. Dry run quote $5,913.04, simulated $5,912.43 (-0.010%).
- Not pushed, not posted, not submitted.
