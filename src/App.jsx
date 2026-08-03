import { useState } from 'react'
import './App.css'
import { submitTernaryCheck } from './api/qtsc'

function App() {
  const [assetId, setAssetId] = useState('DA-000000992')
  const [action, setAction] = useState('simulate_su3')
  const [responseData, setResponseData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setResponseData(null)
    setLoading(true)

    try {
      const data = await submitTernaryCheck({
        asset_id: assetId,
        ...(action ? { metadata: { action } } : {}),
      })
      setResponseData(data)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="app">
      <h1>imqbd.org QTSC Gateway</h1>
      <p className="subtitle">
        Connect to the verified telemetry backend and run a live ternary check.
      </p>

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
        <section className="panel">
          <h2>Response</h2>
          <pre>{JSON.stringify(responseData, null, 2)}</pre>
        </section>
      ) : null}
    </main>
  )
}

export default App
