# imqbd Frontend (React + Vite)

This frontend connects to the WhatsHot PQC Shielding Gateway at:

- `https://api.imqbd.org`

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and override the backend URL if needed:

   ```env
   VITE_API_BASE_URL=https://api.imqbd.org
   ```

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
   - `VITE_API_BASE_URL=https://api.imqbd.org`
5. Deploy.

## Endpoint used

The app posts PQC shield evaluations to:

- `POST /v1/pqc/proxy-eval`

with JSON payload like:

```json
{
  "asset_id": "DA-000000992",
  "metadata": {
    "action": "evaluate_su3_shield"
  }
}
```
