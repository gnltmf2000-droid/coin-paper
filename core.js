// trader.py(A·B), paper2.py(C·D·E), practice.py(연습 모드)와 같은 계산. 규칙을 바꾸면 두 곳을 함께 바꾸고 node test_app.mjs 로 확인한다.
export const START = 1797995805839; // results/paper/config.json 의 start
export const RULES = {
  symbols: ["BTCUSDT", "ETHUSDT"], cash: 10000, cost: 0.0015, lookbacks: [5, 10, 20, 30, 60, 90, 150, 250, 360],
  vol_days: 90, vol_target: 0.25, band: 0.2, st_atr: 10, st_mult: 3, ema: 100, b_warmup: 210,
};
export const START2 = 1798032921020; // results/paper2/config.json 의 start
export const RULES2 = {
  symbols: RULES.symbols, cash: RULES.cash, cost: RULES.cost, rsi: [2, 10], c_trend: 200, c_exit: 5,
  fast: 20, slow: 200, atr: 14, window: 20, d_warmup: 220,
};
export const START_E = 1798067958151; // results/paper2e/config.json 의 start
export const RULES_E = { symbols: RULES.symbols, cash: RULES.cash, cost: RULES.cost, e_fast: 20, e_slow: 50 };
export const START_P = 1798009244942; // results/practice/config.json 의 start
export const RULES_P = {
  markets: ["KRW-BTC", "KRW-ETH"], cash: 200000, cost: RULES.cost, min_order: 5000, since: Date.UTC(2018, 0, 1),
  lookbacks: RULES.lookbacks, vol_days: RULES.vol_days, vol_target: RULES.vol_target, band: RULES.band,
};
export const FLOOR = 120000;
export const COINS = { BTCUSDT: "BTC", ETHUSDT: "ETH" };
export const LIMIT = { A: 0.25, B: 0.45 };
export const H4 = 4 * 3600e3, DAY = 24 * 3600e3;
const GAPS = new Set([
  "2018-02-08T04", "2018-02-08T08", "2018-02-08T12", "2018-02-08T16", "2018-02-08T20", "2018-02-09T00", "2018-02-09T04",
  "2018-06-26T04", "2018-06-26T08", "2018-07-04T04", "2018-11-14T04", "2019-03-12T04", "2019-05-15T04", "2019-05-15T08",
  "2019-08-15T04", "2020-02-19T12"].map(x => Date.parse(x + ":00:00Z")));
const T = 0, O = 1, H = 2, L = 3, C = 4; // 봉: [시작 시각, 시가, 고가, 저가, 종가]

export const finished = (bars, now) => bars.filter(b => b[T] + H4 <= now);

export function checkBars(bars) {
  bars.forEach((b, i) => {
    if (!(b[L] > 0 && b[L] <= Math.min(b[O], b[C]) && Math.max(b[O], b[C]) <= b[H] && b[H] < Infinity)) throw Error("잘못된 가격이 있습니다.");
    if (!i) return;
    const prev = bars[i - 1][T];
    if (b[T] <= prev || b[T] % H4) throw Error("시세 순서가 잘못됐습니다.");
    for (let t = prev + H4; t < b[T]; t += H4) if (!GAPS.has(t)) throw Error("빠진 시세가 있습니다.");
  });
}

export function daily(bars) {
  const days = new Map();
  for (const b of bars) {
    const t = Math.floor(b[T] / DAY) * DAY;
    if (!days.has(t)) days.set(t, []);
    days.get(t).push(b);
  }
  const out = [];
  for (const [t, g] of days) {
    const have = new Set(g.map(b => b[T]));
    let complete = true;
    for (let x = t; x < t + DAY; x += H4) if (!have.has(x) && !GAPS.has(x)) complete = false;
    if (complete) out.push([t, g.at(-1)[C], Math.min(...g.map(b => b[L]))]);
  }
  return out;
}

function channel(c, n) {
  let on = false, stop = 0;
  return c.map((x, i) => {
    if (i >= n - 1) {
      let high = -Infinity, low = Infinity;
      for (let j = i - n + 1; j <= i; j++) { if (c[j] > high) high = c[j]; if (c[j] < low) low = c[j]; }
      const mid = (high + low) / 2;
      if (on) { if (x <= stop) on = false; else stop = Math.max(stop, mid); }
      else if (x >= high) { on = true; stop = mid; }
    }
    return on;
  });
}

function decisionsA(days) {
  const R = RULES, c = days.map(d => d[1]), n = R.vol_days;
  const states = R.lookbacks.map(x => channel(c, x)), out = [];
  for (let i = Math.max(...R.lookbacks); i < days.length; i++) {
    const k = states.filter(s => s[i]).length, r = [];
    for (let j = i - n + 1; j <= i; j++) r.push(c[j] / c[j - 1] - 1);
    const mean = r.reduce((a, b) => a + b, 0) / n;
    const vol = Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1) * 365);
    out.push([days[i][0] + DAY, Math.min(1, vol ? R.vol_target / vol : 1) * k / R.lookbacks.length, k, `켜진 기간 ${k}/9`]);
  }
  return out;
}

function decisionsB(bars) {
  const R = RULES, out = [];
  let atr = bars[0][H] - bars[0][L], upper = Infinity, lower = 0, up = true, ema = bars[0][C], prev = bars[0][C];
  bars.forEach((b, i) => {
    atr += (Math.max(b[H], prev) - Math.min(b[L], prev) - atr) / R.st_atr;
    const mid = (b[H] + b[L]) / 2, nu = mid + R.st_mult * atr, nl = mid - R.st_mult * atr;
    if (nu < upper || prev > upper) upper = nu;
    if (nl > lower || prev < lower) lower = nl;
    if (!up && b[C] > upper) up = true; else if (up && b[C] < lower) up = false;
    ema += (b[C] - ema) * 2 / (R.ema + 1);
    const on = up && b[C] > ema;
    if (i >= R.b_warmup) out.push([b[T] + H4, +on, +on, on ? "상승 추세, EMA 100 위" : "매수 조건 깨짐"]);
    prev = b[C];
  });
  return out;
}

function sma(v, n) {
  let total = 0;
  return v.map((x, i) => { total += x - (i >= n ? v[i - n] : 0); return i >= n - 1 ? total / n : null; });
}

function decisionsC(bars, start) {
  const R = RULES2, [len, buy] = R.rsi, days = daily(bars), c = days.map(d => d[1]), trend = sma(c, R.c_trend), short = sma(c, R.c_exit);
  let up = 0, down = 0, on = false;
  return days.map(([t], i) => {
    if (i) {
      const change = c[i] - c[i - 1];
      up += (Math.max(change, 0) - up) / len; down += (Math.max(-change, 0) - down) / len;
      const rsi = up + down ? 100 * up / (up + down) : 50;
      if (on) on = c[i] <= short[i];
      else if (i >= R.c_trend && t + DAY >= start) on = rsi < buy && c[i] > trend[i];
    }
    return [t + DAY, +on, +on, on ? "눌림목" : "5일선 회복"];
  });
}

function decisionsD(bars, start) {
  const R = RULES2, W = R.window, c = bars.map(b => b[C]), fast = sma(c, R.fast), slow = sma(c, R.slow);
  let atr = bars[0][H] - bars[0][L], squeeze = -W - 1, stop = 0, on = false;
  return bars.map((b, i) => {
    if (i) atr += (Math.max(b[H], c[i - 1]) - Math.min(b[L], c[i - 1]) - atr) / R.atr;
    if (i >= R.d_warmup) {
      if (Math.abs(fast[i] - slow[i]) <= atr) squeeze = i;
      if (on) on = b[C] >= fast[i] && b[C] >= stop;
      else if (b[T] + H4 >= start) {
        on = slow[i] > slow[i - W] && b[C] > fast[i] && fast[i] > slow[i] && b[C] > b[O] && i - squeeze <= W && b[C] > Math.max(...c.slice(i - W, i));
        stop = b[L];
      }
    }
    return [b[T] + H4, +on, +on, on ? "이평 돌파" : "20이평 또는 손절선 이탈"];
  });
}

function decisionsE(bars, start) {
  const R = RULES_E, days = daily(bars), c = days.map(d => d[1]), fast = sma(c, R.e_fast), slow = sma(c, R.e_slow);
  let on = false;
  return days.map(([t, close, low], i) => {
    if (on) on = close >= slow[i];
    else if (i >= R.e_slow && t + DAY >= start) on = fast[i] > slow[i] && low <= fast[i] && fast[i] < close;
    return [t + DAY, +on, +on, on ? "20일선 눌림목" : "50일선 이탈"];
  });
}

function simulate(bars, dec, start, strategy, coin, total = RULES.cash, min = 1e-6) {
  const { cost, band } = RULES;
  let cash = total / 2, qty = 0, costs = 0, signal = null, last = 0, k = 0;
  const equity = [], trades = [];
  for (const b of bars) {
    if (b[T] < start) continue;
    let d = null;
    while (k < dec.length && dec[k][0] <= b[T]) d = dec[k++];
    if (d) {
      const [, target, sig, reason] = d, weight = qty ? qty * last / (cash + qty * last) : 0, changed = sig !== signal;
      if (changed || Math.abs(target - weight) > band * weight) {
        const delta = target * (cash + qty * b[O]) - qty * b[O];
        const amount = delta > 0 ? Math.min(delta, cash / (1 + cost)) / b[O] : target === 0 ? -qty : delta / b[O];
        if (Math.abs(amount) * b[O] >= min) {
          const fee = Math.abs(amount) * b[O] * cost;
          qty += amount; cash -= amount * b[O] + fee; costs += fee;
          trades.push({ t: b[T], strategy, coin, side: amount > 0 ? "매수" : "매도", price: b[O], qty: Math.abs(amount), cost: fee, reason: changed ? reason : "비중 조정" });
        }
      }
      signal = sig;
    }
    last = b[C];
    equity.push([b[T] + H4, cash + qty * b[C]]);
  }
  return { equity, trades, costs, weight: qty * last / (equity.length ? equity.at(-1)[1] : cash) };
}

export function run(barsBySymbol, start = START, start2 = START2, startE = START_E) {
  const end = Math.min(...RULES.symbols.map(s => barsBySymbol[s].at(-1)[T])), out = {};
  const bars = Object.fromEntries(RULES.symbols.map(s => [s, barsBySymbol[s].filter(b => b[T] <= end)]));
  for (const [k, decide, from] of [["A", b => decisionsA(daily(b)), start], ["B", decisionsB, start], ["C", decisionsC, start2], ["D", decisionsD, start2], ["E", decisionsE, startE],
    ["H", () => [[0, 1, 1, "보유 시작"]], start]]) {
    const sims = RULES.symbols.map(s => simulate(bars[s], decide(bars[s], from), from, k, COINS[s]));
    out[k] = combine(sims);
  }
  return out;
}

function combine(sims) {
  return {
    equity: sims[0].equity.map(([t, e], i) => {
      if (sims[1].equity[i]?.[0] !== t) throw Error("두 코인의 시세 시각이 서로 다릅니다.");
      return [t, e + sims[1].equity[i][1]];
    }),
    trades: sims.flatMap(s => s.trades).sort((a, b) => a.t - b.t || (a.coin < b.coin ? -1 : 1)),
    costs: sims[0].costs + sims[1].costs, weight: { BTC: sims[0].weight, ETH: sims[1].weight },
  };
}

// 연습 모드: 업비트 일봉. 맨 끝은 오늘의 아직 안 끝난 봉이라 시가와 평가에만 쓴다.
export function checkDays(bars, now) {
  bars.forEach((b, i) => {
    if (b[T] !== RULES_P.since + i * DAY) throw Error("업비트 일봉에 빠진 날이 있습니다.");
    if (!(b[L] > 0 && b[L] <= Math.min(b[O], b[C]) && Math.max(b[O], b[C]) <= b[H])) throw Error("업비트 일봉에 잘못된 가격이 있습니다.");
  });
  if (bars.at(-1)?.[T] !== Math.floor(now / DAY) * DAY) throw Error("업비트의 오늘 시세가 아직 없습니다.");
}

export function runPractice(barsByCoin, start = START_P) {
  const sim = (k, decide) => combine(Object.values(COINS).map(c =>
    simulate(barsByCoin[c], decide(barsByCoin[c]), start, k, c, RULES_P.cash, RULES_P.min_order)));
  return { A: sim("A", b => decisionsA(b.map(x => [x[T], x[C]]))), H: sim("H", () => [[0, 1, 1, "보유 시작"]]) };
}

export function stats(equity, cash = RULES.cash) {
  let peak = cash, mdd = 0;
  for (const [, e] of equity) { peak = Math.max(peak, e); mdd = Math.max(mdd, 1 - e / peak); }
  return { ret: equity.length ? equity.at(-1)[1] / cash - 1 : 0, mdd };
}
