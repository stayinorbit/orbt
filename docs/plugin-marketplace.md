# Plugin marketplace

Status: P0 built on the site (section 0). P1 and P2 are design.

A marketplace for **plugins**, not skills. Skills are text a model reads; plugins are
code that runs in the server, the Electron main process, the app window, and the TUI.
That difference decides almost everything below.

## 0. P0 as built: the site is the registry, not Hub

Hub is not involved. The registry is one JSON file the site owns, so the first version
ships without a new service, a database, or an upload flow.

- **Registry.** `services/site/data/plugins.json` holds `{ plugins: Listing[] }`.
  `src/plugins/schema.ts` validates every read and write; a listing is
  `id, name, summary, package, version, publisher, categories` plus optional
  `description, homepage, repository, icon, os, permissions, featured, publishedAt`.
- **Storage.** `src/plugins/store.ts` reads the GitHub Contents API when
  `GITHUB_TOKEN` and `PLUGIN_REGISTRY_REPO` are bound (production), the local file in
  development, and the bundled snapshot as the last fallback, so an outage never empties
  the Marketplace. A write commits to the repository with a `sha` guard; a conflicting
  edit fails instead of overwriting.
- **Public pages.** `/plugins` renders the list from `/plugins.json`, which is the
  document the app reads too. Cards are built from text, never from HTML.
- **Maintainers.** `/plugins/admin` is a static shell plus one island; every request it
  makes goes to `/api/plugins` with a bearer token. `PLUGIN_ADMIN_TOKEN` is the only
  gate: without it the API answers 503, and a wrong token answers 401. The token is
  compared without an early exit and kept in `sessionStorage`, never in the page.
- **App.** Settings → Extensions → Marketplace lists the same registry. Install pins the
  published version (`package@version`) and runs the bundled CLI through new desktop RPCs
  (`PluginInstall`, `PluginUninstall` → `DesktopCli` → `plugin add|remove`); the app's
  own server sees the config change and the plugin host follows `plugin.updated`.
  Installed listings show Remove in both Marketplace and Plugins. Browsers have no CLI, so
  the tab links to the site instead.
- **Not yet.** No integrity pinning, lockfile, provenance, revocation, update state,
  permissions disclosure, or feature flag. P0 is a curated shelf for a repository the
  team controls, so review happens in the pull request the registry write creates.

Secrets on the site Worker: `PLUGIN_ADMIN_TOKEN`, `GITHUB_TOKEN`,
`PLUGIN_REGISTRY_REPO` (`owner/name`), optionally `PLUGIN_REGISTRY_PATH` (default
`services/site/data/plugins.json`) and `PLUGIN_REGISTRY_BRANCH` (default `main`).

## 1. The constraint that shapes the design

Today a plugin can run in four places, and all four are fully trusted:

| Part | Runs in | Has access to |
| --- | --- | --- |
| `./server` | the server process | Node `fs`, `net`, `child_process`, every Effect service |
| `./gui-experimental` | the app window | the DOM, the app client, every Ipc |
| `./gui-experimental` (`main`) | Electron main | `app`, `BrowserWindow`, `require`, native menus |
| `./tui` | the TUI process | the TUI host and its state |

There is no sandbox, no capability check, and no signature check. `orbt plugin add`
installs an npm package and writes it into `opencode.json`; the server imports it and
the desktop app evaluates its GUI bundle. That is the whole security model:
**whoever controls the package controls the user's machine.**

So the marketplace is not a list with a search box. It is a trust decision. Most of this
document is about not pretending otherwise.

## 2. What we should not build

**Do not host plugin tarballs in Hub.** Hub is good at blobs, but a package registry means
owning integrity, retries, mirrors, and malware response. npm already gives immutable
versioned tarballs, `sha512` integrity, dist-tags, and Sigstore provenance from CI. Hub
should index npm, not replace it.

**Do not add a server-side install endpoint.** Install already belongs to the CLI:
`plugin add` runs `Npm.add`, resolves entrypoints with `Host.resolve`, and writes config.
The server only reads plugins and reloads on `plugin.updated`. Keep that split. The
desktop app spawns the CLI it already ships with.

**Do not claim permissions are enforced.** A declared permission list is a disclosure.
It is not a sandbox, and the UI must not imply one.

## 3. What the marketplace is

An **index with identity and provenance over npm.**

Hub owns:

- the listing: id, display name, summary, description, categories, icon, screenshots,
  links, license, OS support
- the publisher: the Hub account and its verified GitHub identity
- the releases: semver to npm `sha512` integrity, GUI bundle hash, `engines.orbt`,
  changelog, publish time
- review state: `draft`, `in review`, `listed`, `delisted`, `revoked`
- install counts (anonymous, aggregate)
- the revocation list

npm owns the artifact. An install pins the exact version and verifies the integrity Hub
recorded. If npm and Hub disagree, the install fails.

## 4. Who can upload

Three stages, each gated on something we can actually verify.

### P0 — team only (ship this)

- Listings are created by a Hub maintainer (`hub_user.role`). There is no upload UI.
- First-party plugins only, published from this repo's CI under the project's npm scope.
- The Marketplace tab is a curated shelf: 5-10 plugins that show what the platform can do.
- The install path is exactly `orbt plugin add`; the listing only supplies the version
  to pin and the integrity to check.
- Why: at P0 nothing about third-party code is verifiable, and one bad plugin is a full
  machine compromise.

### P1 — verified publishers (the real launch)

Anyone can apply. Not anyone can publish.

A listing requires all three:

1. A Hub account with a **verified GitHub identity**.
2. The npm package published with **provenance** from that same repository, so the
   attestation names the repo and commit. `npm publish --provenance` in GitHub Actions
   provides this with no extra work for the author.
3. **Review approval** before the listing appears. Review is a person reading what the
   plugin registers: which entrypoints, which permissions it declares, what its setup
   does.

Every release is pinned by integrity. A new version returns to review only when its
declared permissions or entrypoints change.

### P2 — open publishing

- Anyone with provenance can publish, and listings appear immediately.
- Automated pre-checks: bundle size, minified or obfuscated code, `eval` / `new Function`,
  `child_process`, writes outside the plugin's own directory, network hosts not declared,
  install scripts.
- Post-hoc moderation, revocation, and a report button.
- Provenance is still required. Anonymous uploads of executable code never.

The short answer to "can only the team upload": **the team at P0, invited and verified
publishers at P1, anyone with provenance and automated checks at P2.** "Anyone can upload"
is a P2 property, not a launch property.

## 5. What plugins are for

The GUI SDK already defines the surface. A marketplace category should name a thing a
plugin actually adds, because that is what the detail page has to promise.

| Purpose | What it adds | SDK surface | Example |
| --- | --- | --- | --- |
| Integrations | a side panel for an external service | `Panel`, `PanelTab`, `Command`, `ctx.main(Ipc)` | Linear, Jira, Sentry |
| Developer tools | review, diff, test, build surfaces | `Panel`, `Slot`, `Command` | a coverage viewer, a PR inbox |
| Languages | file handling, previews, code blocks | `FileHandler`, `CodeBlock`, `Editor` | a `.proto` viewer |
| Data | query panels, schema browsers | `Panel`, `Server` source, `Ipc` | a Postgres explorer |
| AI providers | a provider or an auth flow | server plugin, provider hooks | a local inference provider |
| Automation | hooks, tools, background jobs | server plugin, tools, session hooks | a commit-message tool |
| Appearance | themes, icon sets, layout pieces | `Style`, theme tokens | a theme pack |
| Terminal | terminal-adjacent surfaces | `Panel`, `ctx.appearance.font("mono")` | a tmux session list |
| Workspace | files, worktrees, SSH, WSL | `Panel`, `Server` source, `Ipc` | a remote dev box |

Browsing categories for launch: **Integrations, Developer tools, Data, AI providers,
Appearance.** Five is enough for a shelf; add the rest when there is something to put in
them.

## 6. How a user uses it

### Discover

Settings > Extensions > Marketplace, a fourth tab beside MCPs, Plugins, and Skills.
Search, categories, a "Staff picks" row at P0, a "Verified" filter at P1. Each card shows
icon, name, one-line summary, publisher, and installed state.

### Evaluate

Clicking a card opens a detail view:

- what it adds, in the plugin's own words, plus the derived feature list (`server`,
  `gui`, `tui`, `rpc`) from `Plugin.Info.features`
- declared permissions, with an explicit "this runs code on your machine" notice
- publisher, verified badge, source repository, license
- version, changelog, `engines.orbt`
- install count, last updated
- Install, or Installed / Update to 1.3.0

### Install

1. Resolve the listing to `pkg@version` plus integrity.
2. Desktop main spawns `orbt plugin add <pkg>@<version> --json` through the existing
   `Cli` host API. The CLI installs, verifies the hash, writes `opencode.json`, and emits
   progress.
3. The server's config watcher reloads the plugin; `plugin.updated` refreshes Extensions.
4. If activation needs a server restart, say so with a Restart action. A silent no-op is
   worse than a prompt.
5. The plugin appears in Plugins with its enable toggle, on by default.

### Use

Nothing new. Its panel, command, settings page, tool, or provider appears where that kind
of thing belongs. That is the point of the SDK: at the point of use a plugin is
indistinguishable from a built-in.

### Update

Plugins shows "Update available" from `plugin.check` (`Source.package.outdated`). The
detail view shows the changelog and a permission diff. Updates are never automatic at
P0 or P1.

### Remove

Uninstall removes the config entry and the package, then asks whether to delete the
plugin's stored keys (`plugin.<id>.*` in the window, namespace `plugin.<id>` in main).
Keep them by default.

## 7. Required changes

### `packages/schema`

- New `src/plugin-marketplace.ts`: `Listing`, `Release`, `Category`, `Permission`,
  `Trust`, `Revocation`, `InstallSpec`.
- `Plugin.Source`'s `package` variant gains optional `listing?: string` and
  `integrity?: string`, so an installed plugin knows where it came from and what it must
  hash to. Optional keeps existing configs and local plugins unchanged.
- `Plugin.Info` stays runtime truth. Marketplace metadata is a separate join, not a field
  on the runtime contract.

### `packages/protocol`

- New experimental group: `GET /api/experimental/plugin/marketplace` (query `q`,
  `category`, `cursor`) and `GET /api/experimental/plugin/marketplace/:id`.
- No install endpoint. Install stays in the CLI.
- Run `bun run generate` in `packages/client` after.

### `packages/core`

- `PluginModule.load` verifies `integrity` when the source carries one and refuses to load
  on a mismatch.
- `Npm` gains `addExact(spec, version)`, `integrity(spec)`, and `verify(spec, integrity)`.
- A marketplace client in `packages/core/src/plugin/marketplace.ts` with an in-memory
  cache, used by the protocol proxy.
- `plugin.use` managed policy accepts a listing id as well as a package target.

### `packages/cli`

- `orbt plugin search <query>` and `orbt plugin info <id>`.
- `orbt plugin add <id|pkg>@<version>`: a bare id that is not a valid npm spec resolves
  through the marketplace. `--json` for the desktop.
- `orbt plugin publish`: validate the manifest, build the bundle, run
  `npm publish --provenance`, register the release with Hub.
- `orbt plugin verify`: re-hash installed packages against the lockfile.
- `plugins.lock.json` in the global config directory: listing id, package, version,
  integrity, resolved entrypoints. `add`, `update`, and `remove` write it. This is what
  makes "what is running" auditable.

### `packages/hub`

- `hub_project` gains `kind` (`text not null default 'project'`, values
  `project | skill | plugin`), reusing handles, tokens, stars, and the existing upload
  auth.
- New `hub_plugin_release`: project id, semver, npm integrity, bundle hash,
  `engines.orbt`, changelog, review state, publish time.
- New `hub_plugin_revocation`: package, version range, reason, severity, created time.
- Pages: `/plugins` browse, `/plugins/:owner/:slug` detail, `/plugins/publish` at P1.
- API: `/api/v1/hub/plugins`, `/api/v1/hub/plugins/:id`,
  `/api/v1/hub/plugin-revocations`.
- Moderation: report, delist, revoke. Revocation is the only lever that reaches installed
  users, so it must work without an app update.

### `packages/app`

- A fourth tab in `src/settings/providers/extensions.tsx`: `marketplace`, next to
  `mcps`, `plugins`, `skills`. New `SettingsView["subtab"]` member.
- New `src/settings/marketplace/`: catalog, detail view, install state machine.
- `marketplace-machine.ts`: `idle -> reviewing -> installing -> installed | failed`, with
  attempt ids, following the State Machines rules. Install is a child process that can
  take ten seconds and fail on Windows with EPERM. It needs real states, not a boolean.
- Reuse `createExtensionLoad` for the catalog fetch. It already handles timeouts,
  invalidation, and retries.
- Both `plugin.updated` and a catalog refresh invalidate the installed set.
- i18n keys under `settings.marketplace.*`. No literal English.
- One permissions-disclosure component, shared by the detail view and the install
  confirmation.

### `packages/desktop`

- Main spawns the CLI through the existing `Cli` host API. Needs a progress channel:
  `--json` lines on stdout parsed into `installing`, `verifying`, `writing-config`.
- No native menu item. Marketplace is a settings surface.
- Enable state already lives in SQLite keyed by plugin id. Nothing new.

### `packages/plugin` (SDK)

- P0: no surface change.
- P1: `@opencode/plugin/manifest` exporting `defineManifest` and the `Manifest` type, so
  authors typecheck the `orbt` key instead of guessing.

The `orbt` key in `package.json`:

```json
{
  "name": "@acme/orbt-linear",
  "version": "1.2.0",
  "exports": {
    "./server": "./dist/server.js",
    "./gui-experimental": "./dist/gui.js"
  },
  "engines": { "orbt": ">=2.4.0" },
  "orbt": {
    "displayName": "Linear",
    "summary": "Your Linear issues in a side panel.",
    "categories": ["integrations"],
    "icon": "./assets/icon.svg",
    "screenshots": ["./assets/panel.png"],
    "permissions": {
      "network": ["api.linear.app"],
      "filesystem": "none",
      "shell": false
    },
    "os": ["macos", "windows", "linux"]
  }
}
```

### Feature flag

`plugin_marketplace` in `packages/schema/src/config/flag.ts`, read with
`Flag.enabled("plugin_marketplace")`. On in local and dev builds, off in release until
the P0 shelf is curated and reviewed.

## 8. Trust, safety, abuse

- **Provenance is required, not optional.** No provenance, no listing. It is the one check
  that scales past manual review.
- **Integrity pinning.** The lockfile and the Hub release carry the `sha512`.
  `Npm.add` alone trusts the registry and the dist-tag; the marketplace must not.
- **Revocation.** Hub serves a revocation list. The app checks it at startup and before
  every update. A revoked plugin is disabled, its update is blocked, and the reason is
  shown. It must work from a cached list and must not depend on a new app release.
- **No auto-update.** P0 and P1 update only on explicit user action.
- **Disclosure.** The install confirmation names the entrypoints and the declared
  permissions, and says the plugin runs unsandboxed. Do not soften this.
- **Managed policy.** `plugin.use` already denies by target. Extend it to listing ids so
  an enterprise can block a package even after install.
- **Abuse.** Per-publisher listing caps, screenshot size caps, Hub's existing rate limits,
  and a report path that reaches a human.
- **What we cannot do yet.** There is no sandbox. Nothing stops a malicious server plugin
  from reading `~/.ssh` once it runs. The only real mitigations are review, provenance,
  and revocation. The policy page should say exactly that.

## 9. Rollout

**P0 — curated shelf (build this first)**

- Hub: `kind = 'plugin'`, listing and release tables, browse and detail pages, revocation
  list.
- CLI: `plugin add <id>@<version>`, lockfile, `plugin verify`.
- App: Marketplace tab, detail view, install through the CLI, installed and update states.
- 5-10 first-party plugins.
- Guarded by `plugin_marketplace`.

**P1 — verified publishers**

- `orbt plugin publish`, provenance enforcement, review queue, publisher verification,
  permission diffs on update.
- Revocation wired into startup and update.

**P2 — open**

- Automated bundle checks, open listings, moderation at scale, opt-in auto-update,
  sandbox research.

## 10. What breaks first

1. **Activation.** Installing a server plugin writes config. Whether the running server
   picks it up without a restart is the first thing to verify. If it needs one, the
   install flow must say so.
2. **Windows installs.** npm in the global plugin directory on Windows is slow and hits
   EPERM. The install machine needs a timeout and a real failure message.
3. **Version skew.** A plugin built against a newer SDK than the shipped app fails at
   import. `engines.orbt` plus a pre-install check is the only defense; without it the
   failure is a stack trace in the plugin list.
4. **Bundle trust.** The GUI bundle is fetched from the server and evaluated. A remote
   server's bundle is the same code its plugins run, so the trust boundary is the package,
   not the transport. Do not build a "safe remote plugins" story the architecture cannot
   back.
5. **Uninstall residue.** Stored keys, panel layout entries, and keybind rows survive
   removal. Decide the cleanup contract before shipping or users accumulate ghosts.

## 11. Open questions

- npm scope: first-party plugins under `@opencode/*` (the packages' scope) or a separate
  `orbt` scope? The listing id should not change when the scope does.
- Does the marketplace live on Hub or on the site? P0 answers it for now: the site owns
  the registry and the maintainer page (section 0). Hub still fits P1, where listings need
  accounts, handles, upload and review; the site would render from the same API.
- Do install counts come from the app (opt-in telemetry) or from npm downloads? npm's are
  free and already public. Use those at P0 and stop there.
- Does a permission change require re-review, or only a warning on update? Recommendation:
  re-review, because the update is where a trusted plugin turns malicious.
- Should TUI-only plugins be listed? They install into the TUI config, not the global one
  (`configurationTarget`). Yes, but tag them; the install path differs.
