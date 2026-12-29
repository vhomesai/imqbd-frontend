import { useState } from 'react'

function formatCurrency(val) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(val)
}

export default function EquityChart({ series, startingCapital, showUncompounded = false }) {
  const [hoverIndex, setHoverIndex] = useState(null)

  if (!series || series.length === 0) return null

  const width = 760
  const height = 270
  const pad = { top: 20, right: 20, bottom: 32, left: 74 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom

  const allValues = series.flatMap((d) =>
    showUncompounded && d.uncompoundedEquity !== undefined
      ? [d.equity, d.uncompoundedEquity, d.benchmarkEquity]
      : [d.equity, d.benchmarkEquity],
  )
  const minVal = Math.min(startingCapital * 0.98, ...allValues)
  const maxVal = Math.max(startingCapital * 1.02, ...allValues)
  const span = Math.max(1, maxVal - minVal)

  const xFor = (idx) =>
    pad.left + (series.length === 1 ? innerW / 2 : (idx / (series.length - 1)) * innerW)
  const yFor = (val) => pad.top + innerH - ((val - minVal) / span) * innerH

  const equityPath = series
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(d.equity).toFixed(1)}`)
    .join(' ')

  const uncompoundedPath =
    showUncompounded && series[0]?.uncompoundedEquity !== undefined
      ? series
          .map(
            (d, i) =>
              `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(d.uncompoundedEquity).toFixed(1)}`,
          )
          .join(' ')
      : ''

  const benchmarkPath = series
    .map(
      (d, i) =>
        `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(d.benchmarkEquity).toFixed(1)}`,
    )
    .join(' ')

  const areaPath = `${equityPath} L ${xFor(series.length - 1).toFixed(1)} ${(
    pad.top + innerH
  ).toFixed(1)} L ${xFor(0).toFixed(1)} ${(pad.top + innerH).toFixed(1)} Z`

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minVal + t * span)
  const activePoint = hoverIndex !== null ? series[hoverIndex] : series[series.length - 1]
  const activeIdx = hoverIndex !== null ? hoverIndex : series.length - 1

  function handleMouseMove(e) {
    const rect = e.currentTarget.getBoundingClientRect()
    const relX = ((e.clientX - rect.left) / rect.width) * width - pad.left
    const ratio = Math.max(0, Math.min(1, relX / innerW))
    const idx = Math.round(ratio * (series.length - 1))
    setHoverIndex(idx)
  }

  return (
    <div className="chart-wrap">
      <div className="chart-legend">
        <div className="chart-legend__items">
          <span className="legend-dot legend-dot--strategy" />
          <span>{showUncompounded ? 'Compounded (Auto-Reinvest)' : 'Fourth State RF HFT'}</span>
          {uncompoundedPath ? (
            <>
              <span className="legend-dot legend-dot--static" />
              <span>Static Tranche (No Reinvest)</span>
            </>
          ) : null}
          <span className="legend-dot legend-dot--bench" />
          <span>T-Bill Benchmark (4.25% APY)</span>
        </div>
        <div className="chart-readout mono">
          Day {activePoint.day}: <strong>{formatCurrency(activePoint.equity)}</strong>{' '}
          <span className="muted">
            (Daily {activePoint.dailyPnl >= 0 ? '+' : ''}
            {formatCurrency(activePoint.dailyPnl)} | DD -{activePoint.drawdownPct.toFixed(2)}%)
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="equity-svg"
        role="img"
        aria-label="Simulated equity curve compared to T-Bill benchmark"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIndex(null)}
      >
        <defs>
          <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, i) => {
          const y = yFor(tick)
          return (
            <g key={i}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="rgba(148,163,184,0.14)"
                strokeDasharray="3 4"
              />
              <text
                x={pad.left - 10}
                y={y + 4}
                textAnchor="end"
                fill="#94a3b8"
                fontSize="11"
                fontFamily="var(--mono)"
              >
                ${(tick / 1e6).toFixed(2)}M
              </text>
            </g>
          )
        })}

        <path d={areaPath} fill="url(#eqFill)" />
        <path
          d={benchmarkPath}
          fill="none"
          stroke="#94a3b8"
          strokeWidth="1.75"
          strokeDasharray="5 4"
        />
        {uncompoundedPath ? (
          <path
            d={uncompoundedPath}
            fill="none"
            stroke="#a78bfa"
            strokeWidth="1.85"
            strokeDasharray="4 4"
          />
        ) : null}
        <path d={equityPath} fill="none" stroke="#22d3ee" strokeWidth="2.5" />

        <line
          x1={xFor(activeIdx)}
          x2={xFor(activeIdx)}
          y1={pad.top}
          y2={pad.top + innerH}
          stroke="rgba(34,211,238,0.4)"
          strokeDasharray="2 3"
        />
        <circle
          cx={xFor(activeIdx)}
          cy={yFor(activePoint.equity)}
          r="4.5"
          fill="#22d3ee"
          stroke="#070b15"
          strokeWidth="2"
        />

        <text
          x={pad.left}
          y={height - 8}
          fill="#94a3b8"
          fontSize="11"
          fontFamily="var(--mono)"
        >
          Day 1
        </text>
        <text
          x={width - pad.right}
          y={height - 8}
          textAnchor="end"
          fill="#94a3b8"
          fontSize="11"
          fontFamily="var(--mono)"
        >
          Day {series[series.length - 1].day}
        </text>
      </svg>
    </div>
  )
}
