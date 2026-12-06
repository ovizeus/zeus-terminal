/**
 * Ring5 UI panel (Day 6) — admin-only observability for ML Plan v3 Phase B
 * influence pipeline. Three sections: audit trail (polled), live eligibility
 * check (form), live posteriors viewer (form).
 */

import { useCallback, useEffect, useState } from 'react'
import {
    fetchRing5Audit,
    fetchRing5Eligibility,
    fetchRing5Posteriors,
    fetchRing5InfluenceStatus,
    postRing5InfluenceSeed,
    fetchRing5Aggregate,
    fetchRing5Cells,
    fetchRing5Timeseries,
    fetchRing5BanditPosterior,
    type Ring5AuditRow,
    type Ring5EligibilityResult,
    type Ring5PosteriorsResponse,
    type Ring5InfluenceStatusResponse,
    type Ring5AggregateBucket,
    type Ring5Cell,
    type Ring5TimeseriesBucket,
    type Ring5BanditPosteriorResponse, fetchRing5ShadowReport, type Ring5ShadowReport, type Ring5ShadowBEThreshold, type Ring5ShadowTSCheckpoint } from './ring5Api'

// SVG sparkline — minimal, no chart lib. Renders a polyline through n values
// normalized to height. Width scales to fit container; height fixed.
function Sparkline({ data, color = '#00d4ff', width = 200, height = 36 }:
    { data: number[]; color?: string; width?: number; height?: number }) {
    if (!data || data.length === 0) return null
    const max = Math.max(...data, 1)
    const stepX = data.length > 1 ? width / (data.length - 1) : 0
    const points = data.map((v, i) =>
        `${(i * stepX).toFixed(1)},${(height - (v / max) * height).toFixed(1)}`
    ).join(' ')
    return (
        <svg className="omega-ring5-sparkline" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            <polyline points={points} fill="none" stroke={color} strokeWidth="1.5" />
        </svg>
    )
}

const POLL_INTERVAL_MS = 5000
const AUDIT_LIMIT = 50

function fmtTs(ts: number): string {
    const d = new Date(ts)
    const hh = String(d.getHours()).padStart(2, '0')
    const mm = String(d.getMinutes()).padStart(2, '0')
    const ss = String(d.getSeconds()).padStart(2, '0')
    const ms = String(d.getMilliseconds()).padStart(3, '0')
    return `${hh}:${mm}:${ss}.${ms}`
}

function statusClass(status: string): string {
    switch (status) {
        case 'accepted': return 'omega-ring5-status-accepted'
        case 'rejected': return 'omega-ring5-status-rejected'
        case 'skipped': return 'omega-ring5-status-skipped'
        default: return ''
    }
}

interface QueryForm {
    userId: string
    env: string
    symbol: string
    regime: string
}

const DEFAULT_FORM: QueryForm = {
    userId: '1', env: 'DEMO', symbol: 'BTCUSDT', regime: 'trending'
}

interface Ring5PanelProps {
    forceExpanded?: boolean
}

export function Ring5Panel({ forceExpanded = false }: Ring5PanelProps = {}) {
    const [expandedState, setExpanded] = useState(false)
    const expanded = forceExpanded || expandedState
    const [audit, setAudit] = useState<Ring5AuditRow[]>([])
    const [auditLoading, setAuditLoading] = useState(false)
    const [auditError, setAuditError] = useState<string | null>(null)

    const [eligForm, setEligForm] = useState<QueryForm>(DEFAULT_FORM)
    const [eligResult, setEligResult] = useState<Ring5EligibilityResult | null>(null)
    const [eligError, setEligError] = useState<string | null>(null)

    const [postForm, setPostForm] = useState<QueryForm>(DEFAULT_FORM)
    const [postResult, setPostResult] = useState<Ring5PosteriorsResponse | null>(null)
    const [postError, setPostError] = useState<string | null>(null)

    const [influenceStatus, setInfluenceStatus] = useState<Ring5InfluenceStatusResponse | null>(null)
    const [influenceError, setInfluenceError] = useState<string | null>(null)
    const [seedBusy, setSeedBusy] = useState(false)

    const [aggBuckets, setAggBuckets] = useState<Ring5AggregateBucket[]>([])
    const [aggTotal, setAggTotal] = useState(0)
    const [aggError, setAggError] = useState<string | null>(null)
    const [cells, setCells] = useState<Ring5Cell[]>([])
    const [cellsError, setCellsError] = useState<string | null>(null)
    const [tsBuckets, setTsBuckets] = useState<Ring5TimeseriesBucket[]>([])

    // [Wave 9 Worktrack B] Bandit eligibility tracker — operator decision support
    const [banditView, setBanditView] = useState<Ring5BanditPosteriorResponse | null>(null)
    const [banditError, setBanditError] = useState<string | null>(null)

    const reloadAggregate = useCallback(async () => {
        try {
            const r = await fetchRing5Aggregate()
            setAggBuckets(r.buckets)
            setAggTotal(r.totalRows)
            setAggError(null)
        } catch (err) {
            setAggError(err instanceof Error ? err.message : String(err))
        }
    }, [])

    const reloadCells = useCallback(async () => {
        try {
            const r = await fetchRing5Cells({ limit: 50 })
            setCells(r.cells)
            setCellsError(null)
        } catch (err) {
            setCellsError(err instanceof Error ? err.message : String(err))
        }
    }, [])

    const reloadTimeseries = useCallback(async () => {
        try {
            const r = await fetchRing5Timeseries()
            setTsBuckets(r.buckets)
        } catch (_) { /* silent — sparkline optional */ }
    }, [])

    const reloadBanditView = useCallback(async () => {
        try {
            const r = await fetchRing5BanditPosterior({ limit: 100 })
            setBanditView(r)
            setBanditError(null)
        } catch (err) {
            setBanditError(err instanceof Error ? err.message : String(err))
        }
    }, [])

    useEffect(() => {
        if (!expanded) return
        reloadAggregate()
        reloadCells()
        reloadTimeseries()
        reloadBanditView()
        const t = setInterval(() => {
            reloadAggregate()
            reloadCells()
            reloadTimeseries()
            reloadBanditView()
        }, POLL_INTERVAL_MS * 2)  // poll at half audit cadence
        return () => clearInterval(t)
    }, [reloadAggregate, reloadCells, reloadTimeseries, reloadBanditView, expanded])

    // [2026-11-22] raportul din umbra (toate conturile), in dolari
    const [shadow, setShadow] = useState<Ring5ShadowReport | null>(null)
    const [shadowDays, setShadowDays] = useState(7)
    const [shadowError, setShadowError] = useState<string | null>(null)
    useEffect(() => {
        if (!expanded) return
        let alive = true
        fetchRing5ShadowReport(shadowDays)
            .then((r) => { if (alive) { setShadow(r); setShadowError(null) } })
            .catch((err) => { if (alive) setShadowError(err instanceof Error ? err.message : String(err)) })
        return () => { alive = false }
    }, [expanded, shadowDays])

    const reloadInfluenceStatus = useCallback(async () => {
        try {
            const s = await fetchRing5InfluenceStatus()
            setInfluenceStatus(s)
        } catch (err) {
            setInfluenceError(err instanceof Error ? err.message : String(err))
        }
    }, [])

    useEffect(() => {
        if (!expanded) return
        reloadInfluenceStatus()
    }, [reloadInfluenceStatus, expanded])

    async function handleSeed() {
        setSeedBusy(true)
        setInfluenceError(null)
        try {
            await postRing5InfluenceSeed()
            await reloadInfluenceStatus()
        } catch (err) {
            setInfluenceError(err instanceof Error ? err.message : String(err))
        } finally {
            setSeedBusy(false)
        }
    }

    const reloadAudit = useCallback(async () => {
        setAuditLoading(true)
        setAuditError(null)
        try {
            const res = await fetchRing5Audit({ limit: AUDIT_LIMIT })
            setAudit(res.rows)
        } catch (err) {
            setAuditError(err instanceof Error ? err.message : String(err))
        } finally {
            setAuditLoading(false)
        }
    }, [])

    useEffect(() => {
        if (!expanded) return
        reloadAudit()
        const t = setInterval(reloadAudit, POLL_INTERVAL_MS)
        return () => clearInterval(t)
    }, [reloadAudit, expanded])

    async function handleCheckEligibility(e: React.FormEvent) {
        e.preventDefault()
        setEligError(null)
        try {
            const res = await fetchRing5Eligibility({
                userId: parseInt(eligForm.userId, 10),
                env: eligForm.env,
                symbol: eligForm.symbol,
                regime: eligForm.regime,
            })
            setEligResult(res.eligibility)
        } catch (err) {
            setEligError(err instanceof Error ? err.message : String(err))
            setEligResult(null)
        }
    }

    async function handleQueryPosteriors(e: React.FormEvent) {
        e.preventDefault()
        setPostError(null)
        try {
            const res = await fetchRing5Posteriors({
                userId: parseInt(postForm.userId, 10),
                env: postForm.env,
                symbol: postForm.symbol,
                regime: postForm.regime,
            })
            setPostResult(res)
        } catch (err) {
            setPostError(err instanceof Error ? err.message : String(err))
            setPostResult(null)
        }
    }

    return (
        <div className="omega-ring5-panel">
            {!forceExpanded && (
                <button
                    type="button"
                    className={`omega-ring5-header omega-ring5-header-button${expanded ? ' expanded' : ''}`}
                    onClick={() => setExpanded(e => !e)}
                    aria-expanded={expanded}
                >
                    <span className="omega-ring5-chevron">{expanded ? '▼' : '▶'}</span>
                    <span className="omega-ring5-title">RING5 INFLUENCE PIPELINE</span>
                    <span className="omega-ring5-tag">Day 5 admin-only</span>
                </button>
            )}

            {expanded && <>

            <section className="omega-ring5-section">
                <h3 className="omega-ring5-section-title">Influence activation</h3>
                {influenceError && <div className="omega-ring5-error">{influenceError}</div>}
                {influenceStatus && (
                    <div className="omega-ring5-result">
                        <div>
                            Status:{' '}
                            <strong className={influenceStatus.active ? 'omega-ring5-status-accepted' : 'omega-ring5-status-skipped'}>
                                {influenceStatus.active ? 'ACTIVE' : 'INACTIVE'}
                            </strong>
                        </div>
                        <div>Version ID: <code>{influenceStatus.versionId ?? '—'}</code></div>
                        <div>PreReg ID: <code>{influenceStatus.preRegId ?? '—'}</code></div>
                        <div>PreReg State: <code>{influenceStatus.preRegState ?? '—'}</code></div>
                    </div>
                )}
                <div className="omega-ring5-form">
                    <button type="button" onClick={handleSeed} disabled={seedBusy}>
                        {seedBusy ? 'Seeding…' : (influenceStatus?.active ? 'Re-check status' : 'Seed influence (activate)')}
                    </button>
                </div>
                {!influenceStatus?.active && (
                    <div className="omega-ring5-loading">
                        Seeding creates version + 30-day preReg. Eligibility still requires ≥30 obs per cell before wrap mutates fusion.
                    </div>
                )}
            </section>

            <section className="omega-ring5-section" data-testid="r5-shadow">
                <h3 className="omega-ring5-section-title">Shadow results — all accounts</h3>
                <div className="omega-ring5-form">
                    {[1, 7, 14, 30].map((d) => (
                        <button key={d} type="button" onClick={() => setShadowDays(d)} disabled={shadowDays === d}>{d}d</button>
                    ))}
                </div>
                {shadowError && <div className="omega-ring5-error">{shadowError}</div>}
                {shadow && (
                    <div className="omega-ring5-result">
                        <div>
                            Mode:{' '}
                            <strong className={shadow.applyOn ? 'omega-ring5-status-accepted' : 'omega-ring5-status-skipped'}>
                                {shadow.applyOn ? 'APPLIED' : 'SHADOW — recorded, not applied'}
                            </strong>
                        </div>
                        <div>Bot trades closed: <strong>{shadow.total.ring5.trades}</strong> · with a Ring5 decision: <strong>{shadow.total.ring5.matched}</strong></div>
                        <div>
                            Ring5 would have blocked <strong>{shadow.total.ring5.wouldBlock.n}</strong> entries
                            ({shadow.total.ring5.wouldBlock.losers} losers, {shadow.total.ring5.wouldBlock.winners} winners)
                            → effect <strong className={shadow.total.ring5.blockEffect >= 0 ? 'omega-ring5-status-accepted' : 'omega-ring5-status-rejected'}>
                                {shadow.total.ring5.blockEffect >= 0 ? '+' : ''}{shadow.total.ring5.blockEffect.toFixed(2)}$</strong>
                        </div>
                        <div>Smaller size on {shadow.total.ring5.wouldShrink.n} · confidence boost on {shadow.total.ring5.boost.n} (size never goes up)</div>
                        <table className="omega-ring5-audit-table">
                            <thead><tr><th>Stop to entry after</th><th>Armed</th><th>Hit</th><th>Winners cut</th><th>Effect</th></tr></thead>
                            <tbody>
                                {shadow.thresholds.map((t) => {
                                    const x = shadow.total.breakeven[String(t)] as Ring5ShadowBEThreshold | undefined
                                    if (!x) return null
                                    return (
                                        <tr key={t}>
                                            <td>+{t}%</td><td>{x.armed}</td><td>{x.hit}</td><td>{x.hitWinners}</td>
                                            <td className={x.effect >= 0 ? 'omega-ring5-status-accepted' : 'omega-ring5-status-rejected'}>{x.effect >= 0 ? '+' : ''}{x.effect.toFixed(2)}$</td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                        <div className="omega-ring5-loading">
                            Effect = money the change would have added (+) or cost (−) on the same trades. Real P&L: {shadow.total.breakeven.realPnl.toFixed(2)}$.
                            Breakeven is measured from the moment positions start reporting, so older trades show no data.
                        </div>
                        {/* [b524] time-stop din umbra (b523) + marcajul „SL never moved" */}
                        {shadow.total.timeStop && shadow.total.timeStop.checkpoints.length > 0 && (
                            <table className="omega-ring5-audit-table" data-testid="r5-timestop">
                                <thead><tr><th>Time-stop if under +0.1% after</th><th>Tracked</th><th>Would close</th><th>Winners cut</th><th>Real</th><th>Shadow</th><th>Effect</th></tr></thead>
                                <tbody>
                                    {shadow.total.timeStop.checkpoints.map((m) => {
                                        const x = shadow.total.timeStop![String(m)] as Ring5ShadowTSCheckpoint | undefined
                                        if (!x) return null
                                        return (
                                            <tr key={m}>
                                                <td>{m} min</td><td>{x.n}</td><td>{x.cut}</td><td>{x.winnersCut}</td>
                                                <td>{x.realCut.toFixed(2)}$</td><td>{x.shadowCut.toFixed(2)}$</td>
                                                <td className={x.effect >= 0 ? 'omega-ring5-status-accepted' : 'omega-ring5-status-rejected'}>{x.effect >= 0 ? '+' : ''}{x.effect.toFixed(2)}$</td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        )}
                        {shadow.total.dslMark && (
                            <div data-testid="r5-slmark">
                                Exits where DSL never moved the stop: <strong>{shadow.total.dslMark.notMoved.n}</strong> ({shadow.total.dslMark.notMoved.pnl >= 0 ? '+' : ''}{shadow.total.dslMark.notMoved.pnl.toFixed(2)}$)
                                {' · '}stop moved: <strong>{shadow.total.dslMark.moved.n}</strong> ({shadow.total.dslMark.moved.pnl >= 0 ? '+' : ''}{shadow.total.dslMark.moved.pnl.toFixed(2)}$)
                            </div>
                        )}
                        {shadow.total.timeStop && shadow.total.timeStop.checkpoints.length > 0 && (
                            <div className="omega-ring5-loading">
                                Time-stop: a trade that never reached +0.1% by that minute would have been closed at that minute's price (fees not included).
                                Recorded since 6 Dec; nothing is closed for real.
                            </div>
                        )}
                    </div>
                )}
            </section>

            <section className="omega-ring5-section">
                <h3 className="omega-ring5-section-title">
                    Audit aggregate (last 24h, {aggTotal} rows total)
                </h3>
                {tsBuckets.length > 0 && (
                    <div className="omega-ring5-sparkline-wrap">
                        <span className="omega-ring5-sparkline-label">Activity 2h (5min buckets):</span>
                        <Sparkline data={tsBuckets.map(b => b.n)} />
                        <span className="omega-ring5-sparkline-meta">
                            {tsBuckets.length} buckets · max {Math.max(...tsBuckets.map(b => b.n))} rows
                        </span>
                    </div>
                )}
                {aggError && <div className="omega-ring5-error">{aggError}</div>}
                {aggBuckets.length === 0 && !aggError && (
                    <div className="omega-ring5-empty">No audit data in last 24h.</div>
                )}
                {aggBuckets.length > 0 && (
                    <table className="omega-ring5-audit-table">
                        <thead>
                            <tr>
                                <th>Symbol</th>
                                <th>Regime</th>
                                <th>Status</th>
                                <th>Count</th>
                                <th>Avg P2 conf</th>
                                <th>Avg proposed</th>
                            </tr>
                        </thead>
                        <tbody>
                            {aggBuckets.map((b, i) => (
                                <tr key={`${b.symbol}-${b.regime}-${b.gate_status}-${i}`}>
                                    <td>{b.symbol}</td>
                                    <td>{b.regime}</td>
                                    <td className={statusClass(b.gate_status)}>{b.gate_status}</td>
                                    <td>{b.n}</td>
                                    <td>{b.avg_p2_conf ? b.avg_p2_conf.toFixed(1) : '—'}</td>
                                    <td>{b.avg_proposed_conf ? b.avg_proposed_conf.toFixed(1) : '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>

            <section className="omega-ring5-section">
                <h3 className="omega-ring5-section-title">
                    Eligibility tracker — seed go/no-go signal
                </h3>
                {banditError && <div className="omega-ring5-error">{banditError}</div>}
                {banditView && (
                    <>
                        <div className="omega-ring5-result">
                            <div>
                                Eligible cells:{' '}
                                <strong className={banditView.summary.eligible_cells > 0 ? 'omega-ring5-status-accepted' : 'omega-ring5-status-skipped'}>
                                    {banditView.summary.eligible_cells} / {banditView.summary.total_cells}
                                </strong>{' '}
                                (threshold: {banditView.summary.threshold_obs} obs)
                            </div>
                            <div>
                                {banditView.summary.eligible_cells === 0
                                    ? 'Cold start — bandit gathering observations. Seed safe but inert until any cell reaches threshold.'
                                    : 'At least one cell eligible — seeding will activate influence on eligible cells.'}
                            </div>
                        </div>
                        {banditView.cells.length > 0 && (
                            <table className="omega-ring5-post-table">
                                <thead>
                                    <tr>
                                        <th>Lvl</th>
                                        <th>Env</th>
                                        <th>Symbol</th>
                                        <th>Regime</th>
                                        <th>Obs</th>
                                        <th>Posterior</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {banditView.cells.slice(0, 20).map(c => {
                                        const eligColor = c.eligible
                                            ? 'omega-ring5-status-accepted'
                                            : (c.observation_count >= 10 ? '' : 'omega-ring5-status-skipped')
                                        return (
                                            <tr key={`${c.level}:${c.cell_key}`}>
                                                <td>{c.level}</td>
                                                <td>{c.env ?? '—'}</td>
                                                <td>{c.symbol ?? '—'}</td>
                                                <td>{c.regime ?? '—'}</td>
                                                <td>{c.observation_count}</td>
                                                <td>{c.posterior_mean != null ? c.posterior_mean.toFixed(3) : '—'}</td>
                                                <td className={eligColor}>
                                                    {c.eligible ? 'ELIGIBLE' : (c.observation_count >= 10 ? 'WARMING' : 'COLD')}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        )}
                    </>
                )}
            </section>

            <section className="omega-ring5-section">
                <h3 className="omega-ring5-section-title">
                    Bandit cells (L4 user-owned, top {cells.length})
                </h3>
                {cellsError && <div className="omega-ring5-error">{cellsError}</div>}
                {cells.length === 0 && !cellsError && (
                    <div className="omega-ring5-empty">No bandit observations yet — waiting for trade closes.</div>
                )}
                {cells.length > 0 && (
                    <table className="omega-ring5-post-table">
                        <thead>
                            <tr>
                                <th>Cell key (user:env:symbol:regime)</th>
                                <th>α</th>
                                <th>β</th>
                                <th>Observations</th>
                                <th>Win rate</th>
                            </tr>
                        </thead>
                        <tbody>
                            {cells.map(c => {
                                const winRate = c.observationCount > 0
                                    ? ((c.alpha - 1) / c.observationCount * 100).toFixed(1)
                                    : '—'
                                return (
                                    <tr key={c.cellKey}>
                                        <td>{c.cellKey}</td>
                                        <td>{c.alpha}</td>
                                        <td>{c.beta}</td>
                                        <td>{c.observationCount}</td>
                                        <td>{winRate === '—' ? '—' : winRate + '%'}</td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                )}
            </section>

            <section className="omega-ring5-section">
                <h3 className="omega-ring5-section-title">
                    Audit trail (last {AUDIT_LIMIT}, polled {POLL_INTERVAL_MS / 1000}s)
                </h3>
                {auditError && <div className="omega-ring5-error">{auditError}</div>}
                {auditLoading && audit.length === 0 && (
                    <div className="omega-ring5-loading">Loading…</div>
                )}
                {audit.length === 0 && !auditLoading && !auditError && (
                    <div className="omega-ring5-empty">No audit rows yet.</div>
                )}
                {audit.length > 0 && (
                    <table className="omega-ring5-audit-table">
                        <thead>
                            <tr>
                                <th>TS</th>
                                <th>User</th>
                                <th>Env</th>
                                <th>Symbol</th>
                                <th>Regime</th>
                                <th>P2 dir/conf</th>
                                <th>Proposed conf</th>
                                <th>Status</th>
                                <th>Reason</th>
                            </tr>
                        </thead>
                        <tbody>
                            {audit.map(r => (
                                <tr key={r.id}>
                                    <td>{fmtTs(r.created_at)}</td>
                                    <td>{r.user_id}</td>
                                    <td>{r.env}</td>
                                    <td>{r.symbol}</td>
                                    <td>{r.regime}</td>
                                    <td>{r.phase2_dir} / {r.phase2_confidence}</td>
                                    <td>{r.proposed_confidence}</td>
                                    <td className={statusClass(r.gate_status)}>{r.gate_status}</td>
                                    <td>{r.gate_reason}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>

            <section className="omega-ring5-section">
                <h3 className="omega-ring5-section-title">Eligibility check (live)</h3>
                <form className="omega-ring5-form" onSubmit={handleCheckEligibility}>
                    <input
                        placeholder="userId"
                        value={eligForm.userId}
                        onChange={e => setEligForm({ ...eligForm, userId: e.target.value })}
                    />
                    <input
                        placeholder="env"
                        value={eligForm.env}
                        onChange={e => setEligForm({ ...eligForm, env: e.target.value })}
                    />
                    <input
                        placeholder="symbol"
                        value={eligForm.symbol}
                        onChange={e => setEligForm({ ...eligForm, symbol: e.target.value })}
                    />
                    <input
                        placeholder="regime"
                        value={eligForm.regime}
                        onChange={e => setEligForm({ ...eligForm, regime: e.target.value })}
                    />
                    <button type="submit">Check</button>
                </form>
                {eligError && <div className="omega-ring5-error">{eligError}</div>}
                {eligResult && (
                    <div className="omega-ring5-result">
                        <div>
                            Eligible: <strong>{eligResult.eligible ? 'YES' : 'NO'}</strong>
                        </div>
                        <div>Reason: <code>{eligResult.reason}</code></div>
                        <div>Observations: <strong>{eligResult.observationCount}</strong></div>
                        <div>PreReg status: <code>{eligResult.preRegStatus ?? '—'}</code></div>
                        <div>Version ID: <code>{eligResult.versionId ?? '—'}</code></div>
                    </div>
                )}
            </section>

            <section className="omega-ring5-section">
                <h3 className="omega-ring5-section-title">Posteriors viewer (live)</h3>
                <form className="omega-ring5-form" onSubmit={handleQueryPosteriors}>
                    <input
                        placeholder="userId"
                        value={postForm.userId}
                        onChange={e => setPostForm({ ...postForm, userId: e.target.value })}
                    />
                    <input
                        placeholder="env"
                        value={postForm.env}
                        onChange={e => setPostForm({ ...postForm, env: e.target.value })}
                    />
                    <input
                        placeholder="symbol"
                        value={postForm.symbol}
                        onChange={e => setPostForm({ ...postForm, symbol: e.target.value })}
                    />
                    <input
                        placeholder="regime"
                        value={postForm.regime}
                        onChange={e => setPostForm({ ...postForm, regime: e.target.value })}
                    />
                    <button type="submit">Query</button>
                </form>
                {postError && <div className="omega-ring5-error">{postError}</div>}
                {postResult && (
                    <table className="omega-ring5-post-table">
                        <thead>
                            <tr>
                                <th>Level</th>
                                <th>Cell key</th>
                                <th>α</th>
                                <th>β</th>
                                <th>Observations</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(['L0', 'L1', 'L2', 'L3', 'L4'] as const).map(k => {
                                const p = postResult.posteriors[k]
                                return (
                                    <tr key={k}>
                                        <td>{k}</td>
                                        <td>{p ? p.cellKey : '—'}</td>
                                        <td>{p ? p.alpha : '—'}</td>
                                        <td>{p ? p.beta : '—'}</td>
                                        <td>{p ? p.observationCount : '—'}</td>
                                    </tr>
                                )
                            })}
                            <tr className="omega-ring5-post-effective">
                                <td>effective</td>
                                <td>{postResult.effective.cellKey}</td>
                                <td>{postResult.effective.alpha}</td>
                                <td>{postResult.effective.beta}</td>
                                <td>{postResult.effective.observationCount}</td>
                            </tr>
                        </tbody>
                    </table>
                )}
            </section>

            </>}
        </div>
    )
}
