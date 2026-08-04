// In local development / preview we avoid browser CORS by routing /api through Vite's proxy.
// In production the static site calls the backend directly via VITE_API_BASE_URL.
const isLocalOrigin = typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname)
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || (isLocalOrigin ? '/api' : 'https://whatshot-qtsc-core.onrender.com'))
  .replace(/\/$/, '')

export async function submitTernaryCheck(payload) {
  // Calls the public endpoint — no API key sent from the browser.
  // The enterprise key is used server-side only.
  const response = await fetch(`${apiBaseUrl}/v1/public/ternary-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    const message =
      data?.detail || data?.message || `Request failed with status ${response.status}`
    throw new Error(message)
  }

  return data
}
