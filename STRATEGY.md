# BTC Ledger — Breakout Rider

## What the bot does

The bot trades ETH, SOL and RAY against BTC on 15-minute candles quoted in
pBTC. It buys breakouts and rides them, and it sells on breakdowns. It does
not trade every candle: in the practice window (1–4 Dec 2026) it made 4
trades, against 440 for the kit's momentum baseline.

## Entry

For each asset, on each candle close:

- The close must be above the highest high of the previous 24 candles (6
  hours). This is the breakout.
- The close must also be above its 96-candle (24-hour) moving average. This
  keeps the bot out of entries while the asset is below its own day trend.
- After an exit, the asset rests 12 steps (3 hours) before it may enter
  again. This stops the bot re-buying the same breakdown it just sold.

Size is 50% of total holdings per entry. Total holdings means BTC balance
plus every position valued at its latest close, exactly as the replay
computes it. With 50% sizing, two assets can be held at full size; a third
entry takes only the BTC actually left, and only when that is still at
least 20% of holdings. The bot tracks its own balance and pending fills in
a shadow ledger, so it never asks for BTC it does not have.

## Exit

A position is sold in full when either happens:

- The close falls below the lowest low of the previous 12 candles (3
  hours), or
- The close falls 5% below the highest close since entry (trailing stop).

There is no profit target. A position that keeps making new highs stays
open until the trend breaks.

## Why this shape

The practice window rose for all three assets against BTC (ETH +9.4%, SOL
+7.0%, RAY +9.6% over 3 days), but with enough chop that trading every
candle lost money: the momentum baseline finished at 0.788 BTC with a
21.2% worst drawdown, mostly fees from 440 trades. Buying a breakout and
holding through the noise kept the fees at 0.0092 BTC and the drawdown at
2.05%.

The parameters sit on a broad plateau, not a sharp peak: lookbacks of 16–32
bars, trailing stops of 5–8%, and exits on 8–24-bar lows all score 1.055–
1.058 in the practice window. The bot does not depend on any single candle.

## Practice-window result (grade-local, driver process)

- Score: 1.0584 BTC (hold: 1.0000, momentum baseline: 0.6209)
- Final BTC: 1.0805
- Worst drawdown: 2.05%
- Trades: 4 (RAY buy/sell, ETH buy held to the end, RAY re-buy held to the
  end)

## What can go wrong in the final window

The final window (11–14 Dec) is a different three days. If alts fall
against BTC the whole time, the trend filter keeps the bot mostly in cash
and it scores near hold, minus small losses on any breakout that fails.
The trailing stop and the 12-bar breakdown exit cap each failed trade at
roughly the stop distance. The bot never uses leverage and never risks
more than the 50% sizing rule allows on one asset.

## Implementation

One file, `main.ts`, Node 22, stdlib only. All prices and amounts are
BigInt; no float touches a price. The bot reconstructs its own balance,
positions and pending fills from the lines it has seen, because the
protocol sends no balance. It is deterministic: the same candles always
produce the same decisions.
