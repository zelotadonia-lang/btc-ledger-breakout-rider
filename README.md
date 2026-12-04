[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/zelotadonia-lang/btc-ledger-breakout-rider/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/zelotadonia-lang/btc-ledger-breakout-rider/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

# BTC Ledger — Breakout Rider

A trading bot for make.fun's "BTC Ledger: Trade 14 Assets, Keep the Most
BTC" bounty. It trades ETH, SOL and RAY against BTC on 15-minute candles.

- Entry: 24-bar Donchian breakout with the close above its 96-bar moving
  average, 50% of total holdings per asset.
- Exit: 12-bar breakdown or a 5% trailing stop from the highest close
  since entry, full position out. 12-step cooldown before re-entry.

Practice window (1–4 Dec 2026, `grade-local`): score **1.0584 BTC**,
final **1.0805 BTC**, worst drawdown **2.05%**, 4 trades. Hold scores
1.0000 and the kit momentum baseline 0.6209 on the same window.

Run it with Node 22: `node main.ts` — it reads JSON candle lines on stdin
and writes one JSON decision per line on stdout. See `STRATEGY.md` for the
full write-up.
