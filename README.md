# imqbd Frontend (React + Vite)

This frontend connects to the QTSC telemetry gateway at:

- `https://whatshot-qtsc-core.onrender.com`

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and set your real key:

   ```env
   VITE_API_BASE_URL=/api
   VITE_API_KEY=YOUR_REAL_ENTERPRISE_API_KEY
   ```

   The `/api` base uses the Vite dev proxy to avoid local browser CORS issues.

3. Start the dev server:

   ```bash
   npm run dev
   ```

## Deploy on Render (Static Site)

1. Push this folder to GitHub.
2. In Render, click **New** -> **Static Site**.
3. Select this repo and set:
   - Build Command: `npm install && npm run build`
   - Publish Directory: `dist`
4. Add environment variables in Render:
   - `VITE_API_BASE_URL=https://whatshot-qtsc-core.onrender.com`
   - `VITE_API_KEY=YOUR_REAL_ENTERPRISE_API_KEY`
5. Deploy.

Note: `VITE_API_KEY` is embedded in frontend build output. For stricter security, route requests through a server-side proxy you control instead of exposing a long-lived enterprise key in browser code.

## Endpoint used

The app posts telemetry checks to:

- `POST /v1/audit/ternary-check`

with JSON payload like:

```json
{
  "asset_id": "DA-000000992",
  "metadata": {
    "action": "simulate_su3"
  }
}
```
