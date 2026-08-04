import { useEffect, useMemo, useState } from 'react'
import './App.css'
import { apiBaseUrl, submitPqcShieldEval } from './api/qtsc'

const refreshIntervalMs = 10000
const defaultAssetId = 'DA-000000992'
const defaultAction = 'evaluate_su3_shield'

function App() {
  const [assetId, setAssetId] = useState(defaultAssetId)
  const [action, setAction] = useState(defaultAction)
  const [shieldData, setShieldData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [lastUpdated, setLastUpdated] = useState('')

  const endpoint = useMemo(() => apiBaseUrl, [])

  async function fetchShieldEval() {
    setLoading(true)
    setError('')

    try {
      const data = await submitPqcShieldEval({
        asset_id: assetId.trim() || defaultAssetId,
        metadata: { action: action.trim() || defaultAction },
      })

      setShieldData(data)
      setLastUpdated(new Date().toLocaleTimeString())
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unknown request error.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchShieldEval()
    const intervalId = window.setInterval(fetchShieldEval, refreshIntervalMs)
    return () => window.clearInterval(intervalId)
  }, [])

  return (
    <main className="dashboard-shell">
      <section className="hero-panel">
        <div>
          <p className="eyebrow">Post-Quantum Cryptographic Console</p>
          <h1>WhatsHot PQC Shielding Console</h1>
          <p className="subtitle">
            Live SU(3) qutrit shielding, operator-authenticated evaluations, and entropy checks
            against the production gateway.
          </p>
        </div>

        <div className="api-panel">
          <p className="hint">Production gateway</p>
          <p className="endpoint mono">{endpoint}</p>
          <button onClick={fetchShieldEval} disabled={loading}>
            {loading ? 'Evaluating...' : 'Run shield eval'}
          </button>
          <p className="hint">Auto-refresh every {refreshIntervalMs / 1000}s</p>
        </div>
      </section>

      <section className="status-grid">
        <article className="metric-card metric-card--primary">
          <span>Status</span>
          <strong>{shieldData?.status || 'Awaiting evaluation'}</strong>
          <small>Last updated: {lastUpdated || '--'}</small>
        </article>

        <article className="metric-card">
          <span>PQC resistance score</span>
          <strong>{shieldData?.pqc_resistance_score ?? '--'}</strong>
          <small>{shieldData?.shield_engine || '--'}</small>
        </article>

        <article className="metric-card">
          <span>Request hash</span>
          <strong className="mono metric-break">{shieldData?.request_hash || '--'}</strong>
        </article>

        <article className="metric-card">
          <span>Entropy verification</span>
          <strong>{shieldData?.details?.entropy_verification ?? '--'}</strong>
          <small>{shieldData?.details?.mitigation_target || '--'}</small>
        </article>

        <article className="metric-card">
          <span>Client</span>
          <strong>{shieldData?.client_name ?? '--'}</strong>
          <small>Tier: {shieldData?.tier || '--'}</small>
        </article>

        <article className="metric-card">
          <span>Asset ID</span>
          <strong className="mono">{shieldData?.wyoming_asset_id ?? '--'}</strong>
          <small>{shieldData?.timestamp_utc || '--'}</small>
        </article>
      </section>

      <section className="response-panel">
        <div className="response-panel__heading">
          <h2>Gateway response</h2>
          <p>Calling <span className="mono">/v1/pqc/proxy-eval</span> on the live gateway.</p>
        </div>
        <pre>{shieldData ? JSON.stringify(shieldData, null, 2) : 'Waiting for response...'}</pre>
      </section>

      {error ? <p className="error-banner">{error}</p> : null}
    </main>
  )
}

export default App
