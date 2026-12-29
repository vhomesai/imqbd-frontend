// Public OKX v5 Order-Book (books5) client — zero API keys required.
// Uses WebSocket wss://ws.okx.com:8443/ws/v5/public with REST polling fallback.

const OKX_WS_URL = 'wss://ws.okx.com:8443/ws/v5/public'
const OKX_REST_URL = 'https://www.okx.com/api/v5/market/books'

export function parseOrderBookSnapshot(book, instId) {
  const bids = (book?.bids || []).map(([px, sz]) => ({
    price: Number(px),
    size: Number(sz),
  }))
  const asks = (book?.asks || []).map(([px, sz]) => ({
    price: Number(px),
    size: Number(sz),
  }))

  if (bids.length === 0 || asks.length === 0) return null

  const bestBid = bids[0].price
  const bestAsk = asks[0].price
  const midPrice = (bestBid + bestAsk) / 2
  const spreadUsd = Math.max(0, bestAsk - bestBid)
  const spreadBps = midPrice > 0 ? (spreadUsd / midPrice) * 10000 : 0

  const bidDepthUsd = bids.reduce((sum, lvl) => sum + lvl.price * lvl.size, 0)
  const askDepthUsd = asks.reduce((sum, lvl) => sum + lvl.price * lvl.size, 0)
  const top5DepthUsd = bidDepthUsd + askDepthUsd

  return {
    instId,
    bestBid,
    bestAsk,
    midPrice,
    spreadUsd,
    spreadBps,
    bidDepthUsd,
    askDepthUsd,
    top5DepthUsd,
    timestampMs: Number(book.ts) || Date.now(),
  }
}

export async function fetchOkxOrderBookRest(instId = 'BTC-USDT') {
  const response = await fetch(`${OKX_REST_URL}?instId=${encodeURIComponent(instId)}&sz=5`)
  if (!response.ok) {
    throw new Error(`OKX REST HTTP ${response.status}`)
  }
  const json = await response.json()
  const book = json?.data?.[0]
  const parsed = parseOrderBookSnapshot(book, instId)
  if (!parsed) throw new Error('OKX REST returned empty order book')
  return parsed
}

/**
 * Subscribes to OKX public books5 WebSocket for instId ('BTC-USDT' | 'ETH-USDT').
 * Calls onUpdate(snapshot) and onStatus('live' | 'connecting' | 'fallback' | 'error').
 * Returns an unsubscribe cleanup function.
 */
export function subscribeOkxOrderBook(instId, { onUpdate, onStatus }) {
  let closed = false
  let ws = null
  let pingTimer = null
  let restTimer = null

  async function pollRestFallback() {
    if (closed) return
    try {
      const snap = await fetchOkxOrderBookRest(instId)
      if (!closed) {
        onStatus?.('fallback')
        onUpdate?.(snap)
      }
    } catch {
      if (!closed) onStatus?.('error')
    }
  }

  onStatus?.('connecting')
  // Fetch an immediate REST snapshot so UI populates right away
  pollRestFallback()

  try {
    ws = new WebSocket(OKX_WS_URL)

    ws.onopen = () => {
      if (closed) return
      ws.send(
        JSON.stringify({
          op: 'subscribe',
          args: [{ channel: 'books5', instId }],
        }),
      )
      pingTimer = window.setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send('ping')
        }
      }, 20000)
    }

    ws.onmessage = (event) => {
      if (closed || event.data === 'pong') return
      try {
        const msg = JSON.parse(event.data)
        if (msg?.arg?.channel === 'books5' && Array.isArray(msg.data) && msg.data[0]) {
          const parsed = parseOrderBookSnapshot(msg.data[0], instId)
          if (parsed) {
            onStatus?.('live')
            onUpdate?.(parsed)
          }
        }
      } catch {
        // Ignore malformed frames
      }
    }

    ws.onerror = () => {
      if (closed) return
      if (!restTimer) {
        restTimer = window.setInterval(pollRestFallback, 3000)
      }
    }

    ws.onclose = () => {
      if (closed) return
      if (!restTimer) {
        restTimer = window.setInterval(pollRestFallback, 3000)
      }
    }
  } catch {
    restTimer = window.setInterval(pollRestFallback, 3000)
  }

  return () => {
    closed = true
    if (pingTimer) window.clearInterval(pingTimer)
    if (restTimer) window.clearInterval(restTimer)
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      ws.close()
    }
  }
}
