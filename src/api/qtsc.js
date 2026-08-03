const configuredApiBaseUrl =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.REACT_APP_API_BASE_URL ||
  (import.meta.env.DEV ? '/api' : 'https://whatshot-qtsc-core.onrender.com')

const isLocalDev =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')

const apiBaseUrl =
  isLocalDev && configuredApiBaseUrl.startsWith('http')
    ? '/api'
    : configuredApiBaseUrl.replace(/\/$/, '')

const apiKey = import.meta.env.REACT_APP_API_KEY || import.meta.env.VITE_API_KEY

export async function submitTernaryCheck(payload) {
  if (!apiKey) {
    throw new Error(
      'Missing API key. Set REACT_APP_API_KEY (or VITE_API_KEY) in your .env.local file.',
    )
  }

  const response = await fetch(`${apiBaseUrl}/v1/audit/ternary-check`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
    },
    body: JSON.stringify(payload),
  })

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    const message =
      data?.detail ||
      data?.message ||
      `Request failed with status ${response.status}`
    throw new Error(message)
  }

  return data
}
