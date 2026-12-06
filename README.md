# AtomicMotion

[![CI](https://github.com/michellesijiama/atomicmotion-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/michellesijiama/atomicmotion-ui/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)

Expressive interface components, native SwiftUI ports and editable Blender
scenes. Everything is free, open source and made to be copied into your own app.

**[Open the live gallery at atomicmotion.dev](https://atomicmotion.dev)**

[![The AtomicMotion gallery, showing Liquid Chrome Agent, Organic UI, Digital Stress Reliever and Sticker Peel](docs/images/hero.png)](https://atomicmotion.dev)

[Components](#components) · [Use a component](#use-a-component) · [SwiftUI](#swiftui-for-ios) · [3D Studio](#3d-studio) · [Repository layout](#repository-layout) · [Run it locally](#run-it-locally)

## What you get

| | |
| --- | --- |
| **React components** | One self-contained `.tsx` file each, written in React 19, TypeScript and Tailwind CSS 4. No private imports and no Next.js dependency. |
| **SwiftUI package** | Native versions for iOS and iPadOS 17 and later, installed as the **AtomicMotionUI** Swift Package. |
| **Blender scenes** | Editable `.blend` files with their stills and loops, shown in the gallery's 3D Studio. |
| **MIT licence** | No purchases, checkouts or locked files. Third-party assets keep their own terms, listed in [ASSETS.md](ASSETS.md). |

## Components

The newest additions. Click a cover to open its live demo. **Code** is the
full source and **Setup** has install commands, a working example and props.

<!-- component-catalogue:start -->
<table>
<tr>
<td align="center" valign="top" width="33%"><a href="https://atomicmotion.dev/components/liquid-chrome-agent"><img src="docs/images/covers/liquid-chrome-agent.png" width="260" alt="Liquid Chrome Agent preview"></a><br><b>Liquid Chrome Agent</b><br><sub>AI · <a href="https://atomicmotion.dev/components/liquid-chrome-agent">Demo</a> · <a href="components/ai/liquid-chrome-agent/liquid-chrome-agent.tsx">Code</a> · <a href="components/ai/liquid-chrome-agent/README.md">Setup</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://atomicmotion.dev/components/organic-ui"><img src="docs/images/covers/organic-ui.png" width="260" alt="Organic UI preview"></a><br><b>Organic UI</b><br><sub>AI · <a href="https://atomicmotion.dev/components/organic-ui">Demo</a> · <a href="components/ai/organic-ui/organic-ui.tsx">Code</a> · <a href="components/ai/organic-ui/README.md">Setup</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://atomicmotion.dev/components/digital-stress-reliever"><img src="docs/images/covers/digital-stress-reliever.png" width="260" alt="Digital Stress Reliever preview"></a><br><b>Digital Stress Reliever</b><br><sub>Play · <a href="https://atomicmotion.dev/components/digital-stress-reliever">Demo</a> · <a href="components/play/digital-stress-reliever/digital-stress-reliever.tsx">Code</a> · <a href="components/play/digital-stress-reliever/README.md">Setup</a></sub></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="https://atomicmotion.dev/components/sticker-peel"><img src="docs/images/covers/sticker-peel.png" width="260" alt="Sticker Peel preview"></a><br><b>Sticker Peel</b><br><sub>Play · <a href="https://atomicmotion.dev/components/sticker-peel">Demo</a> · <a href="components/play/sticker-peel/sticker-peel.tsx">Code</a> · <a href="components/play/sticker-peel/README.md">Setup</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://atomicmotion.dev/components/bead-club"><img src="docs/images/covers/bead-club.png" width="260" alt="Bead Club preview"></a><br><b>Bead Club</b><br><sub>Play · <a href="https://atomicmotion.dev/components/bead-club">Demo</a> · <a href="components/play/bead-club/bead-club.tsx">Code</a> · <a href="components/play/bead-club/README.md">Setup</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://atomicmotion.dev/components/ui-walkthrough"><img src="docs/images/covers/ui-walkthrough.png" width="260" alt="UI Walkthrough preview"></a><br><b>UI Walkthrough</b><br><sub>Template · <a href="https://atomicmotion.dev/components/ui-walkthrough">Demo</a> · <a href="components/template/ui-walkthrough/ui-walkthrough.tsx">Code</a> · <a href="components/template/ui-walkthrough/README.md">Setup</a></sub></td>
</tr>
</table>

**[See all 26 components in the live gallery](https://atomicmotion.dev)**, or browse their source by category in [components/](components/README.md).
<!-- component-catalogue:end -->

Gemini Live and Voice Bloom are interface demos and do not connect to an AI
service or a microphone backend. The other components use demo content and
expose props and callbacks where available. Your app owns routing, persistence
and backend integration.

## Use a component

1. Pick a component in the [gallery](https://atomicmotion.dev) or in [components/](components/README.md) and open its README.
2. Copy the `.tsx` file into your own source folder. `index.ts` is optional and
   exports the component, public types and presets.
3. Install the packages it lists and copy any required assets with their attribution.
4. Enable Tailwind CSS 4 in your app and make sure it scans the copied file.

For example, after copying `gemini-live.tsx` beside your demo:

```bash
npm install framer-motion@^12.40.0 clsx@^2.1.1 tailwind-merge@^3.6.0
```

```tsx
"use client";

import { GeminiLive } from "./gemini-live";

export function Demo() {
  return (
    <div className="@container h-[36rem] w-full">
      <GeminiLive />
    </div>
  );
}
```

The [integration guide](docs/COPY-PASTE.md) covers the full setup and common
problems. No gallery theme stylesheet is required. On the website, each
component's details panel has the same source link and copyable instructions.

## SwiftUI for iOS

Components with a native version show React and Swift actions in their details
panel on the website. Add the package in Xcode with **File → Add Package
Dependencies** and this repository's URL, then import `AtomicMotionUI`.

See [SwiftUI setup and examples](swiftui/README.md).

## 3D Studio

Editable Blender scenes sit beside the interface library in the gallery's
[3D Studio](https://atomicmotion.dev/3d-studio). Each scene packs its own
materials and needs no external add-ons or textures.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="scenes/little-nap/README.md"><img src="public/studio/little-nap/little-nap.webp" width="260" alt="Little Nap, five pig tangyuan floating in a blue lace bowl"></a><br><b>Little Nap</b><br><sub><a href="scenes/little-nap/README.md">Scene notes</a> · <a href="public/studio/little-nap/little-nap.blend">Blender file</a></sub></td>
<td align="center" valign="top" width="33%"><a href="scenes/mango-on-silver/README.md"><img src="public/studio/mango-on-silver/mango-on-silver.webp" width="260" alt="Mango on Silver still life"></a><br><b>Mango on Silver</b><br><sub><a href="scenes/mango-on-silver/README.md">Scene notes</a> · <a href="public/studio/mango-on-silver/mango-on-silver.blend">Blender file</a></sub></td>
<td align="center" valign="top" width="33%"><a href="scenes/apple-club/README.md"><img src="public/still-life/apple-club/apple-club.webp" width="260" alt="Apple Club still life in colored pencil"></a><br><b>Apple Club</b><br><sub><a href="scenes/apple-club/README.md">Scene notes</a> · <a href="public/still-life/apple-club/apple-club.blend">Blender file</a></sub></td>
</tr>
</table>

## Repository layout

```text
.
├── components/        # the copyable React components, grouped by category
│   └── <category>/<id>/
│       ├── <id>.tsx   # complete source
│       ├── index.ts   # public exports
│       └── README.md  # generated setup, usage and props
├── swiftui/           # the AtomicMotionUI Swift Package (Package.swift is at the root)
├── scenes/            # Blender scene scripts and notes for the 3D Studio
├── public/            # runtime assets, scene downloads and gallery previews
├── src/               # the Next.js gallery website
│   ├── app/           # routes
│   ├── components/    # gallery shell, separate from the copyable sources
│   └── lib/           # component registry, renderer map and helpers
├── docs/              # integration guide and maintenance records
├── scripts/           # generation, capture and verification tools
├── tests/             # source-contract and repository regressions
├── licenses/          # third-party notices
└── archive/           # incomplete examples, outside the catalogue
```

Each top-level folder has its own README describing what belongs there. Folder
docs, public exports and the featured covers above are regenerated from source with
`npm run generate:readmes` and checked in CI. See
[component folder conventions](components/README.md) and [contributing](CONTRIBUTING.md).

### Two repositories

This repository holds the gallery website, the Swift package, the Blender
scenes and the development checks. The public
[atomicmotion-free](https://github.com/michellesijiama/atomicmotion-free)
repository holds only the components, their runtime assets and setup
instructions. See [GitHub distribution](docs/github-distribution.md).

- [Download the components ZIP](https://github.com/michellesijiama/atomicmotion-free/archive/refs/heads/main.zip)
- [Download the full gallery ZIP](https://github.com/michellesijiama/atomicmotion-ui/archive/refs/heads/main.zip)

Both downloads work without private credentials or local environment files.

## Run it locally

Use Node.js 24 (see `.nvmrc`):

```bash
nvm use
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). No `.env` file or API key is
needed. A GitHub ZIP works too: extract it and run the same commands.

Before publishing a change:

```bash
npm run check
npx playwright install chromium
npm run verify:responsive
```

`check` runs the repository and asset guards, lint, TypeScript, every test
script, the production build, route checks and a dependency audit.
`verify:responsive` opens every page at phone, tablet and desktop sizes. CI runs
both. The [scripts guide](scripts/README.md) lists every tool, and
[maintenance status](docs/REMAINING-TASKS.md) tracks known upstream issues.

## Credits and licensing

Designed and built by [Sijia Ma](https://www.linkedin.com/in/michellesijiama/).
Inspiration credits remain in the gallery metadata and component sources.

Repository code is [MIT licensed](LICENSE). Third-party assets carry their own
terms. Read [ASSETS.md](ASSETS.md) before copying or redistributing them:

- OpenMoji SVGs use **CC BY-SA 4.0**. Retain the attribution and share-alike notice.
- The Gummy Bear model by Poly by Google uses **CC-BY 3.0**.
- The Met's Open Access painting reproductions use **CC0 1.0**.
- The lunar reference used by Halftone Bloom and the Blossom Light wallpaper
  still have unresolved provenance recorded in `ASSETS.md`. Confirm their
  rights before redistribution. The code's MIT licence does not cover them.

Incomplete old examples live in [archive](archive/README.md) and are not part of
the verified catalogue. Report security issues via [SECURITY.md](SECURITY.md).
