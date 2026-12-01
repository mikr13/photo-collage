# Privacy Policy

**Effective date:** December 1, 2026

Photo Collage is built privacy-first. This policy explains, in plain language, what happens to your data when you use the app at [photo-collage.mikr13.com](https://photo-collage.mikr13.com).

## The short version

- **Your photos never leave your device.** All processing happens locally in your browser.
- **No account, no sign-up.** We don't ask for your name, email, or any personal details.
- **No photo uploads, ever.** There is no server that receives, stores, or sees your images.
- The only data collected is **anonymous, aggregated usage analytics** on the official hosted site — and even that is turned off in self-hosted copies by default.

## Your photos

When you add photos, they are read and processed directly by your browser. Your current collage is automatically saved on this device so you can close and reopen the app. Photos are:

- **Processed entirely on-device** — compression, editing, filters, layout, and final export all run as client-side JavaScript using the HTML Canvas API.
- **Never transmitted** — no photo, thumbnail, or derived image is sent to Photo Collage, our host, or any third party.
- **Saved only on this device** — the current draft's compressed photos, background image, layout and edits are stored in this browser's IndexedDB. No draft is uploaded or synced. Use the autosave control's **Delete saved collage** action to remove the draft and its image data. Clearing website data also removes it. Browser storage may be unavailable or evicted, so export important work as a backup. Other browsers, devices, and installations may have separate storage.

## What we collect

On the hosted site ([photo-collage.mikr13.com](https://photo-collage.mikr13.com)):

- **Vercel Web Analytics** — anonymous, aggregated usage data such as page views and general device, browser, and country-level information. It does not use tracking cookies, does not follow you across other sites, does not collect your photos, and does not identify you personally. See [Vercel's analytics privacy documentation](https://vercel.com/docs/analytics/privacy-policy).
- **Standard server logs** — our hosting provider (Vercel) processes routine request metadata (such as IP address and browser user-agent) for the sole purpose of delivering the web page to you, as happens with essentially any website.

## What we do **not** collect

- Your photos or anything derived from them.
- Names, email addresses, or account credentials (there are no accounts).
- Precise location.
- Cross-site tracking or advertising profiles.

## Cookies & local storage

Photo Collage does not use tracking or advertising cookies. As a Progressive Web App, it uses a service worker to cache the application's own code and assets so it can work offline — this cache contains app files, **not** your photos.

IndexedDB separately holds your current local collage draft, including its compressed images and edits. This data stays in your browser and is never transmitted to the host or third parties.

## Fonts & third parties

- **Fonts are self-hosted.** The app serves its fonts from its own domain and does not make requests to Google Fonts at runtime.
- The only third party involved in the hosted site is **Vercel**, which provides hosting and the optional analytics described above.

## Self-hosted and forked versions

Photo Collage is open source, and anyone can run their own copy. In self-hosted or forked deployments, analytics is **disabled by default** and only runs if the operator explicitly opts in. If you use a copy hosted by someone else, their data practices — not this policy — apply.

## Children's privacy

Photo Collage does not knowingly collect personal information from anyone, including children, because it does not collect personal information at all.

## Changes to this policy

If this policy changes, the updated version will be posted here with a revised effective date.

## Contact

Questions about privacy should be directed to the operator of this deployment.
