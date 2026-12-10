// Token Radar's model, radar-4: one sealed snapshot in, one ranked board out.
//
// The board ranks genuine pre-token candidates: every slug on the snapshot's
// watchlist, plus every other protocol that passes the same test the watchlist
// was built with (records no token, not a wrapped, staked or bridged product
// of a token that already trades, not a versioned pool, not an exchange). A
// protocol the watchlist leaves out is ranked on the same terms, never
// special-cased by name: one function scores every row.
//
// Implied value follows only from the snapshot's own figures:
//
//   implied = tvl_usd x categoryMultiple x growthMultiple
//                     x maturityMultiple x chainMultiple
//
//   categoryMultiple  the category's token-economics multiple of TVL, fitted
//                     from this snapshot. For each category, the live-token
//                     protocols with a positive market cap give an ordinary
//                     least-squares fit of log(market cap) = a + b x log(TVL).
//                     The fitted multiple is the fit's implied market-cap-to-
//                     TVL ratio at the category's median live TVL:
//                     exp(a) x medianTVL^(b-1). A fit is used only when it
//                     rests on at least three protocols, the TVLs vary, and
//                     the fitted multiple lands in a sane band; otherwise the
//                     category falls back to the median market-cap-to-TVL
//                     ratio of its live protocols, then to the reference
//                     table below, then to the default. The fit's quality
//                     (R-squared and sample size) is carried on every row and
//                     shown in the dashboard, so a reader can see which
//                     multiples the snapshot itself supports and which ones
//                     lean on the reference table.
//   growthMultiple    1 + clamp(change_7d, -50, 200) / 100 x 0.8:
//                     a protocol growing 200% in a week is worth 2.6x a
//                     flat one at the same TVL; one shrinking 50% is 0.6x.
//   maturityMultiple  0.55 + 0.45 x min(age_days, 1095) / 1095:
//                     the longer a protocol has run with no token, the
//                     more credible its launch is; unknown age counts 365.
//   chainMultiple     1 + 0.03 x min(chains - 1, 10):
//                     each extra chain widens the future holder base.
//
// Nothing is hardcoded by protocol name. Live-token protocols (a market cap,
// a CoinGecko id or a symbol on record) are never ranked: the dashboard shows
// them apart, at the market's own value, under Live tokens.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** How much the snapshot backs one row's implied value. */
export type Confidence = 'high' | 'medium' | 'low';

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  chain_step: number;
  chain_max_steps: number;
  calibration_min_sample: number;
  ols_multiple_floor: number;
  ols_multiple_cap: number;
  confidence_high_sample: number;
  confidence_high_r2: number;
  confidence_medium_sample: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.8,
  growth_floor: -50,
  growth_cap: 200,
  maturity_floor: 0.55,
  maturity_range: 0.45,
  maturity_days: 1095,
  unknown_age_days: 365,
  chain_step: 0.03,
  chain_max_steps: 10,
  calibration_min_sample: 3,
  ols_multiple_floor: 0.05,
  ols_multiple_cap: 1.5,
  confidence_high_sample: 8,
  confidence_high_r2: 0.5,
  confidence_medium_sample: 8,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-4';

/** How many live-token protocols the Live tokens view carries, by market cap. */
export const LIVE_ROWS = 24;

/**
 * The reference multiples of TVL, by what the category does with its TVL.
 * Used only where the snapshot itself offers too few live-token protocols
 * to fit or take a median for the category: the snapshot's own fit and
 * median take precedence over this table.
 */
export const REFERENCE_MULTIPLES: Readonly<Record<string, number>> = {
  dexs: 0.38,
  derivatives: 0.38,
  perpetual: 0.38,
  lending: 0.34,
  cdp: 0.34,
  options: 0.34,
  'leveraged farming': 0.32,
  'basis trading': 0.32,
  prediction: 0.32,
  'yield aggregator': 0.3,
  yield: 0.3,
  chain: 0.3,
  rwa: 0.26,
  'onchain capital allocator': 0.26,
  'risk curators': 0.26,
  'liquidity manager': 0.26,
  farm: 0.26,
  stablecoin: 0.24,
  'staking pool': 0.22,
  insurance: 0.22,
};

export const DEFAULT_CATEGORY_MULTIPLE = 0.25;

/** Where a category's multiple came from: the snapshot's own fit, its median, the reference table, or the default. */
export type CategorySource = 'ols' | 'median' | 'reference' | 'default';

/** One category's log-log fit: log(mcap) = intercept + slope x log(TVL). */
export interface CategoryFit {
  intercept: number;
  slope: number;
  r2: number;
  median_tvl: number;
  fitted_multiple: number;
}

/** One calibrated category: its multiple, how many live protocols set it, the source, and the fit behind it. */
export interface CalibratedCategory {
  category: string;
  multiple: number;
  sample: number;
  source: 'ols' | 'median' | 'reference';
  fit: CategoryFit | null;
  median_multiple: number;
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    category_source: CategorySource;
    category_sample: number;
    category_r2: number | null;
    confidence: Confidence;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, farm plan included. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  category_source: CategorySource;
  category_sample: number;
  category_r2: number | null;
  confidence: Confidence;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  on_watchlist: boolean;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the calibration, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  reference_multiples: Readonly<Record<string, number>>;
  default_category_multiple: number;
  calibration: CalibratedCategory[];
  model_version: string;
  watchlist_size: number;
  board_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The middle value of a sorted list (the mean of the two middles when even). */
function median(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n % 2 === 1) return sorted[(n - 1) / 2]!;
  return (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2;
}

/**
 * An ordinary least-squares fit of log(market cap) against log(TVL) for one
 * category's live-token protocols. Returns null when there are too few points
 * or the TVLs do not vary, so no slope exists. The fitted multiple is the
 * fit's implied market-cap-to-TVL ratio at the category's median live TVL:
 * with mcap = exp(a) x TVL^b, the ratio at a TVL is exp(a) x TVL^(b-1).
 * R-squared is 1 minus the residual sum of squares over the total sum of
 * squares of log(market cap); it is 0 when the fit explains nothing and 1
 * when it explains everything.
 */
export function logLogFit(points: { tvl: number; mcap: number }[]): CategoryFit | null {
  const n = points.length;
  if (n < MODEL.calibration_min_sample) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of points) {
    if (p.tvl <= 0 || p.mcap <= 0) continue;
    xs.push(Math.log(p.tvl));
    ys.push(Math.log(p.mcap));
  }
  if (xs.length < MODEL.calibration_min_sample) return null;
  const m = xs.length;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < m; i++) {
    sumX += xs[i]!;
    sumY += ys[i]!;
  }
  const meanX = sumX / m;
  const meanY = sumY / m;
  let sxx = 0;
  let sxy = 0;
  let sst = 0;
  for (let i = 0; i < m; i++) {
    const dx = xs[i]! - meanX;
    const dy = ys[i]! - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    sst += dy * dy;
  }
  if (sxx <= 0 || sst <= 0) return null;
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  let ssr = 0;
  for (let i = 0; i < m; i++) {
    const residual = ys[i]! - (intercept + slope * xs[i]!);
    ssr += residual * residual;
  }
  const r2 = 1 - ssr / sst;
  const tvls = points.map((p) => p.tvl).sort((a, b) => a - b);
  const medianTvl = median(tvls);
  const fittedMultiple = Math.exp(intercept) * Math.pow(medianTvl, slope - 1);
  if (!Number.isFinite(fittedMultiple) || fittedMultiple <= 0) return null;
  return { intercept, slope, r2, median_tvl: medianTvl, fitted_multiple: fittedMultiple };
}

/**
 * The calibration: for each category, a log-log fit of its live-token
 * protocols' market caps against their TVLs, when at least three such
 * protocols exist. A fit whose multiple lands outside the sane band is
 * set aside and the category keeps its median market-cap-to-TVL ratio
 * instead. A zero market cap is not a price, so it never enters a sample;
 * a category with too few live protocols is left out and falls back to
 * the reference table.
 */
export function calibrateMultiples(snapshot: Snapshot, minSample: number = MODEL.calibration_min_sample): Map<string, CalibratedCategory> {
  const byCategory = new Map<string, SnapshotProtocol[]>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0) continue;
    if (p.tvl_usd <= 0) continue;
    if (p.category === null) continue;
    const key = p.category.toLowerCase();
    const list = byCategory.get(key);
    if (list === undefined) byCategory.set(key, [p]);
    else list.push(p);
  }
  const out = new Map<string, CalibratedCategory>();
  for (const [key, members] of byCategory) {
    if (members.length < minSample) continue;
    const ratios = members.map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
    const medianMultiple = median(ratios);
    const fit = logLogFit(members.map((p) => ({ tvl: p.tvl_usd, mcap: p.mcap_usd! })));
    let multiple = medianMultiple;
    let source: 'ols' | 'median' = 'median';
    let usedFit: CategoryFit | null = null;
    if (fit !== null && fit.fitted_multiple >= MODEL.ols_multiple_floor && fit.fitted_multiple <= MODEL.ols_multiple_cap) {
      multiple = fit.fitted_multiple;
      source = 'ols';
      usedFit = fit;
    }
    out.set(key, { category: key, multiple, sample: members.length, source, fit: usedFit, median_multiple: medianMultiple });
  }
  return out;
}

/** The merged multiple table: the snapshot's calibration over the reference table, same key wins to the calibration. */
export function mergedMultiples(calibrated: Map<string, CalibratedCategory>): Map<string, CalibratedCategory> {
  const merged = new Map<string, CalibratedCategory>();
  for (const [key, value] of Object.entries(REFERENCE_MULTIPLES)) {
    merged.set(key, { category: key, multiple: value, sample: 0, source: 'reference', fit: null, median_multiple: value });
  }
  for (const [key, value] of calibrated) {
    merged.set(key, value);
  }
  return merged;
}

/** The category's multiple of TVL: the longest matching key wins, else the default. */
export function categoryMultiple(
  category: string | null,
  table: Map<string, CalibratedCategory>,
): { multiple: number; source: CategorySource; sample: number; r2: number | null } {
  if (category === null) return { multiple: DEFAULT_CATEGORY_MULTIPLE, source: 'default', sample: 0, r2: null };
  const c = category.toLowerCase();
  let best = -1;
  let found: CalibratedCategory | null = null;
  for (const [key, value] of table) {
    if (c.includes(key) && key.length > best) {
      best = key.length;
      found = value;
    }
  }
  if (found === null) return { multiple: DEFAULT_CATEGORY_MULTIPLE, source: 'default', sample: 0, r2: null };
  return { multiple: found.multiple, source: found.source, sample: found.sample, r2: found.fit === null ? null : found.fit.r2 };
}

/**
 * How much the snapshot backs one row's implied value: high when the
 * category's fit rests on many live protocols and explains most of the
 * spread, medium when the fit exists or the median rests on many, low
 * when the number leans on a thin sample, the reference table or the
 * default. The label is a guide to the evidence, never a second ranking.
 */
export function confidenceFor(source: CategorySource, sample: number, r2: number | null): Confidence {
  if (source === 'ols' && r2 !== null && sample >= MODEL.confidence_high_sample && r2 >= MODEL.confidence_high_r2) return 'high';
  if (source === 'ols') return 'medium';
  if (source === 'median' && sample >= MODEL.confidence_medium_sample) return 'medium';
  return 'low';
}

/** The four multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  table: Map<string, CalibratedCategory>,
): {
  implied: number;
  categoryMult: number;
  categorySource: CategorySource;
  categorySample: number;
  categoryR2: number | null;
  confidence: Confidence;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  chainMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const cat = categoryMultiple(protocol.category, table);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const extraChains = Math.min(Math.max(protocol.chains.length - 1, 0), model.chain_max_steps);
  const chainMult = 1 + extraChains * model.chain_step;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * cat.multiple * growthMult * maturityMult * chainMult));
  return {
    implied,
    categoryMult: cat.multiple,
    categorySource: cat.source,
    categorySample: cat.sample,
    categoryR2: cat.r2,
    confidence: confidenceFor(cat.source, cat.sample, cat.r2),
    growthPct,
    growthMult,
    maturityMult,
    chainMult,
    age,
  };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whole words that mark a wrapped, staked or bridged product of a token that already trades. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Exchange names a protocol name must not begin with. */
const EXCHANGE_PREFIX = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;

/** Categories that are a product of a token that already trades, not a launch of their own. */
const PRODUCT_CATEGORIES = new Set(['bridge', 'canonical bridge', 'liquid staking', 'liquid restaking', 'restaked btc', 'cex']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, not an exchange,
 * not a versioned pool, and not a wrapped, staked or bridged product of a
 * token that already trades. This is the watchlist's own test, applied to
 * every protocol instead of only the ones above the floor.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category.toLowerCase())) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; calibration: CalibratedCategory[] } {
  const calibrated = calibrateMultiples(snapshot, model.calibration_min_sample);
  const table = mergedMultiples(calibrated);
  const calibration: CalibratedCategory[] = [...calibrated.values()].sort((a, b) =>
    a.category < b.category ? -1 : a.category > b.category ? 1 : 0,
  );

  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it is ranked.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // Every other genuine pre-token candidate, at any size: the floor is never
  // the whole board, and a small fast grower can outrank a large flat one.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, table);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const board = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      category_multiple: s.categoryMult,
      category_source: s.categorySource,
      category_sample: s.categorySample,
      category_r2: s.categoryR2,
      confidence: s.confidence,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      chain_multiplier: round4(s.chainMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
  return { board, calibration };
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The second chain a protocol names, or null. */
function secondChainOf(p: SnapshotProtocol): string | null {
  return p.chains.length > 1 ? p.chains[1]! : null;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 500;
  if (p.tvl_usd >= 100_000_000) return 250;
  if (p.tvl_usd >= 10_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 90;
  if (age < 365) return 60;
  return 45;
}

/** The category's main action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('leveraged farm') || c.includes('basis trading')) return `Put $${capital} into ${name}'s strategy vault on ${chain} and hold it through one full funding cycle.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Lend $${capital} of USDC on ${name} (${chain}) and borrow at most 40% of it, keeping the health factor above 2.`;
  if (c.includes('dex')) return `Add $${capital} of liquidity to ${name}'s largest pool on ${chain} as a balanced pair and leave the LP tokens staked.`;
  if (c.includes('yield aggregator')) return `Deposit $${capital} into a ${name} vault on ${chain} that routes across its strategies and hold the vault shares.`;
  if (c.includes('yield') || c.includes('farm')) return `Deposit $${capital} of USDC into ${name}'s highest-yield vault on ${chain} and let the position compound.`;
  if (c.includes('derivative') || c.includes('perpetual')) return `Deposit $${capital} of USDC as margin on ${name} (${chain}), open one small hedged trade, and close it inside the same week.`;
  if (c.includes('prediction')) return `Fund the wallet with $${capital} and take one small position in a ${name} market on ${chain}.`;
  if (c.includes('rwa')) return `Mint or buy $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it in the farm wallet.`;
  if (c.includes('onchain capital allocator') || c.includes('risk curator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares for the whole hold period.`;
  if (c.includes('liquidity manager')) return `Deposit $${capital} into a ${name} managed liquidity position on ${chain} and let it rebalance for you.`;
  if (c.includes('staking pool')) return `Stake $${capital} of the chain asset through ${name} on ${chain} and keep the staking receipt in the farm wallet.`;
  if (c.includes('stable')) return `Mint or hold $${capital} of the stable asset issued through ${name} on ${chain}.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active for the whole hold period.`;
  if (c.includes('chain')) return `Bridge $${capital} to ${chain} through ${name}'s official bridge and use it in one dApp on the chain.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The second action: a mirror on the second chain, or a second product on the first. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const second = secondChainOf(p);
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (second !== null) {
    return `Mirror the position on ${second}: move half the capital there so the wallet is active on two chains ${name} runs on.`;
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow $${Math.max(25, Math.round(capital / 4))} against the supply and repay it within the same week, so the wallet shows borrowing as well as lending.`;
  if (c.includes('dex')) return `Swap a small amount through the same pool once, so the wallet holds both LP and swap history on ${chain}.`;
  if (c.includes('derivative') || c.includes('perpetual')) return `Place one limit order on ${name} (${chain}) and let it fill or cancel it after a day, so the wallet shows order activity too.`;
  return `Use ${name}'s app a second way on ${chain} — vote, claim, or stake a small amount — so the wallet shows more than one kind of action.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time.
 * The plan is derived from the protocol's own record (category, chains, TVL,
 * age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 250 ? 8 : 4;
  return [
    {
      text: `Open a fresh wallet used only for this farm, fund it from an exchange, and keep its seed phrase on paper, never in a screenshot or a chat.`,
      cost: 'about $2 of gas for the first transfer',
      time: '10 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(p, capital, chain),
      cost: `about $${Math.max(2, Math.round(gas / 2))} of gas`,
      time: '10 minutes',
    },
    {
      text: `Repeat one qualifying action every week for the next ${hold} days — a deposit, a swap, a vote or a claim on ${chain} — so the wallet shows steady use instead of a single deposit.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Keep the position open for at least ${hold} days so the activity lands in more than one of the protocol's snapshots.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Open ${p.name}'s own points or rewards page and confirm the wallet is tracked; claim only through the link the protocol itself publishes, and never pay anyone to claim for you.`,
      cost: 'no fee to check',
      time: '10 minutes',
    },
    {
      text: `Record the wallet, the dates and every transaction hash in a farm log, then unwind in two steps: withdraw half, wait a day, and withdraw the rest, keeping a little behind for gas.`,
      cost: 'about $4 of gas to unwind',
      time: '5 minutes to log, 2 days to unwind',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live tokens view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, farm plan included. */
export function radarRow(row: BoardRow, watchlist: ReadonlySet<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    category_source: row.model.category_source,
    category_sample: row.model.category_sample,
    category_r2: row.model.category_r2,
    confidence: row.model.confidence,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    on_watchlist: watchlist.has(row.slug),
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const { board, calibration } = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    reference_multiples: REFERENCE_MULTIPLES,
    default_category_multiple: DEFAULT_CATEGORY_MULTIPLE,
    calibration,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, new Set(snapshot.watchlist))),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `the board holds ${board.length} rows, under the gate's 100`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
