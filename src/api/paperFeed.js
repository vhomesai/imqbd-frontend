// Live zero-key OKX forward paper-trading feed client.
// Pulls hourly GitHub Actions snapshots from vhomesai/algorithmic-trading-with-python
// and live-marks open paper positions against the streaming OKX books5 WebSocket mid price.

export const PAPER_SNAPSHOT_URL =
  'https://raw.githubusercontent.com/vhomesai/algorithmic-trading-with-python/master/outputs/okx_paper/latest_snapshot.json'

export async function fetchLatestPaperSnapshot(signal) {
  const url = `${PAPER_SNAPSHOT_URL}?t=${Date.now()}`
  const resp = await fetch(url, { signal, cache: 'no-store' })
  if (!resp.ok) {
    throw new Error(`Paper feed HTTP ${resp.status}`)
  }
  const json = await resp.json()
  if (!json?.portfolio || !Array.isArray(json?.open_positions)) {
    throw new Error('Malformed paper snapshot payload')
  }
  return json
}

/**
 * Re-marks any matching open paper position against the live streaming OKX books5 midPrice
 * without mutating the underlying snapshot object.
 */
export function applyLiveTickToPaperSnapshot(snapshot, okxSnapshot) {
  if (!snapshot?.portfolio || !Array.isArray(snapshot.open_positions)) {
    return snapshot
  }
  if (!okxSnapshot?.instId || !Number.isFinite(okxSnapshot.midPrice) || okxSnapshot.midPrice <= 0) {
    return snapshot
  }

  let deltaPnlUsd = 0
  let matched = false

  const updatedPositions = snapshot.open_positions.map((pos) => {
    if (pos.symbol !== okxSnapshot.instId || !pos.mark_price || !pos.entry_price) {
      return pos
    }
    matched = true
    const sideSign = pos.side === 'SHORT' ? -1 : 1
    const qty = pos.notional_usd / pos.mark_price
    const newMid = okxSnapshot.midPrice
    const newUpnl = sideSign * qty * (newMid - pos.entry_price)
    const oldUpnl = Number(pos.unrealized_pnl_usd) || 0
    deltaPnlUsd += newUpnl - oldUpnl

    return {
      ...pos,
      mark_price: newMid,
      notional_usd: qty * newMid,
      unrealized_pnl_usd: newUpnl,
      return_pct: sideSign * (newMid / pos.entry_price - 1) * 100,
      live_tick: true,
    }
  })

  if (!matched) return snapshot

  const p = snapshot.portfolio
  const totalEquity = p.total_equity_usd + deltaPnlUsd
  const activeEquity = p.active_equity_usd + deltaPnlUsd
  const unrealized = p.unrealized_pnl_usd + deltaPnlUsd
  const totalReturnPct = p.initial_capital_usd > 0
    ? ((totalEquity / p.initial_capital_usd) - 1) * 100
    : p.total_return_pct

  return {
    ...snapshot,
    portfolio: {
      ...p,
      total_equity_usd: totalEquity,
      active_equity_usd: activeEquity,
      unrealized_pnl_usd: unrealized,
      total_return_pct: totalReturnPct,
    },
    open_positions: updatedPositions,
  }
}
