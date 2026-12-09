# Photo Collage

> A privacy-first, offline-capable photo collage maker. Your photos never leave your device.

![Photo Collage](public/og-image.png)

Photo Collage is a [Next.js](https://nextjs.org) PWA for turning 2–9 photos into a clean, shareable collage — entirely in your browser. There is no account, no upload, and no server-side processing. Every pixel is loaded, edited, and exported locally.

## ▶️ Try it free

**[photo-collage.mikr13.com](https://photo-collage.mikr13.com)** runs this app right in your browser — free, no account, no install, nothing to download.

> **Verifiable privacy:** everything runs client-side, so your photos never leave your device *even on the hosted site*. You don't have to take our word for it — this repository **is** the code that runs there, and you can read every line. See the [Privacy Policy](PRIVACY.md) for exactly what is and isn't collected.

## Why Photo Collage?

- **🔒 Privacy-first** — photos are read and processed in-browser and never uploaded anywhere.
- **🔍 Open & auditable** — MIT-licensed and fully open source, so the privacy claim above is verifiable, not just marketing copy.
- **📴 Offline-capable** — installable PWA with a service worker; works without a connection.
- **⚡ No account, no friction** — open it and start; nothing to sign up for.
- **🪶 Lightweight** — no image backend, no storage, no AI inference. Just a static client-side app.

## Features

- **Seamless carousels** — arrange up to 20 photos across 1–20 slides at `/carousel`, with panorama/contact-sheet/hero layouts, four formats, per-photo cropping and filters, undo/redo, swipe preview, and numbered JPEG/PNG ZIP exports. Carousel drafts autosave separately from regular collages.
- **Layouts** — many templates for 2 through 9 photos, in `clean`, `polaroid`, `rounded`, and `artistic` styles.
- **Per-photo editing** — pan, zoom, and rotate each slot; adjust brightness, contrast, saturation, and blur.
- **Touch gestures** — drag to pan, pinch to zoom, long-press to arm a photo swap.
- **Instagram-style filters** — Mono, Noir, Sepia, Vintage, Fade, Warm, Cool, Vivid, and more, with live previews and "apply to all".
- **Output aspect ratios** — export for Instagram (1:1, 4:5), Stories/Reels (9:16), YouTube/X (16:9), Pinterest (2:3), and more.
- **Style controls** — background color/image, photo gap, separate photo and outer collage corner radii, and outer padding.
- **Local autosave** — resume your current collage, photos, background and edits from this browser's IndexedDB. No uploads or device-to-device syncing.
- **Canvas export** — high-resolution JPEG output that matches the editor preview, via the native share sheet or download.

## Install on iPhone or iPad

Open [photo-collage.mikr13.com](https://photo-collage.mikr13.com) in Safari, tap **Share** (sometimes inside the **More (…)** menu), then **Add to Home Screen**. Keep **Open as Web App** enabled if shown and tap **Add**. The Install button in the app's home screen also shows these steps.

Launch once while online to prepare the app for offline use. The installed app opens in its own window. Your current collage, compressed photos, background and edits autosave in this browser's IndexedDB and restore when you reopen the app. Wait for the Saved indicator before closing. Use the autosave control to delete the local draft. Browser storage can be cleared or evicted; export important work as a backup. Drafts are not synced between browsers or devices.

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | Next.js 16 (App Router) |
| UI | React 19 |
| Language | TypeScript |
| Styling | Tailwind CSS v4 |
| Icons | Lucide React |
| Image compression | browser-image-compression |
| PWA | @ducanh2912/next-pwa |

## Getting Started (self-hosting & development)

> Just want to make a collage? Use the free hosted app at **[photo-collage.mikr13.com](https://photo-collage.mikr13.com)** — no setup required. The steps below are only for running or modifying the project yourself.

Requires **Node.js 22.x**.

```bash
# Clone
git clone <your-repository-url>
cd photo-collage

# Install dependencies
pnpm install

# Start the dev server
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Other commands

```bash
pnpm build   # Production build (includes the offline service worker)
pnpm start   # Serve the production build
pnpm lint    # Run ESLint
```

### Environment variables

All variables are optional — the app runs with none set.

| Variable | Default | Purpose |
|----------|---------|---------|
| `NEXT_PUBLIC_ENABLE_ANALYTICS` | `false` | Set to `true` to enable [Vercel Web Analytics](https://vercel.com/docs/analytics). Off by default so self-hosted and forked deployments don't emit analytics. |
| `NEXT_PUBLIC_SITE_URL` | inferred | Canonical site URL used for social / Open Graph metadata. |

## How It Works

Photo Collage is a three-phase client-side state machine — **Home → Selection → Editor** — with all state held in React (`components/PhotoCollageApp.tsx`). Selected images are compressed with `browser-image-compression`, arranged into a chosen template, edited per slot, and finally rendered to a `<canvas>` for export. Nothing is ever sent to a server.

For a deeper dive into the architecture, components, and rendering pipeline, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Deployment

The hosted instance is **[photo-collage.mikr13.com](https://photo-collage.mikr13.com)**.

This is a standard Next.js app and also deploys cleanly to any platform that supports Next.js (Vercel, Netlify, Cloudflare, a Node host, etc.). Because all processing is client-side, no environment variables or backend services are required to run it. To turn on Vercel Web Analytics for your own deployment, set `NEXT_PUBLIC_ENABLE_ANALYTICS=true` (see [Environment variables](#environment-variables)).

## Contributing

Contributions are welcome! New collage templates, filters, bug fixes, and accessibility improvements are all great places to start. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and guidelines.

## Upstream and trademarks

This project began as a fork of [namabeeru/photo-grouper](https://github.com/namabeeru/photo-grouper). Its MIT-licensed code is used under the terms in [LICENSE](LICENSE). The upstream name and logo are not used by this fork; see [TRADEMARK.md](TRADEMARK.md) for the original notice.

## License

[MIT](LICENSE) © namabeeru
