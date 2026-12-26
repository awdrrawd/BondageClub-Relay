# BondageClub Relay

An unofficial project for learning and connection experiments: a userscript and Cloudflare Pages Worker relay WebSocket traffic from the official BC page. Official sites still supply game code and assets; this is not a full mirror.

- A: native (default). B: direct WebSocket. C: Cloudflare relay.
- Mode C carries the handshake, login and subsequent game traffic.
- The panel heading shows connection status. Browser languages zh/tw use Chinese; all others use English.
- Login removes the panel and polling. Reload to configure again.

[Installation and bilingual guide](https://bondageclub-relay.pages.dev/) · [中文](README.md)

## Game gateway

The dark homepage supports English/Chinese switching and mobile layouts, and always keeps the [official directory](https://www.bondageprojects.com/club_game/) link.

- Discover official channels automatically; fall back to a recent successful list, then site presets.
- Site presets and browser custom entries support `{version}`. Known older URLs can follow official HTTP or HTML redirects without guessing a future version.
- Show server game-page and local asset checks separately. Passing does not guarantee login or game connectivity.
- [BC Lite](https://bondageclub-lite.pages.dev/) is a separate text chat client requiring no loader, without character rendering, wardrobe or full plugin support.

See [entry design](docs/game-entries.md) for fallback order, caching and allowlists, and [UI design](docs/ui-design.md) for layout and public references (Chinese).

## Install with Tampermonkey

1. Visit the [official Tampermonkey website](https://www.tampermonkey.net/), choose your browser and install through its official extension store.
2. Enable Tampermonkey and allow it to run on the official BC game site. Follow any manager prompts for userscript permissions.
3. Open the [BC Relay installation page](https://bondageclub-relay.pages.dev/) and select Install / Update Loader, or open [install.user.js](https://bondageclub-relay.pages.dev/install.user.js) directly. Confirm installation in Tampermonkey.
4. Check that **BC Relay Connection Test** is enabled, with only one copy installed. Do not copy `src/client.user.js` from the repository: it is an unconfigured template. The root [`loader.user.js`](loader.user.js) is pre-filled with the official Relay address, matches install.user.js and can be installed too.
5. Reload or reopen the official game page. Click the lower-right bubble, select **C · Cloudflare relay**, press Apply and confirm the reload, then log in. The default A mode connects directly.

The bubble and polling are removed after login. Reload to configure again. If the bubble is missing, check script activation, site permissions and conflicting connection mods.

**Updates:** remote UI JS/CSS refresh on page load. Tampermonkey checks for loader core updates; you can also reopen the installation link to update. Self-hosters should install from their own Relay deployment.

**Tampermonkey is the supported relay installation method.** Bookmark and console injection normally occur after official socket initialization and cannot reliably intercept the connection, so those loading methods are not offered.

## Development and deployment

Requires Node.js 22.13 or later (CI and Cloudflare use 24).

```sh
npm ci
npm run check
```

Cloudflare build: `npm test && npm run build:relay`; output: `dist-relay`; NODE_VERSION: 24. Both build scripts use the same builder.

- [Deployment and troubleshooting (Chinese)](docs/connection-test.md)
- [Architecture and game updates (Chinese)](docs/architecture.md)
- [Error handling and logging conventions (Chinese)](docs/error-handling.md)

No upstream checkout, pinned game SHA, R2 or asset CDN is required. GitHub CI runs tests and the build on pushes to main and on pull requests; Dependabot checks npm dev dependencies and GitHub Actions weekly without auto-merging.

## Use statement

For learning, research and connection testing only. Stability, availability, speed and continued service are not guaranteed. Exhausted free quotas, platform restrictions, maintenance or upstream failures may cause throttling, interruption or termination. The maintainer does not commit to purchasing extra quota, a restoration deadline or compensation, and accepts no responsibility for resulting disruption or losses. Users assess their own risks; self-hosting operators manage their own quotas and charges.

Use only a relay you operate or trust. The code does not log login or chat content, but mode C carries that data through the relay. The LICENSE covers this repository's own code; official and third-party code retain their respective licenses.

## Public load monitor

The `/monitor/` page publishes aggregate usage only, with no game probes. Configure read-only Cloudflare monitoring secrets first. [Setup](docs/monitor.md).
