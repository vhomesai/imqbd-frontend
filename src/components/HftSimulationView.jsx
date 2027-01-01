import { useEffect, useMemo, useState } from 'react'
import { subscribeOkxOrderBook } from '../api/okxPublic'
import {
  applyLiveTickToPaperSnapshot,
  fetchLatestPaperSnapshot,
} from '../api/paperFeed'
import {
  REAL_BASE_HFT_RUNS,
  REAL_FOURTH_STATE_SESSION_SUMMARY,
} from '../data/realAlgoRuns'
import {
  PYPM_OKX_5M_SIMULATION,
  PYPM_OKX_6PAIR_PERP,
} from '../data/pypmOkxRuns'
import { LIVE_OKX_PAPER_TELEMETRY } from '../data/livePaperTelemetry'
import {
  FEE_TIERS,
  HORIZON_OPTIONS,
  LATENCY_PROFILES,
  runInstitutionalSimulation,
} from '../sim/fourthStateSim'
import EquityChart from './EquityChart'

function fmtUsd(val, decimals = 0) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val)
}

function fmtCompactUsd(val) {
  if (Math.abs(val) >= 1e6) return `$${(val / 1e6).toFixed(2)}M`
  if (Math.abs(val) >= 1e3) return `$${(val / 1e3).toFixed(1)}K`
  return fmtUsd(val)
}

export default function HftSimulationView() {
  const [totalCapitalUsd, setTotalCapitalUsd] = useState(5000000)
  const [activeAllocationPct, setActiveAllocationPct] = useState(50)
  const [profileId, setProfileId] = useState('P1_PLUS_4MS')
  const [feeTierId, setFeeTierId] = useState('VIP_MM_2_5BPS')
  const [horizonDays, setHorizonDays] = useState(365)
  const [slippageSensitivity, setSlippageSensitivity] = useState(1.0)
  const [autoReinvest, setAutoReinvest] = useState(true)
  const [monthlyLicenseFeeUsd, setMonthlyLicenseFeeUsd] = useState(15000)
  const [performanceFeePct, setPerformanceFeePct] = useState(15)
  const [useLiveOkx, setUseLiveOkx] = useState(true)
  const [okxInstId, setOkxInstId] = useState('BTC-USDT')
  const [okxSnapshot, setOkxSnapshot] = useState(null)
  const [okxStatus, setOkxStatus] = useState('connecting')
  const [livePulses, setLivePulses] = useState([])
  const [pypmHorizon, setPypmHorizon] = useState('perp2y')
  const [paperSnapshot, setPaperSnapshot] = useState(LIVE_OKX_PAPER_TELEMETRY)
  const [paperFeedStatus, setPaperFeedStatus] = useState('bundled')

  function applyOptimalCustomerPreset() {
    setProfileId('P1_PLUS_4MS')
    setFeeTierId('VIP_MM_2_5BPS')
    setActiveAllocationPct(50)
    setSlippageSensitivity(1.0)
    setAutoReinvest(true)
  }

  useEffect(() => {
    if (!useLiveOkx) {
      setOkxStatus('paused')
      setOkxSnapshot(null)
      return undefined
    }
    return subscribeOkxOrderBook(okxInstId, {
      onUpdate: (snap) => {
        setOkxSnapshot(snap)
        setLivePulses((prev) => [
          {
            id: `${snap.instId}-${snap.timestampMs}`,
            time: new Date(snap.timestampMs).toLocaleTimeString(),
            instId: snap.instId,
            midPrice: snap.midPrice,
            spreadBps: snap.spreadBps,
            top5DepthUsd: snap.top5DepthUsd,
          },
          ...prev.slice(0, 4),
        ])
      },
      onStatus: setOkxStatus,
    })
  }, [useLiveOkx, okxInstId])

  const liveFeed = useLiveOkx ? okxSnapshot : null

  async function refreshPaperFeed(abortSignal) {
    setPaperFeedStatus('syncing')
    try {
      const fresh = await fetchLatestPaperSnapshot(abortSignal)
      if (!abortSignal?.aborted) {
        setPaperSnapshot(fresh)
        setPaperFeedStatus('live')
      }
    } catch {
      if (!abortSignal?.aborted) {
        setPaperFeedStatus('bundled')
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    refreshPaperFeed(controller.signal)
    const timer = window.setInterval(() => refreshPaperFeed(controller.signal), 300000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [])

  const livePaper = useMemo(
    () => applyLiveTickToPaperSnapshot(paperSnapshot, liveFeed),
    [paperSnapshot, liveFeed],
  )

  const sim = useMemo(
    () =>
      runInstitutionalSimulation({
        totalCapitalUsd,
        activeAllocationPct,
        profileId,
        feeTierId,
        horizonDays,
        slippageSensitivity,
        autoReinvest,
        monthlyLicenseFeeUsd,
        performanceFeePct,
        liveFeed,
      }),
    [
      totalCapitalUsd,
      activeAllocationPct,
      profileId,
      feeTierId,
      horizonDays,
      slippageSensitivity,
      autoReinvest,
      monthlyLicenseFeeUsd,
      performanceFeePct,
      liveFeed,
    ],
  )

  function handleExportTearSheet() {
    const payload = {
      generated_utc: new Date().toISOString(),
      platform: 'IMQbd.org / Fourth State Communications',
      mode: 'CUSTOMER_ALGO_LICENSING_5M_MANAGED_CAPITAL',
      model: 'Ionospheric RF Cross-Market Lead-Lag (TY3 <-> DC2 / Base L2)',
      verified_historical_runs: REAL_BASE_HFT_RUNS,
      live_forward_paper_trader: livePaper,
      pypm_okx_5m_backtests: PYPM_OKX_5M_SIMULATION,
      pypm_okx_6pair_perp: PYPM_OKX_6PAIR_PERP,
      disclosure: 'HYPOTHETICAL_SIMULATION_FOR_CUSTOMER_EVALUATION_ONLY',
      ...sim,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `imqbd_customer_algo_sim_${Math.round(totalCapitalUsd / 1000)}k_${horizonDays}d.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const { summary, economics, customerEconomics, inputs } = sim

  return (
    <div className="sim-shell">
      <section className="hero-panel">
        <div>
          <p className="eyebrow">Customer Algorithm Deployment Simulator</p>
          <h1>Fourth State RF Lead-Lag Algo</h1>
          <p className="subtitle">
            Evaluate licensing our flagship atmospheric RF arbitrage algorithm to manage{' '}
            {fmtUsd(totalCapitalUsd)} of your own proprietary capital for optimal return—combining
            auto-reinvesting L2 execution, real recorded algo runs, and live OKX market data.
          </p>
          <div className="spec-pills mono">
            <span>RF Link: 35.0 ms vs 53.7 ms Fiber</span>
            <span>JevCore Preflight: {REAL_FOURTH_STATE_SESSION_SUMMARY.avgJevLatencyUs} µs</span>
            <span>On-Chain Reverts: 0</span>
          </div>
        </div>

        <div className="api-panel">
          <p className="hint">Net customer ending equity ({horizonDays}d, after algo fees)</p>
          <p className="hero-kpi mono">{fmtUsd(customerEconomics.netCustomerEndingEquityUsd)}</p>
          <p className="hint">
            Net customer profit:{' '}
            <strong className={customerEconomics.netCustomerProfitUsd >= 0 ? 'pos' : 'neg'}>
              {customerEconomics.netCustomerProfitUsd >= 0 ? '+' : ''}
              {fmtUsd(customerEconomics.netCustomerProfitUsd)} (
              {customerEconomics.netCustomerReturnPct >= 0 ? '+' : ''}
              {customerEconomics.netCustomerReturnPct.toFixed(1)}%)
            </strong>
          </p>
          <button type="button" onClick={applyOptimalCustomerPreset}>
            Optimal Capture + Reinvest Preset
          </button>
          <button type="button" className="secondary-btn" onClick={handleExportTearSheet}>
            Export Customer Tear Sheet (JSON)
          </button>
        </div>
      </section>

      <section className="okx-feed-bar panel-box">
        <div className="okx-feed-bar__left">
          <span
            className={`status-dot ${
              okxStatus === 'live' || okxStatus === 'fallback'
                ? 'status-dot--live'
                : 'status-dot--idle'
            }`}
          />
          <div>
            <strong>OKX Public L2 Order Book (Zero-Key)</strong>
            <span className="muted mono okx-status-label">
              {okxStatus === 'live'
                ? 'LIVE WS'
                : okxStatus === 'fallback'
                  ? 'LIVE REST'
                  : okxStatus === 'paused'
                    ? 'PAUSED'
                    : okxStatus === 'error'
                      ? 'OFFLINE (BASELINE)'
                      : 'CONNECTING...'}
            </span>
          </div>
        </div>

        <div className="okx-feed-bar__metrics mono">
          <span>
            Mid: <strong>{okxSnapshot ? fmtUsd(okxSnapshot.midPrice, 2) : '--'}</strong>
          </span>
          <span>
            Spread:{' '}
            <strong>{okxSnapshot ? `${okxSnapshot.spreadBps.toFixed(3)} bps` : '--'}</strong>
          </span>
          <span>
            Top-5 Depth:{' '}
            <strong>{okxSnapshot ? fmtCompactUsd(okxSnapshot.top5DepthUsd) : '--'}</strong>
          </span>
        </div>

        <div className="okx-feed-bar__controls">
          <select
            aria-label="OKX Instrument"
            value={okxInstId}
            onChange={(e) => setOkxInstId(e.target.value)}
            disabled={!useLiveOkx}
          >
            <option value="BTC-USDT">BTC-USDT</option>
            <option value="ETH-USDT">ETH-USDT</option>
          </select>
          <button
            type="button"
            className={`chip-btn ${useLiveOkx ? 'chip-btn--active' : ''}`}
            onClick={() => setUseLiveOkx((v) => !v)}
          >
            {useLiveOkx ? 'Live Feed: ON' : 'Live Feed: OFF'}
          </button>
        </div>
      </section>

      <section className="sim-controls panel-box">
        <div className="control-group">
          <label htmlFor="capital-select">Customer Managed Capital</label>
          <div className="preset-row">
            {[1000000, 2500000, 5000000, 10000000].map((cap) => (
              <button
                key={cap}
                type="button"
                className={`chip-btn ${totalCapitalUsd === cap ? 'chip-btn--active' : ''}`}
                onClick={() => setTotalCapitalUsd(cap)}
              >
                {fmtCompactUsd(cap)}
              </button>
            ))}
          </div>
          <input
            id="capital-select"
            type="number"
            min={250000}
            max={50000000}
            step={250000}
            value={totalCapitalUsd}
            onChange={(e) => setTotalCapitalUsd(Math.max(250000, Number(e.target.value) || 250000))}
          />
        </div>

        <div className="control-group">
          <label htmlFor="alloc-slider">
            Active HFT Sleeve: <span className="mono">{activeAllocationPct}%</span> (
            {fmtCompactUsd(economics.activeCapitalUsd)} active /{' '}
            {fmtCompactUsd(economics.reserveCapitalUsd)} reserve)
          </label>
          <input
            id="alloc-slider"
            type="range"
            min={10}
            max={80}
            step={5}
            value={activeAllocationPct}
            onChange={(e) => setActiveAllocationPct(Number(e.target.value))}
          />
          <small className="muted">
            Day 1 tranche: {fmtUsd(economics.effectiveTrancheUsd)} (scales to{' '}
            {fmtUsd(economics.endingTrancheUsd)} via reinvest)
          </small>
        </div>

        <div className="control-group">
          <label htmlFor="latency-select">RF Latency Profile</label>
          <select
            id="latency-select"
            value={profileId}
            onChange={(e) => setProfileId(e.target.value)}
          >
            {LATENCY_PROFILES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} ({(p.fillRate * 100).toFixed(1)}% fill)
              </option>
            ))}
          </select>
          <small className="muted">{inputs.profile.competitionTier}</small>
        </div>

        <div className="control-group">
          <label htmlFor="fee-select">Exchange / Pool Fee Tier</label>
          <select id="fee-select" value={feeTierId} onChange={(e) => setFeeTierId(e.target.value)}>
            {FEE_TIERS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
          <small className="muted">{inputs.feeTier.note}</small>
        </div>

        <div className="control-group">
          <label htmlFor="license-input">
            Algo License: <span className="mono">{fmtUsd(monthlyLicenseFeeUsd)}/mo</span> +{' '}
            <span className="mono">{performanceFeePct}%</span> perf
          </label>
          <div className="license-grid">
            <input
              id="license-input"
              type="number"
              min={0}
              max={100000}
              step={2500}
              value={monthlyLicenseFeeUsd}
              onChange={(e) => setMonthlyLicenseFeeUsd(Math.max(0, Number(e.target.value) || 0))}
              aria-label="Monthly License Fee USD"
            />
            <input
              type="number"
              min={0}
              max={35}
              step={1}
              value={performanceFeePct}
              onChange={(e) =>
                setPerformanceFeePct(Math.min(35, Math.max(0, Number(e.target.value) || 0)))
              }
              aria-label="Performance Fee Percentage"
            />
          </div>
          <small className="muted">
            Total algo fee ({horizonDays}d): {fmtCompactUsd(customerEconomics.totalAlgoCostUsd)}
          </small>
        </div>

        <div className="control-group">
          <label>Horizon & Reinvestment</label>
          <div className="preset-row">
            {HORIZON_OPTIONS.map((h) => (
              <button
                key={h.days}
                type="button"
                className={`chip-btn ${horizonDays === h.days ? 'chip-btn--active' : ''}`}
                onClick={() => setHorizonDays(h.days)}
              >
                {h.label}
              </button>
            ))}
          </div>
          <div className="reinvest-row">
            <button
              type="button"
              className={`chip-btn ${autoReinvest ? 'chip-btn--active' : ''}`}
              onClick={() => setAutoReinvest((v) => !v)}
            >
              Auto-Reinvest: {autoReinvest ? 'ON' : 'OFF'}
            </button>
            <small className="muted">
              Edge:{' '}
              <strong className={economics.netEdgeBps >= 0 ? 'pos' : 'neg'}>
                {economics.netEdgeBps.toFixed(2)} bps/fill
              </strong>
            </small>
          </div>
        </div>
      </section>

      <section className="kpi-strip">
        <article className="metric-card">
          <span>Gross Algo Return (Pre-Fee)</span>
          <strong className={`mono ${summary.annualizedReturnPct >= 0 ? 'pos' : 'neg'}`}>
            {summary.annualizedReturnPct >= 0 ? '+' : ''}
            {summary.annualizedReturnPct.toFixed(1)}%
          </strong>
          <small>Gross PnL: {fmtCompactUsd(customerEconomics.grossAlgoPnlUsd)}</small>
        </article>

        <article className="metric-card">
          <span>Customer License ROI & Payback</span>
          <strong className="mono pos">
            {customerEconomics.licenseRoiMultiple.toFixed(1)}x ROI
          </strong>
          <small>
            Base license payback:{' '}
            {customerEconomics.paybackDays > 0
              ? `${customerEconomics.paybackDays.toFixed(1)} days`
              : '--'}
          </small>
        </article>

        <article className="metric-card">
          <span>Tranche Scaling (Day 1 → End)</span>
          <strong className="mono">
            {fmtCompactUsd(economics.effectiveTrancheUsd)} →{' '}
            {fmtCompactUsd(economics.endingTrancheUsd)}
          </strong>
          <small>
            Max DD -{summary.maxDrawdownPct.toFixed(2)}% | Win {summary.winDayRatePct.toFixed(1)}%
          </small>
        </article>

        <article className="metric-card">
          <span>Zero-Gas Revert Protection</span>
          <strong className="mono pos">{summary.revertsOnChain} Reverts</strong>
          <small>
            Sharpe {summary.sharpeRatio.toFixed(2)} | Gas {fmtUsd(summary.totalGasPaidUsd)}
          </small>
        </article>
      </section>

      <section className="panel-box">
        <div className="response-panel__heading">
          <h2>Managed Capital Equity Curve vs. Risk-Free Reserve</h2>
          <p className="mono">
            Reinvest Uplift: +{fmtCompactUsd(summary.reinvestmentUpliftUsd)} | Algo Cost:{' '}
            {fmtCompactUsd(customerEconomics.totalAlgoCostUsd)}
          </p>
        </div>
        <EquityChart
          series={sim.dailySeries}
          startingCapital={totalCapitalUsd}
          showUncompounded={autoReinvest}
        />
      </section>

      <section className="two-col-grid">
        <article className="panel-box">
          <h2>Verified Real Algo Runs (Base L2 Telemetry)</h2>
          <p className="muted">
            Recorded JevCore preflight & private-builder cycles ({REAL_FOURTH_STATE_SESSION_SUMMARY.fillsAtPlus4Ms}/
            {REAL_FOURTH_STATE_SESSION_SUMMARY.actionablePulses} fills at +4ms RF, 0 reverts).
          </p>
          <table className="data-table mono">
            <thead>
              <tr>
                <th>Cycle</th>
                <th>Pair</th>
                <th>Div (bps)</th>
                <th>Net</th>
                <th>Builder</th>
              </tr>
            </thead>
            <tbody>
              {REAL_BASE_HFT_RUNS.map((run) => (
                <tr key={run.cycleId}>
                  <td>{run.cycleId.slice(-4)}</td>
                  <td>{run.pair}</td>
                  <td>{run.divergenceBps.toFixed(1)}</td>
                  <td className="pos">+{fmtUsd(run.netProfitUsd, 2)}</td>
                  <td>{run.builder}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>

        <article className="panel-box">
          <h2>Live OKX Market Pulses & Capacity</h2>
          <p className="muted">
            Real-time OKX top-5 L2 snapshots feeding current tranche sizing (
            {fmtCompactUsd(economics.effectiveTrancheUsd)}) and spread edge.
          </p>
          <table className="data-table mono">
            <thead>
              <tr>
                <th>Time</th>
                <th>Pair</th>
                <th>Mid</th>
                <th>Spread</th>
                <th>Depth</th>
              </tr>
            </thead>
            <tbody>
              {livePulses.length > 0 ? (
                livePulses.map((p) => (
                  <tr key={p.id}>
                    <td>{p.time}</td>
                    <td>{p.instId}</td>
                    <td>{fmtUsd(p.midPrice, 2)}</td>
                    <td>{p.spreadBps.toFixed(3)} bps</td>
                    <td>{fmtCompactUsd(p.top5DepthUsd)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="muted">
                    Waiting for live OKX L2 order-book tick...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </article>
      </section>

      <section className="two-col-grid">
        <article className="panel-box">
          <h2>Latency Sensitivity ({horizonDays}D)</h2>
          <p className="muted">
            Impact of Fourth State atmospheric RF speed advantage on {fmtCompactUsd(totalCapitalUsd)}{' '}
            managed capital.
          </p>
          <table className="data-table mono">
            <thead>
              <tr>
                <th>Profile</th>
                <th>Fill %</th>
                <th>Net bps</th>
                <th>Gross PnL</th>
              </tr>
            </thead>
            <tbody>
              {sim.latencyComparison.map((row) => (
                <tr key={row.id} className={row.id === profileId ? 'row-active' : ''}>
                  <td>{row.label}</td>
                  <td>{row.fillRatePct.toFixed(1)}%</td>
                  <td className={row.netEdgeBps >= 0 ? 'pos' : 'neg'}>
                    {row.netEdgeBps.toFixed(2)}
                  </td>
                  <td className={row.projectedPnlUsd >= 0 ? 'pos' : 'neg'}>
                    {fmtCompactUsd(row.projectedPnlUsd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>

        <article className="panel-box">
          <h2>Order-Book Capacity Curve</h2>
          <p className="muted">
            Square-root L2 market impact caps per-pulse sweep at $250K, preserving edge as managed
            capital scales.
          </p>
          <table className="data-table mono">
            <thead>
              <tr>
                <th>Capital</th>
                <th>Tranche</th>
                <th>Impact</th>
                <th>Ann. Yield</th>
              </tr>
            </thead>
            <tbody>
              {sim.capacityCurve.map((row) => (
                <tr key={row.capitalUsd} className={row.capitalUsd === totalCapitalUsd ? 'row-active' : ''}>
                  <td>{fmtCompactUsd(row.capitalUsd)}</td>
                  <td>{fmtCompactUsd(row.effectiveTrancheUsd)}</td>
                  <td>{row.marketImpactBps.toFixed(2)} bps</td>
                  <td className={row.annualizedYieldPct >= 0 ? 'pos' : 'neg'}>
                    {row.annualizedYieldPct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      </section>

      <section className="two-col-grid">
        <article className="panel-box">
          <div className="response-panel__heading">
            <h2>Live Forward OKX Paper Portfolio ($5M)</h2>
            <button
              type="button"
              className="chip-btn"
              onClick={() => refreshPaperFeed()}
              disabled={paperFeedStatus === 'syncing'}
            >
              {paperFeedStatus === 'syncing'
                ? 'Syncing…'
                : paperFeedStatus === 'live'
                  ? 'Live Sync ✓'
                  : 'Refresh Feed'}
            </button>
          </div>
          <p className="muted">
            Cycle #{livePaper.cycle_number} ({livePaper.timestamp_utc.slice(0, 16).replace('T', ' ')} UTC)
            {' · '}Equity:{' '}
            <strong className={livePaper.portfolio.total_return_pct >= 0 ? 'pos' : 'neg'}>
              {fmtUsd(livePaper.portfolio.total_equity_usd, 2)} (
              {livePaper.portfolio.total_return_pct >= 0 ? '+' : ''}
              {livePaper.portfolio.total_return_pct.toFixed(3)}%)
            </strong>
            {' · '}uPnL:{' '}
            <strong className={livePaper.portfolio.unrealized_pnl_usd >= 0 ? 'pos' : 'neg'}>
              {livePaper.portfolio.unrealized_pnl_usd >= 0 ? '+' : ''}
              {fmtUsd(livePaper.portfolio.unrealized_pnl_usd, 2)}
            </strong>
            {' · '}Reserve: {fmtCompactUsd(livePaper.portfolio.reserve_cash_usd)}
          </p>
          <table className="data-table mono">
            <thead>
              <tr>
                <th>Pair</th>
                <th>Side</th>
                <th>Entry → Mark</th>
                <th>Notional</th>
                <th>uPnL</th>
              </tr>
            </thead>
            <tbody>
              {livePaper.open_positions.length > 0 ? (
                livePaper.open_positions.map((pos) => (
                  <tr key={pos.symbol} className={pos.live_tick ? 'row-active' : ''}>
                    <td>{pos.symbol}</td>
                    <td className={pos.side === 'LONG' ? 'pos' : 'neg'}>{pos.side}</td>
                    <td>
                      {pos.entry_price >= 100
                        ? `${pos.entry_price.toFixed(2)} → ${pos.mark_price.toFixed(2)}`
                        : `${pos.entry_price.toFixed(4)} → ${pos.mark_price.toFixed(4)}`}
                    </td>
                    <td>{fmtCompactUsd(pos.notional_usd)}</td>
                    <td className={pos.unrealized_pnl_usd >= 0 ? 'pos' : 'neg'}>
                      {pos.unrealized_pnl_usd >= 0 ? '+' : ''}
                      {fmtUsd(pos.unrealized_pnl_usd, 2)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="muted">
                    Flat — waiting for next confirmed 1H crossover passing meta-labeling gate.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </article>

        <article className="panel-box">
          <h2>6-Pair Live 1H Signal &amp; Meta-Labeling Radar</h2>
          <p className="muted">
            Purged 1H Random Forest ({livePaper.model_diagnostics.training_trades} trades,{' '}
            {(livePaper.model_diagnostics.positive_class_rate * 100).toFixed(1)}% base WR) scoring
            live OKX pairs against 50% gate; streaming {okxInstId} tick live-marks matching position.
          </p>
          <table className="data-table mono">
            <thead>
              <tr>
                <th>Pair</th>
                <th>Trend</th>
                <th>P(win)</th>
                <th>72h Vol</th>
                <th>TWAP-10</th>
              </tr>
            </thead>
            <tbody>
              {livePaper.signal_radar.map((r) => (
                <tr key={r.symbol} className={r.symbol === okxInstId ? 'row-active' : ''}>
                  <td>{r.symbol}</td>
                  <td className={r.trend_regime === 'BULL' ? 'pos' : 'neg'}>{r.trend_regime}</td>
                  <td className={r.meta_pass ? 'pos' : 'muted'}>
                    {(r.meta_prob * 100).toFixed(1)}% {r.meta_pass ? 'PASS' : 'HOLD'}
                  </td>
                  <td>{(r.ann_vol * 100).toFixed(1)}%</td>
                  <td>{r.est_twap10_impact_bps.toFixed(2)} bps</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      </section>

      <section className="two-col-grid">
        <article className="panel-box">
          <h2>PyPM OKX $5M Historical Backtests</h2>
          <p className="muted">
            Real OKX v5 candles &amp; SWAP funding (50% active sleeve + 4.25% APY reserve,
            square-root L2 impact &amp; TWAP-10).
          </p>
          <div className="preset-row" style={{ marginBottom: '0.75rem' }}>
            {[
              { id: 'perp2y', label: '6-Pair Perp (2Y)' },
              { id: 'perp1hMeta', label: '6-Pair 1H Meta-ML' },
              { id: 'rolling2y', label: '2-Pair OOS (2Y)' },
              { id: 'intraday1H', label: '1H (90D)' },
              { id: 'intraday15m', label: '15m (30D)' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`chip-btn ${pypmHorizon === opt.id ? 'chip-btn--active' : ''}`}
                onClick={() => setPypmHorizon(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {(() => {
            const isPerpView = pypmHorizon === 'perp2y' || pypmHorizon === 'perp1hMeta'
            const runs =
              pypmHorizon === 'perp2y'
                ? PYPM_OKX_6PAIR_PERP.daily2yPerpSuite
                : pypmHorizon === 'perp1hMeta'
                  ? PYPM_OKX_6PAIR_PERP.intraday1hOosSuite
                  : pypmHorizon === 'rolling2y'
                    ? PYPM_OKX_5M_SIMULATION.rollingWalkForwardOos2Y.runs
                    : pypmHorizon === 'intraday1H'
                      ? PYPM_OKX_5M_SIMULATION.intraday1H.runs
                      : PYPM_OKX_5M_SIMULATION.intraday15m.runs
            return (
              <table className="data-table mono">
                <thead>
                  <tr>
                    <th>Strategy</th>
                    <th>Equity</th>
                    <th>Ret</th>
                    <th>Sharpe</th>
                    <th>{isPerpView ? 'Funding' : 'Max DD'}</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r.strategy}>
                      <td>
                        {r.strategy
                          .replace(' (50% Active + Reserve)', '')
                          .replace(' (Vol + Funding, No Stop)', ' (Signal Exit)')}
                      </td>
                      <td>{fmtCompactUsd(r.final_equity)}</td>
                      <td className={r.percent_return >= 0 ? 'pos' : 'neg'}>
                        {r.percent_return >= 0 ? '+' : ''}
                        {(r.percent_return * 100).toFixed(1)}%
                      </td>
                      <td>{r.sharpe_ratio.toFixed(2)}</td>
                      {isPerpView ? (
                        <td className={r.net_funding_pnl_usd >= 0 ? 'pos' : 'neg'}>
                          {r.net_funding_pnl_usd >= 0 ? '+' : ''}
                          {fmtCompactUsd(r.net_funding_pnl_usd)}
                        </td>
                      ) : (
                        <td>-{(r.percent_max_drawdown * 100).toFixed(1)}%</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          })()}
        </article>

        <article className="panel-box">
          <h2>L2 TWAP Impact, Funding &amp; 1H Meta-ML Edge</h2>
          <p className="muted">
            2026 Bear 6-Pair L/S Perp:{' '}
            <strong className="pos">
              +{(PYPM_OKX_6PAIR_PERP.bear2026LsPerp.percent_return * 100).toFixed(1)}%
            </strong>{' '}
            ({fmtCompactUsd(PYPM_OKX_6PAIR_PERP.bear2026LsPerp.final_equity)}, Sharpe{' '}
            {PYPM_OKX_6PAIR_PERP.bear2026LsPerp.sharpe_ratio.toFixed(2)}, Short PnL +
            {fmtCompactUsd(PYPM_OKX_6PAIR_PERP.bear2026LsPerp.short_net_pnl_usd)} vs. -53.6% basket).
            1H Meta-ML precision:{' '}
            <strong>
              {(PYPM_OKX_6PAIR_PERP.intraday1hMetaDiagnostics.raw_primary_precision * 100).toFixed(1)}%
              {' → '}
              {(PYPM_OKX_6PAIR_PERP.intraday1hMetaDiagnostics.filtered_precision * 100).toFixed(1)}%
            </strong>{' '}
            ({PYPM_OKX_6PAIR_PERP.intraday1hMetaDiagnostics.meta_signals_kept}/
            {PYPM_OKX_6PAIR_PERP.intraday1hMetaDiagnostics.primary_signals_seen} signals).
          </p>
          <table className="data-table mono">
            <thead>
              <tr>
                <th>Fee Tier (1H 90D)</th>
                <th>Mode</th>
                <th>Impact</th>
                <th>Exec Cost</th>
              </tr>
            </thead>
            <tbody>
              {PYPM_OKX_5M_SIMULATION.intraday1H.feeImpactMatrix.map((row) => (
                <tr
                  key={`${row.tier_id}-${row.mode}`}
                  className={row.tier_id === feeTierId && row.mode === 'TWAP-10' ? 'row-active' : ''}
                >
                  <td>{row.label.split(' (')[0]}</td>
                  <td>{row.mode}</td>
                  <td>{row.avg_impact_bps.toFixed(2)} bps</td>
                  <td>{fmtCompactUsd(row.total_execution_cost_usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      </section>

      <section className="disclosure-box">
        <strong>Customer Evaluation & Methodology Disclosure:</strong> Figures shown represent a
        hypothetical, capacity-constrained simulation of licensing the Fourth State RF Lead-Lag
        algorithm to manage {fmtUsd(totalCapitalUsd)} in proprietary capital and do not guarantee
        future performance. Historical cycle rows reflect recorded Base L2 JevCore telemetry, and
        live market metrics stream from OKX public L2 order-book feeds (zero API keys).
      </section>
    </div>
  )
}
