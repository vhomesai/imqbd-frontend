// In dev the Vite proxy handles /api → backend (avoids CORS during development).
// In production the static site calls the backend directly via VITE_API_BASE_URL.
const apiBaseUrl = import.meta.env.DEV
  ? '/api'
  : (import.meta.env.VITE_API_BASE_URL || 'https://whatshot-qtsc-core.onrender.com').replace(/\/$/, '')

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
