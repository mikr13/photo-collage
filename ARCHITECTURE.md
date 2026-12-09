# Photo Collage - Architecture

> **AI AGENT INSTRUCTION**: You must read this file before starting any major refactor. If you change the tech stack or add a new major feature, you MUST update this file to reflect the new state of the project.

---

## Project Overview

**Photo Collage** is a privacy-first photo collage maker web application. It allows users to create beautiful photo collages without uploading photos to any server. All image processing happens locally in the browser.

### Core Philosophy
- **Privacy-First**: Photos never leave the user's device
- **Offline-Capable**: Works as a PWA with service worker support
- **Client-Side Processing**: All image manipulation happens in the browser

---

## Tech Stack

| Layer | Technology | Version |
|-------|------------|---------|
| **Framework** | Next.js (App Router) | 16.2.10 |
| **UI Library** | React | 19.2.7 |
| **Language** | TypeScript | ^5 |
| **Styling** | Tailwind CSS | ^4 |
| **Icons** | Lucide React | ^0.561.0 |
| **Image Compression** | browser-image-compression | ^2.0.2 |
| **PWA** | @ducanh2912/next-pwa | ^10.2.9 |
| **Build Tool** | Turbopack (development), webpack (production PWA build) | - |

---

## Project Structure

```
photo-collage/
├── app/                    # Next.js App Router
│   ├── layout.tsx          # Root layout with metadata & fonts
│   ├── page.tsx            # Main page component (state machine)
│   ├── globals.css         # Global styles
│   └── favicon.ico         # App favicon
├── components/             # React components
│   ├── HomePage.tsx        # Landing/welcome screen
│   ├── PhotoSelection.tsx  # Photo picker & grid
│   ├── CollageEditor.tsx   # Collage layout editor
│   └── InstallPrompt.tsx   # PWA install prompt
├── utils/                  # Utility functions
│   ├── templates.ts        # Collage template definitions
│   ├── photoEdits.ts       # Per-slot edit + filter types and presets
│   └── collageGenerator.ts # Canvas-based collage rendering
├── types/
│   └── photo.ts            # Shared local photo model
├── public/                 # Static assets
│   ├── site.webmanifest    # PWA manifest
│   ├── apple-touch-icon.png
│   ├── android-chrome-*.png
│   └── favicon-*.png
├── next.config.ts          # Next.js + PWA configuration
├── tsconfig.json           # TypeScript configuration
└── package.json            # Dependencies & scripts
```

---

## Application Flow

The app operates as a **three-phase state machine**:

```
┌──────────┐    Select    ┌─────────────┐    Group It    ┌──────────┐
│   Home   │ ──────────▶ │  Selection  │ ────────────▶ │  Editor  │
└──────────┘    Photos    └─────────────┘                └──────────┘
                                │                             │
                                │◀────── Cancel ──────────────┘
```

| Phase | Component | Description |
|-------|-----------|-------------|
| `home` | `HomePage.tsx` | Welcome screen with "Select Photos" CTA |
| `selection` | `PhotoSelection.tsx` | Photo picker with add/remove functionality |
| `editor` | `CollageEditor.tsx` | Template selection, photo arrangement, save |

The selection phase accepts both the system file picker and desktop drag-and-drop. The editor
keeps its touch-first bottom tool tray on small screens and uses a persistent right-side inspector
on desktop so the canvas and controls remain visible together.

---

## Key Features

### Seamless panorama carousels

`app/carousel/page.tsx` and `components/CarouselApp.tsx` provide an independent carousel workflow,
linked from the home screen. Photos are arranged on a continuous panorama, then sliced into
1–20 slides in portrait (1080×1350), square (1080×1080), story (1080×1920), or landscape
(1080×566) format. Flow, contact-sheet and hero layouts use normalized geometry across the whole
panorama; frames can span cut lines. Reordering, shuffle, frame movement, crop/zoom/rotation,
filters, brightness, spacing and background color all run locally. Layout changes reset crops.

`utils/carousel.ts` uses the existing photo-edit geometry/filter functions and one shared renderer
for editor canvases, swipe preview and export. It renders each slice separately with an identical
global transform translated by the slide offset. This avoids a potentially enormous full-width
export canvas while preserving continuity across every seam. Preview canvases are 540px wide;
exports are 1080px wide. `utils/zip.ts` packages already-compressed image bytes in a ZIP STORE
archive with CRC checks and an ordered central directory. Export happens sequentially, with
progress feedback, JPEG quality fallback and an explicit 8MB-per-slide limit.

`hooks/useCarouselDraft.ts` and `utils/carouselDraft.ts` use the separate
`photo-collage-carousel` IndexedDB database. Image blobs are written only when newly added;
metadata and asset changes commit in one transaction. Restoration must commit before writes are
enabled, schema validation fails without touching saved content, and revision checks prevent a
stale window from overwriting a newer draft. The existing collage database is not modified.

The interaction reference was [Seamless](https://seamlessgram.vercel.app/), tested through photo
import, auto-layout, swipe preview, reload/restore and ZIP download. Its downloaded two-slide
portrait archive contained numbered 1080×1350 JPEGs. This implementation adopts the continuous
canvas and ordered-export workflow with original layouts/UI; it does not copy the reference's
216-design library, fonts, stickers or source assets.

### 1. Image Compression
- Uses `browser-image-compression` library
- Settings: `maxSizeMB: 1.5`, `maxWidthOrHeight: 1920`, `useWebWorker: true`
- Compresses up to three images concurrently to balance speed and memory use
- Prevents app freeze when handling large images

### 2. Collage Templates
- Defined in `utils/templates.ts`
- Support for 2-9 photos with many layout options each (~4-7 per count)
- Each template has: `id`, `name`, `slots`, `aspectRatio`, `style`
- Styles: `clean`, `polaroid`, `rounded`, `artistic`

### 3. Per-Photo Editing (Adjust tab + touch gestures)
- Each slot can be tapped to open inline edit controls
- Adjustments: rotation, zoom (scale), pan (offsetX/Y), brightness, contrast,
  saturation, blur
- **Touch gestures** (Pointer Events on each slot in `EditableSlot`):
  - tap → select the slot
  - one-finger drag → reposition (pan) the photo, at any zoom level
  - two-finger pinch → zoom (pan follows). Rotation is intentionally NOT part
    of the pinch, to avoid the accidental "skew" that twisting introduces;
    rotate precisely via the Adjust buttons/slider instead.
  - long-press (~400ms, with haptic) → arm the slot for swapping; the next tap
    on another slot swaps them. A "Swap…" button in the Adjust tab arms it too.
    Swap is an explicit mode so it never conflicts with pan/zoom (the earlier
    drag-to-swap broke once a photo was zoomed, since drag then meant "pan").
- **Pan is bounded** (`maxOffsetPct` / `clampOffsets` in `utils/photoEdits.ts`):
  offsets are clamped to the image's overflow so panning never reveals empty
  space, and zooming back out re-clamps so edges that were pushed off-frame
  return into view. A `ResizeObserver` re-clamps on layout/aspect changes.
- Edits are stored as a `Map<slotId, PhotoEdits>` in page-level state
- Reset clears the slot back to defaults
- Reassigning a layout resets all edits (slot IDs may not map cleanly)

### 4. Instagram-Style Filters (Filters tab)
- Defined in `utils/photoEdits.ts` (`FILTER_OPTIONS`, `FILTER_PRESETS`)
- Presets: Mono, Noir, Sepia, Vintage, Fade, Warm, Cool, Vivid, Dramatic,
  Cinematic, Pastel, Lush, Matte (plus Original)
- Live thumbnails per preset render the selected photo with the filter via
  CSS `filter`
- `Apply to all` propagates the active filter to every slot
- Canvas export uses `ctx.filter` so JPEG output matches preview

### 5. Output Aspect Ratio (Format tab)
- `ASPECT_PRESETS` in `utils/photoEdits.ts` — platform-targeted ratios
  (Instagram 1:1 / 4:5, Story 9:16, YouTube/X 16:9, Pinterest 2:3,
  Facebook 1.91:1, 4:3, plus "Layout" = the template's own ratio)
- Stored as `outputAspectRatio: number | null` in page state; because slots
  are percentage-based they reflow to whatever ratio is chosen
- Applied to both the editor preview and the export canvas

### 6. Collage Style (Style tab)
- Background colour swatches + free colour picker
- Sliders for photo gap, corner radius, outer padding
- Stored as `CollageStyle` in page-level state, applied both in editor and
  during export

### 7. Canvas-Based Export
- `utils/collageGenerator.ts` renders collages using HTML Canvas API
- Preloads all photos in parallel (`preloadImages`) before drawing
- Replicates the CSS pipeline: cover-fit → clamped translate → scale → rotate,
  then applies `ctx.filter` and clips with rounded rects
- Honors the output aspect-ratio override
- Editor px values (gap/padding/radius) scale via
  `EXPORT_WIDTH / REFERENCE_WIDTH (448)` so output matches preview

### 7. PWA Support
- Configured via `@ducanh2912/next-pwa` in `next.config.ts`
- Service worker generated for offline capability
- Web manifest at `/public/site.webmanifest`

---

## State Management

- **No external state library** - Uses React's built-in `useState` and `useCallback`
- Editor state is managed in `components/PhotoCollageApp.tsx` and passed down as props.
- `hooks/useLocalDraft.ts` restores and autosaves the current draft in IndexedDB through `utils/localDraft.ts`. Metadata and new image blobs commit atomically; unchanged blobs are reused. Restored files receive fresh object URLs. Revision checks protect against overwrites from another window, and failures leave the prior draft intact. No draft data is transmitted or synced.
- Key state:
  - `phase`: Current app phase (`home` | `selection` | `editor`)
  - `photos`: Array of `PhotoData` objects with file & preview URL
  - `selectedTemplate`: Currently active collage template
  - `photoAssignments`: `Map<slotId, photoIndex>`
  - `slotEdits`: `Map<slotId, PhotoEdits>` — per-slot rotation/zoom/pan/filter
  - `collageStyle`: `CollageStyle` — background, gap, independent photo/outer corner radii, padding. PNG exports retain transparent outer corners; JPEG uses a white matte.

---

## Styling

- **Tailwind CSS v4** for utility-first styling
- **Geist font family** (Sans + Mono) via `next/font/google`
- Dark theme by default (`#1a1a2e` theme color)

---

## Development Commands

```bash
pnpm dev     # Start dev server (Turbopack)
pnpm build   # Production build (webpack, required for service-worker generation)
pnpm start   # Start production server
pnpm lint    # Run ESLint
```

---

## Deployment

- Designed for static/edge deployment
- Recommended platform: **Vercel**
- Live instance: **[photo-collage.mikr13.com](https://photo-collage.mikr13.com)**
- No server-side data storage or API routes

---

## Future Considerations

When adding new features, consider:

1. **Maintain Privacy**: Any new feature must continue to process data client-side only
2. **PWA Compatibility**: Ensure new features work offline
3. **Template System**: New layouts should follow the `CollageTemplate` interface
4. **Performance**: Use image compression and web workers for heavy operations
