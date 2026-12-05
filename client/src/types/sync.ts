import type { Position } from './position'
import type { SupportMsg } from './support'

/**
 * WebSocket message from server
 * From server.js lines 1068-1087
 */
export type WsMessage = WsAtUpdate | WsSyncSignal | WsSettingsChanged | WsPositionsChanged | WsReconnect | WsMarketRadar | WsMarketRadarSnapshot | WsExchangeChanged | WsSupportMessage | WsByoiRequest | WsHeartbeat

/**
 * [2026-11-07] A Build Your Own Indicator order has just been sent. Pushed to
 * admins only, from server/routes/byoi.js.
 *
 * It was emitted for a day with no declaration here and no listener anywhere,
 * so the push went nowhere and the Admin count only moved on a page load.
 * Found by sweeping which frame types the server emits that the client never
 * touches — and the moment the type was missing, the typecheck refused the
 * handler, which is exactly how it should have been caught the first time.
 */
export interface WsByoiRequest {
  type: 'byoi.request'
  data: { id: number; tier: string; title: string }
}

/**
 * [2026-11-07] Application-level heartbeat, every 30s from server.js.
 *
 * Nothing needs to handle it: its whole job is to be a frame the client can
 * SEE, so services/ws.ts can tell a live socket from one the OS froze.
 * Protocol pings are answered by the browser and never reach JavaScript.
 */
export interface WsHeartbeat {
  type: 'hb'
  t: number
}

export interface WsSupportMessage {
  type: 'support.message'
  data: SupportMsg
}

/**
 * [Phase 11.2] Market Radar event broadcast.
 * Emitted by server/services/marketRadar.js every poll (default 60s) when a
 * tracked symbol crosses a category threshold. Market-wide — sent via
 * wsBroadcastAll to every connected session. Subscriber:
 * services/marketRadarRealtime.ts.
 *
 * Dedup is authoritative on the server (5-min window per symbol/category),
 * so the client store stays simple: append to the colored FIFO queue and
 * drop from the front when cap is reached.
 *
 * The "TOP 300" universe is Binance Futures USDT perpetuals ranked by
 * 24h quoteVolume — a liquidity ranking, NOT global market cap.
 */
export type RadarCategory =
  | 'spike1h' | 'dump1h'
  | 'spike4h' | 'dump4h'
  | 'spike24h' | 'dump24h'
  | 'volSpike'
  | 'rankUp' | 'rankDown'
  | 'newTop300' | 'exitTop300'
  | 'fundingExtreme'     // crowded trade — |funding rate| ≥ 0.05% / 8h
  | 'oiSurge'            // |open-interest Δ| ≥ 10% vs 1h ago
  | 'liqLong'            // long position liquidated ≥ $100k notional
  | 'liqShort'           // short position liquidated ≥ $100k notional

export interface RadarEvent {
  ts: number
  symbol: string
  category: RadarCategory
  color: 'green' | 'red'
  price: number | null
  changePct: number | null
  volRatio?: number | null
  rank: number | null
  rankPrev?: number | null
  quoteVolume: number | null
  // ── Phase 11.4 enrichment (server attaches on every emit) ──
  btcDelta?: number | null        // BTCUSDT priceChangePercent24h at emit time
  streakCount?: number | null     // consecutive fires of (symbol, category) within 15 min
  // ── Phase 11.4 category-specific fields (present only for their category) ──
  fundingRate?: number | null     // fundingExtreme — Binance lastFundingRate (per 8h)
  oiChangePct?: number | null     // oiSurge — open-interest % change vs 1h ago
  notional?: number | null        // liqLong / liqShort — price × qty in USD
}

export interface WsMarketRadar {
  type: 'market.radar'
  data: RadarEvent
}

/**
 * [Phase 11.7] Market Radar warm-start snapshot. Emitted by server to every
 * new WebSocket session on connect (see server.js WS connection handler) so
 * the client doesn't start with empty bands on refresh / reconnect / first
 * tab open. Carries the same-shape events already in the server's rolling
 * cache (last 10 min, capped per color) plus the monotonic lastEventTs so
 * the client's stale-replay guard stays consistent.
 */
export interface WsMarketRadarSnapshot {
  type: 'market.radar.snapshot'
  data: {
    green: RadarEvent[]
    red: RadarEvent[]
    lastEventTs: number
  }
}

export interface WsAtUpdate {
  type: 'at_update'
  data: ServerATState
}

/**
 * [Phase 12.A — Batch A] Typed cross-tab / cross-device push fired by the
 * server when /api/exchange/{save,disconnect,verify} mutates the active
 * exchange row, AND as a one-shot warm-start on every WebSocket connect
 * (mirrors Phase 11.7 market.radar.snapshot pattern).
 *
 * Frame carries ONLY the fields needed to render exchange + env labels —
 * no engine state, no positions. Canonical truth is still serverAT; this
 * frame just delivers it to clients instantly without REST polling.
 *
 * Field naming note: shortened (`exchange` / `mode`) at the wire level to
 * keep the frame compact. The client subscriber maps them to the longer
 * store fields (`activeExchange` / `exchangeMode`) — see useServerSync.ts.
 */
export interface WsExchangeChanged {
  type: 'exchange.changed'
  data: {
    exchange: 'binance' | 'bybit' | 'gate' | null
    mode: 'live' | 'testnet' | null
    apiConfigured: boolean
    executionEnv: 'DEMO' | 'TESTNET' | 'REAL' | null
    executionBlockedReason: 'NO_ACTIVE_API_CREDENTIALS' | 'INVALID_ACTIVE_API_CONFIGURATION' | null
    ts: number
  }
}

export interface WsSyncSignal {
  type: 'sync'
}

/**
 * [Phase 3E] Synthetic event emitted by services/ws.ts when the WebSocket
 * re-opens after a previous close (i.e. NOT on first connect). Subscribers
 * use this to trigger canonical-truth refresh (AT state, env flags, position
 * ownership) without waiting for the next server-initiated push or the 30s
 * polling tick. Carries no payload — receivers re-pull authoritative state.
 */
export interface WsReconnect {
  type: 'reconnect'
}

/**
 * Cross-device settings broadcast.
 * Emitted by server POST /api/user/settings → broadcastToUser over /ws/sync
 * (see server/routes/trading.js). Subscriber: services/settingsRealtime.ts.
 */
export interface WsSettingsChanged {
  type: 'settings.changed'
  updated_at?: number
  keys?: string[]
}

/**
 * [MIGRATION-F5 commit 1] Cross-device positions broadcast.
 * Emitted by server over /ws/sync **after** a successful DB commit on any
 * mutation of positions state (open / close / SL-TP hit / partial fill).
 * Carries a full snapshot (MVP design — not true delta), so every message
 * is auto-reconciliating: client applies via `replaceAll(snapshot)` and
 * does not need prior state. Dedup is authoritative on `updated_at`
 * (monotonic ms-since-epoch); client drops messages with
 * `updated_at <= _lastKnownTs`.
 *
 * Gated server-side by feature flag `MF.POSITIONS_WS`. Subscriber:
 * services/positionsRealtime.ts (added in Phase 5 C4). Not yet emitted
 * at C1 — this interface is strict contract only, zero call-site flip.
 */
export interface WsPositionsChanged {
  type: 'positions.changed'
  updated_at: number
  snapshot: PositionsSnapshot
}

/**
 * [MIGRATION-F5 commit 1] Full positions snapshot carried by
 * `WsPositionsChanged`. Shape is deliberately a superset of
 * `ServerSnapshot` (from GET /api/sync/state) so the WS path and the
 * polling fallback (`liveApiSyncState` → `ServerSnapshot`) can converge
 * on the same reducer logic in `positionsStore.replaceAll`.
 *
 * Fields:
 * - `updated_at`: authoritative monotonic timestamp for dedup.
 * - `positions`: complete open-positions array at the emit moment.
 * - `closedIds`: optional, mirrors `ServerSnapshot.closedIds` for
 *   consumers that need the closed-position ledger (Journal, PnL
 *   history). Omitted when the server has no cheap way to compute it;
 *   client must treat absence as "no change to closed set".
 */
export interface PositionsSnapshot {
  updated_at: number
  positions: Position[]
  closedIds?: (string | number)[]
}

/**
 * Server AT state pushed via WebSocket at_update
 * Shape from serverAT.js getFullState() — lines 1763-1791
 */
export interface ServerATState {
  mode: string // 'demo' | 'live'
  enabled: boolean
  atActive: boolean
  apiConfigured: boolean
  exchangeMode: string | null // 'testnet' | 'live' | null
  resolvedEnv: 'DEMO' | 'TESTNET' | 'REAL' | null // [Phase 3D] aligned with executionEnv (canonical truth); null when blocked
  activeExchange?: 'binance' | 'bybit' | 'gate' | null
  // Phase 2C canonical execution env — truth from server _resolveExecutionEnv()
  executionEnv: 'DEMO' | 'TESTNET' | 'REAL' | null
  executionBlockedReason: 'NO_ACTIVE_API_CREDENTIALS' | 'INVALID_ACTIVE_API_CONFIGURATION' | null
  // [Phase 2 S6-B4] Demo-authority signals from server. true ONLY when the
  // corresponding demo carve-out flag (SERVER_AT_DEMO / SERVER_BRAIN_DEMO)
  // is on AND this user is in demo mode. Live/testnet/real users always
  // receive false. Optional for backward compatibility — legacy clients
  // ignore the field, and pre-S6-B4 server payloads omit it (treated as
  // false on the client). Client mirrors these as window read-model flags
  // only; the actual AT-engine gate is wired in S6-B5.
  serverATDemoEnabled?: boolean
  serverBrainDemoEnabled?: boolean

  // Positions — server sends both flat and split
  positions: Position[]
  demoPositions?: Position[]
  livePositions?: Position[]

  // Stats
  stats: ServerATStats
  demoStats?: ServerATStats
  liveStats?: ServerLiveStats

  // Balance — server sends object: { balance, pnl, startBalance }
  demoBalance: number | ServerDemoBalance
  killActive: boolean
  killPct?: number
  killActiveAt?: number
  accountHalt?: { active: boolean; reason?: string | null; ts?: number | null } // [b495]
  killReason?: string | null
  killLoss?: number
  killLimit?: number
  killBalRef?: number
  killModeAtTrigger?: string | null
  dailyPnL: number
  dailyPnLDemo: number
  dailyPnLLive: number
  pnlAtReset: number
  /** [T-MAXTRADES 2026-06-07] Server-side daily max-trades protection state. */
  maxDayProtect?: {
    configured: boolean
    maxDay: number
    dailyEntries: number
    active: boolean
    disabledToday: boolean
    atCap: boolean
    blocking: boolean
  } | null
  ts: number
}

export interface ServerDemoBalance {
  balance: number
  pnl: number
  startBalance: number
}

export interface ServerATStats {
  entries: number
  exits: number
  openCount?: number
  pnl: number
  wins: number
  losses: number
  winRate: number
  dailyPnL: number
}

export interface ServerLiveStats extends ServerATStats {
  enabled: boolean
  tradingUserId: number
  blocked: number
  errors: number
}

/**
 * Server snapshot from GET /api/sync/state
 * From server/routes/sync.js
 */
export interface ServerSnapshot {
  ts: number
  positions: Position[]
  closedIds: (string | number)[]
  demoBalance: number
}

/** Sync state response */
export interface SyncStateResponse {
  ok: boolean
  data: ServerSnapshot | null
}

/** Sync push payload for POST /api/sync/state */
export interface SyncStatePush {
  ts: number
  positions: Position[]
  closedIds: (string | number)[]
  demoBalance: number
}
