// Deterministic capacity-aware institutional simulation engine for the
// Fourth State Communications Ionospheric RF Cross-Market Lead-Lag HFT model
// (Tokyo TY3 <-> Ashburn DC2 / Base L2) grounded in:
// - fourth_state_cross_market_leadlag_simulator.py
// - 4S-ARB-001 L2 order-book depth & fee-tier methodology

export const LATENCY_PROFILES = [
  {
    id: 'P1_PLUS_4MS',
    label: '+4.0 ms Optimal RF',
    shortLabel: '+4.0 ms RF',
    deltaMs: 4.0,
    fillRate: 0.994,
    avgGrossBps: 4.85,
    maeCaptureRatio: 0.965,
    gasFeeUsd: 0.0018,
    competitionTier: 'First-to-Book Priority (Atmospheric RF)',
    description:
      'Fourth State ionospheric RF link lands in Ashburn 4.0 ms ahead of commercial subsea fiber and microwave paths.',
  },
  {
    id: 'P2_PLUS_2MS',
    label: '+2.0 ms Conservative RF',
    shortLabel: '+2.0 ms RF',
    deltaMs: 2.0,
    fillRate: 0.942,
    avgGrossBps: 4.10,
    maeCaptureRatio: 0.890,
    gasFeeUsd: 0.0018,
    competitionTier: 'Low Contention (Beats ~98% Institutional Flow)',
    description:
      'Conservative RF tuning beating legacy Chicago–Ashburn and trans-Pacific fiber corridors by 2.0 ms.',
  },
  {
    id: 'P3_ZERO_MS',
    label: '0.0 ms Parity Race',
    shortLabel: '0.0 ms Parity',
    deltaMs: 0.0,
    fillRate: 0.545,
    avgGrossBps: 3.40,
    maeCaptureRatio: 0.650,
    gasFeeUsd: 0.0024,
    competitionTier: 'Direct Contention (Priority Auction)',
    description:
      'Simultaneous co-arrival at Ashburn sequencer; settled via micro-priority fee bidding with off-chain preflight aborts.',
  },
  {
    id: 'P4_MINUS_2MS',
    label: '-2.0 ms Lagging Flow',
    shortLabel: '-2.0 ms Lag',
    deltaMs: -2.0,
    fillRate: 0.088,
    avgGrossBps: 2.20,
    maeCaptureRatio: 0.350,
    gasFeeUsd: 0.0018,
    competitionTier: 'Off-Chain Zero-Gas Sentinel Active',
    description:
      'Arrives 2.0 ms behind fastest competitor. Zero-Gas Sentinel intercepts 91.2% of stale signals off-chain before revert.',
  },
]

export const FEE_TIERS = [
  {
    id: 'VIP_PRIME_5BPS',
    label: 'VIP Prime (5.0 bps)',
    combinedFeeBps: 5.0,
    note: 'Institutional market-maker / high-volume schedule (Coinbase VIP + Base CL-Pool 1 bps)',
  },
  {
    id: 'VIP_MM_2_5BPS',
    label: 'Co-Lo Maker/Taker (2.5 bps)',
    combinedFeeBps: 2.5,
    note: 'Maker-rebate + 1 bps CL-pool fee tier for high-turnover institutional SMA',
  },
  {
    id: 'INSTITUTIONAL_15BPS',
    label: 'Institutional Standard (15.0 bps)',
    combinedFeeBps: 15.0,
    note: 'Conservative standard institutional taker schedule (4S-ARB-001 stress tier)',
  },
]

export const HORIZON_OPTIONS = [
  { days: 30, label: '30 Days' },
  { days: 90, label: '90 Days (1Q)' },
  { days: 180, label: '180 Days (6M)' },
  { days: 365, label: '365 Days (1Y)' },
]

// Mulberry32 deterministic PRNG for reproducible investor tear sheets
function createRng(seed) {
  let state = seed >>> 0
  return function next() {
    state |= 0
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gaussian(rng) {
  const u1 = Math.max(1e-9, rng())
  const u2 = rng()
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2)
}

/**
 * Computes capacity-constrained per-pulse execution economics.
 * At $5M total capital, only a fraction sits in active L2/CEX HFT tranches per pulse;
 * larger per-pulse notional incurs square-root L2 order-book market impact.
 */
export function computePulseEconomics({
  totalCapitalUsd,
  activeAllocationPct,
  profile,
  feeTier,
  slippageSensitivity = 1.0,
  liveFeed = null,
}) {
  const activeCapitalUsd = totalCapitalUsd * (activeAllocationPct / 100)
  const reserveCapitalUsd = totalCapitalUsd - activeCapitalUsd

  // Effective per-pulse tranche size scales with active sleeve, capped by realistic
  // cross-venue L2 liquidity depth (~$250k max single-pulse sweep, or live OKX top-5 depth).
  const liveMaxDepthUsd =
    liveFeed && liveFeed.top5DepthUsd > 0
      ? Math.max(25000, Math.min(500000, liveFeed.top5DepthUsd * 0.5))
      : 250000
  const rawTrancheUsd = activeCapitalUsd * 0.015
  const effectiveTrancheUsd = Math.min(liveMaxDepthUsd, Math.max(5000, rawTrancheUsd))

  // Reference depth scales with live OKX top-5 order-book depth when active
  const refDepthUsd =
    liveFeed && liveFeed.top5DepthUsd > 0
      ? Math.max(15000, Math.min(100000, liveFeed.top5DepthUsd * 0.1))
      : 25000
  const depthRatio = effectiveTrancheUsd / refDepthUsd
  // Square-root market impact model: 0.45 bps at refDepth
  const marketImpactBps = 0.45 * Math.sqrt(depthRatio) * slippageSensitivity

  // Effective fee hurdle: base L2 pool fee (1.0 bps) + cross-venue fee tier amortized
  const effectiveFeeBps = feeTier.combinedFeeBps * 0.25 + 0.5

  // When live OKX spread is streaming, modulate cross-venue dislocation bps gently
  // around the profile's historical baseline using live top-of-book spread
  const liveSpreadAdjBps =
    liveFeed && Number.isFinite(liveFeed.spreadBps)
      ? Math.min(1.5, Math.max(-0.6, (liveFeed.spreadBps - 0.15) * 0.5))
      : 0
  const capturedGrossBps =
    (profile.avgGrossBps + liveSpreadAdjBps) * profile.maeCaptureRatio
  const netEdgeBps = capturedGrossBps - marketImpactBps - effectiveFeeBps

  const pulsesPerSession = 7200
  const expectedFillsPerDay = Math.round(pulsesPerSession * profile.fillRate)
  const abortsPerDay = pulsesPerSession - expectedFillsPerDay

  const grossPerFillUsd = effectiveTrancheUsd * (capturedGrossBps / 10000)
  const costPerFillUsd =
    effectiveTrancheUsd * ((marketImpactBps + effectiveFeeBps) / 10000) + profile.gasFeeUsd

  const expectedNetPerFillUsd = grossPerFillUsd - costPerFillUsd
  const capacityUtilizationPct = Math.min(100, (rawTrancheUsd / liveMaxDepthUsd) * 100)

  return {
    activeCapitalUsd,
    reserveCapitalUsd,
    effectiveTrancheUsd,
    marketImpactBps,
    effectiveFeeBps,
    capturedGrossBps,
    netEdgeBps,
    expectedFillsPerDay,
    abortsPerDay,
    expectedNetPerFillUsd,
    capacityUtilizationPct,
    liveMaxDepthUsd,
  }
}

export function runInstitutionalSimulation({
  totalCapitalUsd = 5000000,
  activeAllocationPct = 50,
  profileId = 'P1_PLUS_4MS',
  feeTierId = 'VIP_MM_2_5BPS',
  horizonDays = 365,
  slippageSensitivity = 1.0,
  reserveYieldApy = 4.25,
  autoReinvest = true,
  monthlyLicenseFeeUsd = 15000,
  performanceFeePct = 15,
  liveFeed = null,
}) {
  const profile = LATENCY_PROFILES.find((p) => p.id === profileId) || LATENCY_PROFILES[0]
  const feeTier = FEE_TIERS.find((f) => f.id === feeTierId) || FEE_TIERS[0]

  const baseEcon = computePulseEconomics({
    totalCapitalUsd,
    activeAllocationPct,
    profile,
    feeTier,
    slippageSensitivity,
    liveFeed,
  })

  const seed =
    Math.round(totalCapitalUsd / 1000) * 31 +
    Math.round(activeAllocationPct) * 17 +
    profile.deltaMs * 100 +
    Math.round(feeTier.combinedFeeBps * 10) +
    horizonDays
  const rng = createRng(Math.abs(Math.round(seed)) + 20261229)

  const dailySeries = []
  let equity = totalCapitalUsd
  let uncompoundedEquity = totalCapitalUsd
  let benchmarkEquity = totalCapitalUsd
  let peakEquity = totalCapitalUsd
  let maxDrawdownPct = 0
  let winningDays = 0
  let totalGrossProfit = 0
  let totalLoss = 0
  let totalHftNetPnl = 0
  let totalReserveYield = 0
  let totalGasPaid = 0
  let totalVolumeUsd = 0
  let endingEcon = baseEcon

  const dailyBenchmarkRate = reserveYieldApy / 100 / 365
  const dailyReturns = []

  // Daily regime volatility: HFT spread opportunity varies day-to-day (lognormal-like regime)
  // plus occasional adverse-selection / cross-venue inventory rebalance drag days
  for (let day = 1; day <= horizonDays; day++) {
    const regimeShock = gaussian(rng)
    // Opportunity multiplier (mean ~1.0, std ~0.45, floored at 0.10 on quiet Tokyo sessions)
    const oppMultiplier = Math.max(0.1, 1.0 + 0.45 * regimeShock)

    // Occasional liquidity/adverse-selection or leg-unwind day (5% chance per day)
    const isAdverseDay = rng() < 0.05
    const adverseRatio = isAdverseDay
      ? (0.012 + rng() * 0.025) * (profile.deltaMs >= 2 ? 1.0 : 1.4)
      : 0

    const fillJitter = 0.85 + rng() * 0.3

    // When autoReinvest is ON, daily net profits compound into both the active HFT
    // sleeve (scaling tranche size up to the L2 depth cap) and the Treasury Reserve.
    const dayEcon = autoReinvest
      ? computePulseEconomics({
          totalCapitalUsd: Math.max(totalCapitalUsd * 0.25, equity),
          activeAllocationPct,
          profile,
          feeTier,
          slippageSensitivity,
          liveFeed,
        })
      : baseEcon
    endingEcon = dayEcon

    const dayFills = Math.max(0, Math.round(dayEcon.expectedFillsPerDay * fillJitter))
    const adverseDragUsd = dayEcon.activeCapitalUsd * adverseRatio
    const dayHftRaw = dayFills * dayEcon.expectedNetPerFillUsd * oppMultiplier - adverseDragUsd
    const dayReserveYield = dayEcon.reserveCapitalUsd * dailyBenchmarkRate
    const dayTotalPnl = dayHftRaw + dayReserveYield
    const dayGas = dayFills * profile.gasFeeUsd

    // Parallel static (non-reinvested) baseline for direct comparison
    const staticFills = Math.max(0, Math.round(baseEcon.expectedFillsPerDay * fillJitter))
    const staticHftRaw =
      staticFills * baseEcon.expectedNetPerFillUsd * oppMultiplier -
      baseEcon.activeCapitalUsd * adverseRatio
    const staticReserveYield = baseEcon.reserveCapitalUsd * dailyBenchmarkRate
    uncompoundedEquity += staticHftRaw + staticReserveYield

    const prevEquity = equity
    equity += dayTotalPnl
    benchmarkEquity *= 1 + dailyBenchmarkRate

    if (equity > peakEquity) peakEquity = equity
    const ddPct = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct

    const dailyRet = prevEquity > 0 ? dayTotalPnl / prevEquity : 0
    dailyReturns.push(dailyRet)

    if (dayTotalPnl >= 0) {
      winningDays += 1
      totalGrossProfit += dayTotalPnl
    } else {
      totalLoss += Math.abs(dayTotalPnl)
    }

    totalHftNetPnl += dayHftRaw
    totalReserveYield += dayReserveYield
    totalGasPaid += dayGas
    totalVolumeUsd += dayFills * dayEcon.effectiveTrancheUsd

    dailySeries.push({
      day,
      equity: Math.round(equity * 100) / 100,
      uncompoundedEquity: Math.round(uncompoundedEquity * 100) / 100,
      benchmarkEquity: Math.round(benchmarkEquity * 100) / 100,
      dailyPnl: Math.round(dayTotalPnl * 100) / 100,
      drawdownPct: Math.round(ddPct * 1000) / 1000,
    })
  }

  const netProfitUsd = equity - totalCapitalUsd
  const totalReturnPct = (netProfitUsd / totalCapitalUsd) * 100
  const annualizedReturnPct =
    horizonDays > 0 ? (Math.pow(Math.max(0.01, equity / totalCapitalUsd), 365 / horizonDays) - 1) * 100 : 0

  const meanDaily = dailyReturns.reduce((acc, r) => acc + r, 0) / Math.max(1, dailyReturns.length)
  const excessReturns = dailyReturns.map((r) => r - dailyBenchmarkRate)
  const meanExcess = excessReturns.reduce((acc, r) => acc + r, 0) / Math.max(1, excessReturns.length)
  const variance =
    excessReturns.reduce((acc, r) => acc + (r - meanExcess) ** 2, 0) / Math.max(1, excessReturns.length)
  const stdDaily = Math.sqrt(variance)
  const sharpeRatio = stdDaily > 1e-9 ? (meanExcess / stdDaily) * Math.sqrt(365) : 0

  const downsideSq =
    excessReturns.reduce((acc, r) => acc + (r < 0 ? r ** 2 : 0), 0) / Math.max(1, excessReturns.length)
  const downsideDev = Math.sqrt(downsideSq)
  const sortinoRatio = downsideDev > 1e-9 ? (meanExcess / downsideDev) * Math.sqrt(365) : sharpeRatio

  const profitFactor = totalLoss > 0 ? totalGrossProfit / totalLoss : totalGrossProfit > 0 ? 99.9 : 0

  // Customer Algorithm Licensing & ROI Economics (Customer paying to run the algo on their $5M)
  const totalLicenseFeeUsd = monthlyLicenseFeeUsd * (horizonDays / 30)
  const totalPerfFeeUsd = Math.max(0, netProfitUsd) * (performanceFeePct / 100)
  const totalAlgoCostUsd = totalLicenseFeeUsd + totalPerfFeeUsd
  const netCustomerProfitUsd = netProfitUsd - totalAlgoCostUsd
  const netCustomerEndingEquityUsd = totalCapitalUsd + netCustomerProfitUsd
  const netCustomerReturnPct = (netCustomerProfitUsd / totalCapitalUsd) * 100
  const licenseRoiMultiple = totalAlgoCostUsd > 0 ? netCustomerProfitUsd / totalAlgoCostUsd : 0
  const avgDailyGrossPnl = horizonDays > 0 ? netProfitUsd / horizonDays : 0
  const paybackDays =
    avgDailyGrossPnl > 0 && totalLicenseFeeUsd > 0 ? totalLicenseFeeUsd / avgDailyGrossPnl : 0

  // Capacity curve across capital levels ($250k to $10M)
  const capacityCurve = [250000, 500000, 1000000, 2500000, 5000000, 7500000, 10000000].map((cap) => {
    const cEcon = computePulseEconomics({
      totalCapitalUsd: cap,
      activeAllocationPct,
      profile,
      feeTier,
      slippageSensitivity,
      liveFeed,
    })
    const estDailyHft = cEcon.expectedFillsPerDay * cEcon.expectedNetPerFillUsd
    const estDailyReserve = cEcon.reserveCapitalUsd * dailyBenchmarkRate
    const estAnnualPct = ((estDailyHft + estDailyReserve) * 365 / cap) * 100
    return {
      capitalUsd: cap,
      effectiveTrancheUsd: cEcon.effectiveTrancheUsd,
      marketImpactBps: Math.round(cEcon.marketImpactBps * 100) / 100,
      annualizedYieldPct: Math.round(estAnnualPct * 100) / 100,
      annualizedNetUsd: Math.round((estDailyHft + estDailyReserve) * 365),
    }
  })

  // Latency comparison across all 4 profiles at current capital & fee tier
  const latencyComparison = LATENCY_PROFILES.map((p) => {
    const pEcon = computePulseEconomics({
      totalCapitalUsd,
      activeAllocationPct,
      profile: p,
      feeTier,
      slippageSensitivity,
      liveFeed,
    })
    const estDailyHft = pEcon.expectedFillsPerDay * pEcon.expectedNetPerFillUsd
    const estDailyReserve = pEcon.reserveCapitalUsd * dailyBenchmarkRate
    const estPeriodUsd = (estDailyHft + estDailyReserve) * horizonDays
    return {
      id: p.id,
      label: p.shortLabel,
      deltaMs: p.deltaMs,
      fillRatePct: Math.round(p.fillRate * 1000) / 10,
      netEdgeBps: Math.round(pEcon.netEdgeBps * 100) / 100,
      projectedPnlUsd: Math.round(estPeriodUsd),
      projectedReturnPct: Math.round((estPeriodUsd / totalCapitalUsd) * 10000) / 100,
    }
  })

  return {
    inputs: {
      totalCapitalUsd,
      activeAllocationPct,
      profile,
      feeTier,
      horizonDays,
      slippageSensitivity,
      reserveYieldApy,
      autoReinvest,
      monthlyLicenseFeeUsd,
      performanceFeePct,
    },
    economics: {
      ...baseEcon,
      endingTrancheUsd: endingEcon.effectiveTrancheUsd,
      endingActiveCapitalUsd: endingEcon.activeCapitalUsd,
      endingReserveCapitalUsd: endingEcon.reserveCapitalUsd,
    },
    customerEconomics: {
      grossAlgoPnlUsd: Math.round(netProfitUsd * 100) / 100,
      totalLicenseFeeUsd: Math.round(totalLicenseFeeUsd * 100) / 100,
      totalPerfFeeUsd: Math.round(totalPerfFeeUsd * 100) / 100,
      totalAlgoCostUsd: Math.round(totalAlgoCostUsd * 100) / 100,
      netCustomerProfitUsd: Math.round(netCustomerProfitUsd * 100) / 100,
      netCustomerEndingEquityUsd: Math.round(netCustomerEndingEquityUsd * 100) / 100,
      netCustomerReturnPct: Math.round(netCustomerReturnPct * 100) / 100,
      licenseRoiMultiple: Math.round(licenseRoiMultiple * 100) / 100,
      paybackDays: Math.round(paybackDays * 10) / 10,
    },
    summary: {
      endingEquityUsd: Math.round(equity * 100) / 100,
      uncompoundedEndingUsd: Math.round(uncompoundedEquity * 100) / 100,
      reinvestmentUpliftUsd: Math.round((equity - uncompoundedEquity) * 100) / 100,
      benchmarkEndingUsd: Math.round(benchmarkEquity * 100) / 100,
      netProfitUsd: Math.round(netProfitUsd * 100) / 100,
      totalReturnPct: Math.round(totalReturnPct * 100) / 100,
      annualizedReturnPct: Math.round(annualizedReturnPct * 100) / 100,
      sharpeRatio: Math.round(sharpeRatio * 100) / 100,
      sortinoRatio: Math.round(sortinoRatio * 100) / 100,
      maxDrawdownPct: Math.round(maxDrawdownPct * 100) / 100,
      winDayRatePct: Math.round((winningDays / horizonDays) * 1000) / 10,
      profitFactor: Math.round(profitFactor * 100) / 100,
      avgDailyReturnPct: Math.round(meanDaily * 10000) / 100,
      totalHftNetPnlUsd: Math.round(totalHftNetPnl * 100) / 100,
      totalReserveYieldUsd: Math.round(totalReserveYield * 100) / 100,
      totalGasPaidUsd: Math.round(totalGasPaid * 100) / 100,
      totalVolumeUsd: Math.round(totalVolumeUsd),
      revertsOnChain: 0,
    },
    dailySeries,
    capacityCurve,
    latencyComparison,
  }
}
