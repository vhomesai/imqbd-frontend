import { useEffect, useMemo, useState } from 'react'
import { subscribeOkxOrderBook } from '../api/okxPublic'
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
  const [activeAllocationPct, setActiveAllocationPct] = useState(40)
  const [profileId, setProfileId] = useState('P1_PLUS_4MS')
  const [feeTierId, setFeeTierId] = useState('VIP_PRIME_5BPS')
  const [horizonDays, setHorizonDays] = useState(365)
  const [slippageSensitivity, setSlippageSensitivity] = useState(1.0)
  const [autoReinvest, setAutoReinvest] = useState(true)
  const [useLiveOkx, setUseLiveOkx] = useState(true)
  const [okxInstId, setOkxInstId] = useState('BTC-USDT')
  const [okxSnapshot, setOkxSnapshot] = useState(null)
  const [okxStatus, setOkxStatus] = useState('connecting')

  function applyOptimizedPreset() {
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
      onUpdate: setOkxSnapshot,
      onStatus: setOkxStatus,
    })
  }, [useLiveOkx, okxInstId])

  const liveFeed = useLiveOkx ? okxSnapshot : null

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
      liveFeed,
    ],
  )

  function handleExportTearSheet() {
    const payload = {
      generated_utc: new Date().toISOString(),
      platform: 'IMQbd.org / Fourth State Communications',
      model: 'Ionospheric RF Cross-Market Lead-Lag (TY3 <-> DC2 / Base L2)',
      disclosure: 'HYPOTHETICAL_SIMULATION_FOR_INSTITUTIONAL_EVALUATION_ONLY',
      ...sim,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `imqbd_fourth_state_hft_${Math.round(totalCapitalUsd / 1000)}k_${horizonDays}d.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const { summary, economics, inputs } = sim

  return (
    <div className="sim-shell">
      <section className="hero-panel">
        <div>
          <p className="eyebrow">Institutional Strategy Simulation</p>
          <h1>Fourth State RF Lead-Lag HFT</h1>
          <p className="subtitle">
            Capacity-aware {fmtUsd(totalCapitalUsd)} institutional allocation model for the Tokyo
            (TY3) to Ashburn (DC2 / Base L2) atmospheric RF arbitrage corridor, incorporating L2
            order-book impact, exchange fee tiers, and Zero-Gas Sentinel preflight protection.
          </p>
          <div className="spec-pills mono">
            <span>RF Link: 35.0 ms vs 53.7 ms Fiber</span>
            <span>Burst Interface: 150 µs</span>
            <span>On-Chain Reverts: 0</span>
          </div>
        </div>

        <div className="api-panel">
          <p className="hint">Projected ending value ({horizonDays}d)</p>
          <p className="hero-kpi mono">{fmtUsd(summary.endingEquityUsd)}</p>
          <p className="hint">
            Net simulated PnL:{' '}
            <strong className={summary.netProfitUsd >= 0 ? 'pos' : 'neg'}>
              {summary.netProfitUsd >= 0 ? '+' : ''}
              {fmtUsd(summary.netProfitUsd)} ({summary.totalReturnPct >= 0 ? '+' : ''}
              {summary.totalReturnPct.toFixed(1)}%)
            </strong>
          </p>
          <button type="button" onClick={applyOptimizedPreset}>
            Load Optimized Capture + Reinvest
          </button>
          <button type="button" className="secondary-btn" onClick={handleExportTearSheet}>
            Export Tear Sheet (JSON)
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
            Mid:{' '}
            <strong>
              {okxSnapshot ? fmtUsd(okxSnapshot.midPrice, 2) : '--'}
            </strong>
          </span>
          <span>
            Spread:{' '}
            <strong>
              {okxSnapshot ? `${okxSnapshot.spreadBps.toFixed(3)} bps` : '--'}
            </strong>
          </span>
          <span>
            Top-5 Depth:{' '}
            <strong>
              {okxSnapshot ? fmtCompactUsd(okxSnapshot.top5DepthUsd) : '--'}
            </strong>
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
          <label htmlFor="capital-select">Commitment Capital</label>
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
            Effective per-pulse tranche: {fmtUsd(economics.effectiveTrancheUsd)} (capped at $250K
            L2 depth)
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
          <label>Simulation Horizon</label>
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
        </div>

        <div className="control-group">
          <label htmlFor="slippage-slider">
            L2 Book-Impact Stress: <span className="mono">{slippageSensitivity.toFixed(1)}x</span>
          </label>
          <input
            id="slippage-slider"
            type="range"
            min={0.5}
            max={2.5}
            step={0.25}
            value={slippageSensitivity}
            onChange={(e) => setSlippageSensitivity(Number(e.target.value))}
          />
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
          <span>Annualized Return (CAGR)</span>
          <strong className={`mono ${summary.annualizedReturnPct >= 0 ? 'pos' : 'neg'}`}>
            {summary.annualizedReturnPct >= 0 ? '+' : ''}
            {summary.annualizedReturnPct.toFixed(1)}%
          </strong>
          <small>
            {autoReinvest && summary.reinvestmentUpliftUsd > 0
              ? `Reinvest uplift: +${fmtCompactUsd(summary.reinvestmentUpliftUsd)}`
              : 'vs 4.25% T-Bill benchmark'}
          </small>
        </article>

        <article className="metric-card">
          <span>Tranche Scaling (Day 1 → End)</span>
          <strong className="mono">
            {fmtCompactUsd(economics.effectiveTrancheUsd)} →{' '}
            {fmtCompactUsd(economics.endingTrancheUsd)}
          </strong>
          <small>
            Sharpe {summary.sharpeRatio.toFixed(2)} | Sortino {summary.sortinoRatio.toFixed(2)}
          </small>
        </article>

        <article className="metric-card">
          <span>Max Drawdown</span>
          <strong className="mono">-{summary.maxDrawdownPct.toFixed(2)}%</strong>
          <small>Win-day rate: {summary.winDayRatePct.toFixed(1)}%</small>
        </article>

        <article className="metric-card">
          <span>Zero-Gas Revert Protection</span>
          <strong className="mono pos">{summary.revertsOnChain} Reverts</strong>
          <small>Gas paid on wins: {fmtUsd(summary.totalGasPaidUsd)}</small>
        </article>
      </section>

      <section className="panel-box">
        <div className="response-panel__heading">
          <h2>Simulated Equity Curve vs. Risk-Free Reserve</h2>
          <p className="mono">
            Active HFT PnL: {fmtUsd(summary.totalHftNetPnlUsd)} | Reserve Yield:{' '}
            {fmtUsd(summary.totalReserveYieldUsd)}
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
          <h2>Latency Sensitivity ({horizonDays}D)</h2>
          <p className="muted">
            Impact of Fourth State atmospheric RF speed advantage at {fmtCompactUsd(totalCapitalUsd)}{' '}
            commitment.
          </p>
          <table className="data-table mono">
            <thead>
              <tr>
                <th>Profile</th>
                <th>Fill %</th>
                <th>Net bps</th>
                <th>Proj. PnL</th>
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
            Square-root L2 market impact caps per-pulse sweep at $250K, preserving edge as total
            AUM scales.
          </p>
          <table className="data-table mono">
            <thead>
              <tr>
                <th>AUM</th>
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

      <section className="disclosure-box">
        <strong>Hypothetical Simulation & Methodology Disclosure:</strong> Figures shown above are
        deterministic, capacity-constrained simulations for institutional evaluation only and do not
        represent audited live fund returns or a guarantee of future performance. Underlying
        parameters derive from the Fourth State Communications Tokyo (TY3) ↔ Ashburn (DC2 / Base
        L2) RF Lead-Lag model (7,200 actionable pulses/session, $0.0018 Base L2 gas, off-chain
        preflight revert prevention) combined with 4S-ARB-001 empirical L2 depth and public fee-tier
        schedules.
      </section>
    </div>
  )
}
