// BTC Ledger: breakout rider with drawdown control.
//
// Strategy (see STRATEGY.md for the full write-up):
//   - Per asset (ETH, SOL, RAY, quoted in pBTC): enter on a 24-bar (6h) Donchian
//     breakout — close above the highest high of the previous 24 candles — while
//     the close sits above its 96-bar (24h) moving average. Size is 50% of total
//     holdings per entry, so at most two assets can be held at full size and the
//     third entry scales down to whatever BTC is left.
//   - Exit the whole position when the close falls below the 12-bar (3h) low or
//     below a 5% trailing stop from the highest close since entry. After an exit,
//     the asset rests 12 steps (3h) before it may re-enter.
//   - Few, deliberate trades: the 1-candle momentum baseline burned 0.23 BTC in
//     fees on 440 trades in the practice window; this bot makes 4.
//
// The protocol (agent-fun/btc-ledger/v1): one JSON candle line in per asset per
// 15-minute step, exactly one JSON decision out before the next line. Prices are
// decimal integer strings in pBTC; all arithmetic here is BigInt, no float ever
// touches a price or an amount. The bot never sees its balance, so it keeps an
// exact shadow ledger: fills happen at the next candle's open, which it reads,
// so it can reconstruct its BTC balance, positions and total holdings exactly
// the way the replay does (spend floor(E * pct / 100), 0.3% fee, sell capped at
// the position). Deterministic: no randomness, no clock, no network, no state
// beyond the lines read so far. Runs on Node 22, stdlib only, one file.

const STEP_MS = 15 * 60_000;
const PBTC = 1_000_000_000_000n; // pBTC per BTC; also 10^-12 units per whole unit
const START_BTC = PBTC;

// Strategy parameters (tuned on the practice window, kept on a broad plateau:
// neighbouring values score the same, so no single candle decides the entry).
const N_HI = 24; // breakout lookback, bars
const N_LO = 12; // breakdown-exit lookback, bars
const SMA_N = 96; // trend filter: 24h moving average of closes
const SIZE_PCT = 50; // buy size, percent of total holdings
const TRAIL_BPS = 500; // trailing stop: 5% below the highest close since entry
const COOLDOWN = 12; // steps to rest an asset after an exit before re-entering
const MIN_PCT = 20; // protocol minimum trade size

const HOLD = '{"action":"hold"}\n';

interface Candle {
  asset: string;
  t: number;
  o: bigint;
  h: bigint;
  l: bigint;
  c: bigint;
}

interface Pending {
  side: 'buy' | 'sell';
  amount: bigint; // buy: pBTC spend; sell: quantity in 10^-12 units
  t: number;
}

interface AssetState {
  closes: bigint[]; // last SMA_N closes, oldest first
  highs: bigint[]; // last N_HI highs
  lows: bigint[]; // last N_LO lows
  qty: bigint;
  latest: bigint;
  pending: Pending | null;
  peak: bigint; // highest close since entry (0 when flat)
  lastExitStep: number;
}

const states = new Map<string, AssetState>();
let btc = START_BTC;
let t0: number | null = null; // close of the first candle seen; step k closes at t0 + k * STEP_MS

function stateFor(asset: string): AssetState {
  let s = states.get(asset);
  if (s === undefined) {
    s = { closes: [], highs: [], lows: [], qty: 0n, latest: 0n, pending: null, peak: 0n, lastExitStep: -1_000_000 };
    states.set(asset, s);
  }
  return s;
}

/** Total holdings E: BTC balance plus every position at its latest close. */
function equity(): bigint {
  let e = btc;
  for (const s of states.values()) {
    if (s.qty > 0n) e += (s.qty * s.latest) / PBTC;
  }
  return e;
}

/** pBTC still free to spend: balance less the spends of buys still waiting to fill. */
function spendable(): bigint {
  let waiting = 0n;
  for (const s of states.values()) {
    if (s.pending !== null && s.pending.side === 'buy') waiting += s.pending.amount;
  }
  return btc - waiting;
}

function decide(cd: Candle): string {
  if (t0 === null) t0 = cd.t;
  const step = Math.round((cd.t - t0) / STEP_MS);
  const s = stateFor(cd.asset);

  // Resolve the order decided on this asset's previous line: it filled at this
  // candle's open only when this is the very next step; a later line means the
  // asset had no candle at the next step and the order was rejected.
  const p = s.pending;
  s.pending = null;
  if (p !== null && cd.t === p.t + STEP_MS) {
    if (p.side === 'buy') {
      const q = ((p.amount * 9970n) / 10000n) * PBTC / cd.o;
      if (q > 0n) {
        btc -= p.amount;
        s.qty += q;
        s.peak = cd.o;
      }
    } else {
      const gross = (p.amount * cd.o) / PBTC;
      btc += (gross * 9970n) / 10000n;
      s.qty -= p.amount;
      s.peak = 0n;
    }
  }

  s.latest = cd.c;
  s.closes.push(cd.c);
  if (s.closes.length > SMA_N) s.closes.shift();
  s.highs.push(cd.h);
  if (s.highs.length > N_HI) s.highs.shift();
  s.lows.push(cd.l);
  if (s.lows.length > N_LO) s.lows.shift();

  // Warm-up: need a full 96-bar average and 24 prior highs before any signal.
  if (s.closes.length < SMA_N || s.highs.length < N_HI || s.lows.length < N_LO) return HOLD;

  const c = cd.c;

  if (s.qty > 0n) {
    // ---- held: ride the trend, exit on breakdown or trailing stop ----
    if (c > s.peak) s.peak = c;
    const trail = (s.peak * BigInt(10000 - TRAIL_BPS)) / 10000n;
    // Lowest low of the previous N_LO candles, excluding the current one.
    let lo = s.lows[0]!;
    for (let i = 0; i < s.lows.length - 1; i++) if (s.lows[i]! < lo) lo = s.lows[i]!;
    if (c < trail || c < lo) {
      s.lastExitStep = step;
      s.pending = { side: 'sell', amount: s.qty, t: cd.t };
      return '{"action":"sell","pct":100}\n';
    }
    return HOLD;
  }

  // ---- flat: enter on a fresh 24-bar breakout above the 24h average ----
  if (step - s.lastExitStep < COOLDOWN) return HOLD;
  let hi = 0n;
  for (let i = 0; i < s.highs.length - 1; i++) if (s.highs[i]! > hi) hi = s.highs[i]!;
  let sma = 0n;
  for (const x of s.closes) sma += x;
  sma /= BigInt(s.closes.length);
  if (c <= hi || c <= sma) return HOLD;

  const e = equity();
  let want = (e * BigInt(SIZE_PCT)) / 100n;
  let pct = SIZE_PCT;
  const avail = spendable();
  if (want > avail) {
    // Another buy is still waiting to fill: take only what is actually free,
    // and only when that is still a legal trade (>= 20% of holdings).
    pct = Number((avail * 100n) / e);
    if (pct < MIN_PCT) return HOLD;
    want = avail;
  }
  s.pending = { side: 'buy', amount: want, t: cd.t };
  return `{"action":"buy","pct":${pct}}\n`;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

function parseLine(line: string): Candle | null {
  let x: unknown;
  try {
    x = JSON.parse(line);
  } catch {
    return null;
  }
  if (x === null || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (
    typeof o.asset !== 'string' ||
    !Number.isSafeInteger(o.t) ||
    typeof o.open !== 'string' ||
    typeof o.high !== 'string' ||
    typeof o.low !== 'string' ||
    typeof o.close !== 'string' ||
    !/^[0-9]{1,20}$/.test(o.open) ||
    !/^[0-9]{1,20}$/.test(o.high) ||
    !/^[0-9]{1,20}$/.test(o.low) ||
    !/^[0-9]{1,20}$/.test(o.close)
  ) {
    return null;
  }
  return {
    asset: o.asset,
    t: o.t as number,
    o: BigInt(o.open),
    h: BigInt(o.high),
    l: BigInt(o.low),
    c: BigInt(o.close),
  };
}

for await (const line of stdinLines()) {
  const cd = parseLine(line);
  const out = cd === null ? HOLD : decide(cd);
  if (!process.stdout.write(out)) await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
}
