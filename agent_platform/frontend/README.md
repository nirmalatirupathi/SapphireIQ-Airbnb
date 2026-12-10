# Frontend

React, TypeScript, Vite, Tailwind, Recharts, and Lucide UI. Local development:

```powershell
npm install
npm run dev
```

By default, the SPA targets the Vite `/api` proxy and does not require OIDC for
local backend development. For OIDC, copy `.env.example` to `.env` and set the
authority, public SPA client ID, and registered redirect URLs. The client uses
authorization code with PKCE and stores sign-in state in session storage; do
not add a client secret to `VITE_*` variables.

Validate with:

```powershell
npm test -- --run
npm run lint
npm run build
```

For static production serving and the same-origin API proxy, use the frontend
OCI image and project Compose file. See [../docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md).
