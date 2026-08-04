import { useMemo, useState } from 'react'
import './App.css'
import { submitTernaryCheck } from './api/qtsc'

function App() {
  const [assetId, setAssetId] = useState('DA-000000992')
  const [action, setAction] = useState('simulate_su3')
  const [responseData, setResponseData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const endpoint = useMemo(() => {
    const base = import.meta.env.VITE_API_BASE_URL || 'https://whatshot-qtsc-core.onrender.com'
    return base.replace(/\/$/, '')
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setResponseData(null)
    setLoading(true)

    try {
      const data = await submitTernaryCheck({
        asset_id: assetId.trim() || 'DA-000000992',
        ...(action.trim() ? { metadata: { action: action.trim() } } : {}),
      })
      setResponseData(data)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="app">
      <h1>imqbd.org QTSC Gateway</h1>
      <p className="subtitle">
        The frontend now uses a single, dependency-light React render path and calls the verified
        telemetry backend directly.
      </p>

      <section className="panel panel--summary">
        <p className="eyebrow">Endpoint</p>
        <p className="endpoint">{endpoint}</p>
      </section>

      <form onSubmit={handleSubmit} className="panel">
        <label htmlFor="asset-id">Asset ID</label>
        <input
          id="asset-id"
          value={assetId}
          onChange={(event) => setAssetId(event.target.value)}
          required
        />

        <label htmlFor="action">Action (optional metadata)</label>
        <input
          id="action"
          value={action}
          onChange={(event) => setAction(event.target.value)}
        />

        <button type="submit" disabled={loading}>
          {loading ? 'Running…' : 'Run telemetry check'}
        </button>
      </form>

      {error ? <p className="status error">{error}</p> : null}

      {responseData ? (
        <section className="panel" aria-live="polite">
          <h2>Response</h2>
          <pre>{JSON.stringify(responseData, null, 2)}</pre>
        </section>
      ) : null}
    </main>
  )
}

export default App
