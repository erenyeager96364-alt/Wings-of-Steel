# Wings of Steel — ODM Titan Action

Fast-paced 3D ODM gear titan-slaying action game built with React, Three.js, Tailwind CSS, and optional Express + WebSocket multiplayer backend. Optimized for both iOS/Android touch screens and desktop.

## Deploy to Cloudflare Pages (GitHub)

1. Push this repository to GitHub.
2. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, select the repo.
3. Configure the build:
   - **Framework preset**: `Vite`
   - **Build command**: `npx vite build`
   - **Build output directory**: `dist`
4. Deploy! `public/_redirects` handles SPA routing automatically.

On static Cloudflare Pages hosting, the game runs seamlessly out of the box with **Offline 4-Player AI Squad**, full ODM combat, dynamic weather, destructible maps, boss raids, and **localStorage rankings**.

### Optional: Online Multiplayer & Global Server Rankings

Deploy `server.ts` (`npm run build && npm start`) to any Node/WebSocket host, then set the `VITE_BACKEND_URL` environment variable in Cloudflare Pages to point to that server URL.
