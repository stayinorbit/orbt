# Launch checklist

This is the short path to shipping **the website and the desktop app**. Hub, Console, billing
and the model proxy stay deferred.

The code is wired. What remains is configuration you own: domains, keys, certificates and the
installer host.

## What is already wired

- The site's Download buttons read one base URL (`VITE_UPDATE_API_URL`) and append the channel,
  product and file name. The funnel's download events follow the same host.
- The desktop app writes its update feed (`app-update.yml`) from `OPENCODE_UPDATE_URL`, one feed
  per channel. `electron-updater` reads it. Dev builds never check for updates, and the default
  feed is a reserved placeholder, so an unconfigured build cannot update from upstream.
- Sentry is opt-in through `VITE_SENTRY_DSN` in the desktop app.
- The site's Cloudflare account and host come from `CLOUDFLARE_ACCOUNT_ID` and `SITE_HOST`.
- The site's canonical/OG URLs come from `VITE_SITE_URL`.
- The Console funnel tracker URL comes from `VITE_FUNNEL_TRACKER_URL` and defaults to the site's
  own origin.

## Your source code is safe

The updater replaces the installed app, never the repository. It does not run in development
(`bun run dev:desktop` is unpackaged), and dev-channel builds never check for updates. Only a
packaged beta or prod build reads a feed, and only from `OPENCODE_UPDATE_URL`.

## Configure

Copy the examples and fill them in. Never commit `.env`.

- `services/site/.env.example` → `services/site/.env`
- `packages/desktop/.env.example` → `packages/desktop/.env`

| Value | Where | What to put |
|---|---|---|
| `VITE_SITE_URL` | site | Your public domain, e.g. `https://orbt.example.com` |
| `VITE_UPDATE_API_URL` | site | Where installers and update metadata are served |
| `SITE_HOST` | site | The domain the Worker is attached to |
| `CLOUDFLARE_ACCOUNT_ID` | site | Your Cloudflare account id |
| `VITE_FUNNEL_TRACKER_URL` | site | Leave default until Console is deployed |
| `OPENCODE_CHANNEL` | desktop | `dev` while developing, `prod` for a release |
| `OPENCODE_UPDATE_URL` | desktop | Your installer host; the placeholder until then |
| `VITE_SENTRY_DSN` | desktop | Optional crash reporting |

## Installer host

The site and the app expect this layout. Host it on Cloudflare R2, GitHub Releases behind a
redirect, or the update API.

```
<base>/latest/desktop/opencode/orbt-desktop-win-x64.exe
<base>/latest/desktop/opencode/orbt-desktop-mac-arm64.dmg
<base>/latest/desktop/opencode/orbt-desktop-linux-amd64.deb
<base>/latest/desktop/opencode/latest.yml
```

`latest.yml` is what `electron-updater` reads. `script/pack.ts` writes the feed values into the
packaged app; the file itself comes from your release upload.

## Build order

From the repository root:

```bash
# 1. Build the CLI the desktop app bundles.
bun --cwd packages/cli build

# 2. Build the desktop app (prod needs the CLI from step 1).
bun --cwd packages/desktop build

# 3. Package the installer.
bun --cwd packages/desktop pack
```

Sign and notarize afterwards (Windows certificate, macOS Developer ID + notarization). Test the
installer on clean Windows, macOS and Linux machines, and test one update from an older build.

## Deploy the site

```bash
bun --cwd services/site build --mode production
bun --cwd services/site deploy:production
```

Before the first production deploy, check `services/site/cloudflare.config.ts`. Production takes
the root domain only while `productionOwnsRoot` is true.

## User data at launch

- **Site traffic and errors** come from Cloudflare Workers observability, already enabled in
  `cloudflare.config.ts`.
- **Funnel analytics** need the Console. Without it the tracker call fails silently and you get
  no funnel data.
- **Desktop crashes** need `VITE_SENTRY_DSN`.
- **Download counts** come from your installer host (R2 logs or GitHub Releases).

If you add third-party analytics, update the Privacy Policy first. It currently says the site
collects its own records and uses no third-party analytics.

## Deferred

- Hub (community, projects, music)
- Console (funnel, usage, credits, billing)
- Model proxy

Do not run a server you do not need yet. Site plus a file host plus Cloudflare observability is
enough to launch.
