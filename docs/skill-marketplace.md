# Skill Marketplace

Status: draft. This document explains how a user-published skill registry fits the current architecture, what already exists, and the order to build it in. It is a design report, not a task list; concrete work belongs in issues once the open questions at the end are answered.

## 1. The goal

A user writes a skill, publishes it, and another user installs it into Orbt with one terminal command or one click, then sees who published it and what version they are running.

That implies six capabilities, and they are not equally hard:

| Capability | Where it lives | Difficulty |
| --- | --- | --- |
| Author a skill (`SKILL.md` plus supporting files) | already exists | done |
| Publish a skill (upload, validate, version) | Hub | medium |
| Discover a skill (search, browse, detail page) | Hub pages, desktop panel | medium |
| Install a skill (CLI, desktop, config) | CLI, Core, Schema | small |
| Update and remove a skill (pinned, verified) | CLI, Core | small |
| Publisher and installer identity (profiles, provenance) | Hub users, local lockfile | small once publish exists |

The expensive part is not download. It is trust, versioning, and identity. The design below spends its effort there and reuses everything else.

## 2. What already exists

Read these before changing anything. Most of the marketplace is an assembly of parts that already ship.

### 2.1 The skill contract

`packages/schema/src/skill.ts`

- `Skill.ID`, `Skill.Name`, `Skill.Info { id, name, description?, autoinvoke?, path, content }`.
- `Skill.Source` is a tagged union of `directory { path }`, `url { url }`, and `embedded { skill }`. `Skill.Source.key(source)` is the dedupe key.
- `skill.updated` is an ephemeral event; `Skill.Event.Definitions` is its inventory.

`packages/core/src/skill.ts`

- Location-scoped state of `Info` values plus optional virtual files per id.
- `skill://<id>/<file>` is the virtual path scheme used by embedded skills, so `path` does not have to be a real file.
- `Skill.available(skills, permissions)` filters by the `skill.use` policy statement.
- `Skill.prepare` injects the skill body and up to ten file names as `<skill_content>`.

### 2.2 Discovery already pulls a registry

`packages/core/src/skill/discovery.ts` implements `SkillDiscovery.pull(url)`:

1. `GET <base>/index.json` decoded as `{ skills: [{ name, version?, files: string[] }] }`.
2. Each `name` must be a safe segment; `files` must contain `SKILL.md` or `<name>.md`.
3. Files download into `Global.cache/skills/<Hash.fast(base)>/<name>`, same-origin only, with `isSafeRelativePath` applied to every path.
4. When `version` changes it stages to `<root>.tmp-<uuid>`, verifies `SKILL.md` exists, writes `.opencode-version`, then swaps atomically and deletes the backup.
5. Returns the skill root directories for the loader.

This is a working static registry client. A marketplace that serves `index.json` needs zero client changes to be installable today.

### 2.3 Loading and config

`packages/core/src/config/plugin/skill.ts`

- Sources come from `config.skills` entries (a URL is a `url` source, a path is a `directory` source, `~/` expands against home, relative paths resolve against the location) plus `<project>/skill` and `<project>/skills`.
- Every source directory is watched; changes debounce 100 ms, rescan, then `ctx.skill.reload()`.
- `config.updated` also triggers a rescan.
- Skills are registered through `ctx.skill.transform((editor) => editor.add(skill))`.

`packages/core/src/config/plugin/skill-file.ts` parses frontmatter:

- `name`, `description`, `metadata`, `disable-model-invocation`.
- `metadata["opencode/autoinvoke"]` and `disable-model-invocation` decide `autoinvoke`.
- The id is the containing directory name, or the file name for a flat `.md` skill.

### 2.4 The HTTP surface

`packages/protocol/src/groups/skill.ts` exposes one endpoint, `GET /api/skill`, returning `Skill.Info[]` for a location. Everything the desktop app shows about installed skills already comes from here.

### 2.5 The CLI surface

- `packages/cli/src/commands/commands.ts` declares the command tree with `Spec.make`.
- Handlers live at `packages/cli/src/commands/handlers/<group>/<name>.ts` and use `Runtime.handler(...)`.
- `handlers/plugin/add.ts` shows the pattern for mutating global config: read the JSONC text, `jsonc-parser` edits, write a temp file with mode `0600`, rename.
- `handlers/hub/music-upload.ts` shows the pattern for chunked upload against Hub.
- `handlers/hub/share.ts` shows the interactive picker pattern with `@clack/prompts`.

### 2.6 Hub is already a community registry

`packages/hub` is a Bun server with SQLite and a server-rendered UI. It already has:

| Table | What it gives the marketplace |
| --- | --- |
| `hub_user` | handle, display name, bio, role, password |
| `hub_project` | owner, slug, name, description, visibility, license, fork parent, stars |
| `hub_version` | monotonically numbered immutable versions with file counts and byte totals |
| `hub_branch` | branch heads, so "latest" is a pointer and not a mutable row |
| `hub_file` + `hub_blob` | content-addressed files with refcounts |
| `hub_star`, `hub_follow`, `hub_comment`, `hub_like` | social surface |
| `hub_token` | hashed bearer tokens with prefixes, used by `script/publish.ts` |

`packages/hub/script/publish.ts` already uploads a folder to `POST /upload` with `Authorization: Bearer orbt_…` and gets a 303 redirect. `POST /@handle/slug/new-version` publishes a new version of an existing project. That is the whole publish pipeline, already working.

### 2.7 Remote skill bundles already ship

`packages/core/src/plugin/provider/opencode.ts` logs in with device-code OAuth against a server, fetches `/api/v2/skills/<slug>` returning `{ slug, files: [{ path, content }] }`, validates every path, requires `SKILL.md`, parses it, and registers the result as an embedded skill with `skill://` paths. A network-delivered skill bundle is not a new concept in this codebase.

## 3. Design

### 3.1 A skill is a Hub project

Do not add a second content system. A skill is a `hub_project` with `kind = 'skill'`, and its root must contain `SKILL.md`.

That decision buys versions, branches, forks, stars, follows, licenses, blob dedupe, tokens, and profile pages for free. It also gives the marketplace a natural URL shape, `https://hub.orbt.dev/@nik/orbt-kit`, identical to a project URL, which makes the mental model one thing instead of two.

Rejected alternatives:

- **A new registry service.** Duplicates identity, storage, and versions, and needs its own deploy. Hub exists and is already the community surface.
- **npm as the registry.** Works for JS plugins, but skills are prompt content with sibling files; npm metadata, tarball layout, and the publish credential story all fit poorly, and it makes every publisher an npm account.
- **A static JSON index in git.** The cheapest possible MVP, and worth keeping as an export, but it cannot carry profiles, install counts, versions, or moderation.

### 3.2 Three transports, one manifest

The client should speak one manifest shape and get it from three places:

1. **`registry`** — Hub JSON API. Auth optional, supports private skills later.
2. **`static`** — Hub-generated `index.json` plus per-file URLs, so the existing `SkillDiscovery.pull` works unchanged and a user can paste a URL into `skills` config today.
3. **`github`** — `github:owner/repo[/subdir][@ref]`, resolved through a codeload tarball. No Hub account, no upload step. This is the answer to "he can upload on GitHub and we install it from the terminal".

Manifest shape, used by all three:

```jsonc
{
  "schema": 1,
  "name": "orbt-kit",
  "version": "1.4.0",
  "description": "Ship-ready project conventions for Orbt",
  "license": "MIT",
  "owner": { "handle": "nik", "displayName": "Nik" },
  "homepage": "https://hub.orbt.dev/@nik/orbt-kit",
  "integrity": "sha256-…",          // hash of the canonical file list
  "files": [
    { "path": "SKILL.md", "size": 2140, "sha256": "…" },
    { "path": "reference/style.md", "size": 880, "sha256": "…" }
  ],
  "executables": ["scripts/setup.sh"], // anything a model might run
  "versions": [{ "version": "1.4.0", "time": 1764979200 }] // list endpoints only
}
```

`executables` is not cosmetic. It drives the install warning and the update diff.

### 3.3 Install layout and the lockfile

```
<Global.data>/skills/<owner>--<slug>/        installed files, one directory per skill
<Global.config>/skills.lock.json             provenance, versions, hashes
<Global.cache>/skills/<hash>/<name>/         existing URL-pull cache, unchanged
```

`Global.data` is durable and survives cache cleaning; `Global.cache` stays a cache.

Lockfile:

```jsonc
{
  "version": 1,
  "skills": {
    "orbt-kit": {
      "transport": "registry",
      "source": "@nik/orbt-kit",
      "version": "1.4.0",
      "integrity": "sha256-…",
      "installedAt": "2026-12-05T10:00:00Z",
      "path": "/home/nik/.local/share/orbt/skills/nik--orbt-kit",
      "executables": ["scripts/setup.sh"],
      "autoUpdate": false
    }
  }
}
```

The loader does not read the lockfile. It reads the directory, exactly as it does today. The lockfile exists for `list`, `update`, `remove`, `verify`, and for showing provenance in the UI. Keeping the loader ignorant of it means a hand-copied skill directory still works.

Installed skills are added to config as one directory source per skill, not one per publisher, so removing one skill is a single config edit:

```jsonc
{ "skills": ["~/.local/share/orbt/skills/nik--orbt-kit"] }
```

Alternative considered: point `skills` at `<data>/skills` once and let the scanner find every child. That is simpler config, but then `remove` deletes files under a source the user did not name, and the scanner's `MAX_DEPTH = 6` walks every installed skill on every change. One source per skill is more explicit and keeps the watcher surface small.

### 3.4 Provenance

`Skill.Info` gains one optional field:

```ts
export const Origin = Schema.Struct({
  type: Schema.Literals(["registry", "static", "github", "local"]),
  source: Schema.String,   // "@nik/orbt-kit", a URL, or "github:nik/orbt-kit"
  version: Schema.String.pipe(optional),
  integrity: Schema.String.pipe(optional),
  owner: Schema.String.pipe(optional),
})
```

`Skill.Info` is part of `GET /api/skill`, so this is a protocol-visible change. It is additive and optional, so old clients keep working, but run `bun run generate` from `packages/client` after changing it.

Why it matters:

- The desktop app can show "by @nik · v1.4.0 · registry" instead of an anonymous card.
- `skill.use` policy can target a publisher (`skill.use: ["@nik/*"]`) later without inventing a second identifier.
- The session transcript can record which skill version shaped an answer, which is the honest version of "reproducible prompts".

### 3.5 Profiles

Publisher profile: reuse `@handle` and `hub_user`. Add a "Skills" tab that lists published skills with install counts and stars, a verified-publisher badge for reviewed accounts, and links. Organizations come later by adding `hub_org` and an `owner_type` column; do not build it now.

Installer profile: two layers, and the second is opt-in.

- **Local**: `orbt skill list` and the desktop "Installed" tab show what this machine has, with version, publisher, and last update.
- **Public**: an opt-in "skills I use" list on the profile. Default off. Install counting works without it.

Install counting: a `POST …/installs` event with `{ version, transport }`, deduped by a salted hash of a random local install key stored in the lockfile directory. No account required, no user identifier leaves the machine, and repeat installs on one machine count once.

### 3.6 Trust model

Skills are instructions. Installing a skill is closer to installing a prompt than installing a package, and the design must say so plainly.

- **Pinned by default.** `install` resolves a version once, records its integrity, and never changes it. `update` is explicit.
- **Hash verified on every load of an installed skill**, not just at install time. A tampered file fails loudly rather than silently changing model behavior.
- **Executables are declared and surfaced.** A skill with `scripts/` gets an explicit warning and a diff on update. The scripts still run through normal tool permissions; installing a skill does not grant anything.
- **No auto-invoke by default.** Installed skills get `autoinvoke: false` unless the publisher sets `opencode/autoinvoke` and the installer confirms it.
- **`skill.use` policy already gates availability.** Managed policy can deny a publisher or an individual skill without uninstalling it (`packages/schema/src/config/policy.ts`).
- **Publish-time scanning.** Reject secrets, absolute paths, symlinks, oversized files, and binaries. Warn on network calls, shell pipelines, and base64 blobs. Store the scan result with the version so the detail page can show it.
- **Moderation.** Reports, unpublish, and a takedown path. A marketplace without an unpublish button is a liability.

Signing is deliberately deferred. Content-addressed blobs plus Hub TLS plus the install-time hash give integrity; signatures only add value once third-party mirrors exist.

## 4. Hub changes

### 4.1 Schema

```sql
alter table hub_project add column kind text not null default 'project';   -- 'project' | 'skill'
alter table hub_project add column summary text not null default '';
alter table hub_project add column tags text not null default '';

create table if not exists hub_skill (
  project_id text primary key references hub_project(id) on delete cascade,
  latest_version_id text references hub_version(id) on delete set null,
  installs integer not null default 0,
  rating_sum integer not null default 0,
  rating_count integer not null default 0,
  scan json,                        -- publish-time scan result
  time_published integer
);

create table if not exists hub_skill_install (
  id text primary key,
  project_id text not null references hub_project(id) on delete cascade,
  version_id text references hub_version(id) on delete set null,
  install_key text not null,        -- salted hash, never a user id
  transport text not null,          -- 'cli' | 'desktop' | 'static'
  time_created integer not null,
  unique (project_id, install_key)
);

create table if not exists hub_skill_report (
  id text primary key,
  project_id text not null references hub_project(id) on delete cascade,
  reporter_id text references hub_user(id) on delete set null,
  reason text not null,
  body text not null default '',
  status text not null default 'open',
  time_created integer not null
);
```

`hub_skill` is a side table rather than more columns on `hub_project` so a project stays a project and the skill view is a join. Existing rows default to `kind = 'project'`.

### 4.2 Routes

JSON, under the existing `/api/v1/hub` prefix:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/hub/skills?q=&tag=&sort=installs\|recent&cursor=` | search and browse |
| `GET` | `/api/v1/hub/skills/@owner/slug` | manifest for the latest version |
| `GET` | `/api/v1/hub/skills/@owner/slug/versions` | version list |
| `GET` | `/api/v1/hub/skills/@owner/slug/versions/:number` | manifest for one version |
| `GET` | `/api/v1/hub/skills/@owner/slug/versions/:number/files` | file list with hashes and sizes |
| `GET` | `/api/v1/hub/skills/@owner/slug/raw/:path` | one file body |
| `POST` | `/api/v1/hub/skills/@owner/slug/installs` | install counter, anonymous |
| `POST` | `/api/v1/hub/skills/@owner/slug/reports` | report, auth required |
| `DELETE` | `/api/v1/hub/skills/@owner/slug` | unpublish, owner or moderator |

Publish reuses the existing HTML-form endpoints, `POST /upload` with `kind=skill` and `POST /@handle/slug/new-version`, because `script/publish.ts` already speaks them and the browser upload page already exists. Adding a JSON publish path is a later optimization, not a prerequisite.

Static mirror, for `SkillDiscovery.pull` and for anyone who wants to host on their own:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/@owner/slug/skills/index.json` | `{ skills: [{ name, version, files }] }` |
| `GET` | `/@owner/slug/skills/<name>/<file>` | file body, cacheable, immutable |

The mirror must serve immutable URLs (version in the path or a content hash in the query) so a CDN can cache it without revalidation.

### 4.3 Publish pipeline

Order matters, and each step is a rejection with a readable reason:

1. Authenticate the bearer token (`hub_token`, hashed lookup, `touchToken`).
2. Read the multipart form; `kind=skill` requires `SKILL.md` at the root of `paths`.
3. Reject unsafe paths with `safePath` and `ignoredPath` from `packages/hub/src/path.ts`.
4. Reject symlinks, files over 2 MB, more than 200 files, more than 10 MB total.
5. Parse frontmatter; require `name`, `description`; validate `name` against `^[a-z0-9][a-z0-9-]{1,63}$`; require `license`.
6. Scan content: secrets (cloud keys, private key blocks, `.env` values), `curl … | sh`, `rm -rf /`, base64 blobs over 8 KB. Hard failures block; soft hits are stored in `hub_skill.scan` and shown on the detail page.
7. Insert the version, files, and blobs in one transaction; update `hub_branch` head and `hub_skill.latest_version_id`.
8. Return the 303 to the detail page, which shows the install command.

Versioning rule: publishing to a skill's `main` branch creates the next version number. A published version is immutable; editing means publishing again. That is already how `hub_version` works.

### 4.4 Pages

- `/skills` — browse, search, tag filters, sort by installs or recency. Card shows name, one-line description, publisher handle, installs, stars.
- `/skills/@owner/slug` — README rendered from `SKILL.md` (reuse the post renderer in `views.ts`), install command with a copy button, version list, license, scan summary, publisher card, report link.
- `@handle` profile — new "Skills" tab beside projects and posts.
- `/upload` — accepts a folder as a skill, shows the scan result before publishing.
- `/skills/@owner/slug/versions/:n` — changelog between versions, computed with the existing `diff.ts`.

## 5. Core and Schema changes

Small and contained.

`packages/schema/src/skill.ts`

- Add `Skill.Origin` and the optional `origin` field on `Skill.Info`.
- Consider `Skill.Source` gaining a `registry` variant. Not needed for P1 if installs write directories; do it only when a skill should stay remote-only.

`packages/core/src/skill/discovery.ts`

- Add `resolve(manifestUrl)` and `install(manifest, destination)` beside `pull`. Reuse the existing staging/swap logic and `isSafeRelativePath`; do not write a second downloader.
- Verify `sha256` per file and the manifest `integrity` before the swap.
- Keep `pull` untouched; it is the static transport.

`packages/core/src/config/plugin/skill.ts`

- When scanning a directory that has a sibling lockfile entry, attach `origin`. The simplest implementation is to read `<data>/skills/<dir>/.orbt-skill.json`, written at install time next to `SKILL.md`, rather than having the loader read the global lockfile. One file per install keeps the loader location-scoped and keeps a copied directory self-describing.

`packages/protocol/src/groups/skill.ts`

- No new endpoint for install. Installation is a machine-local operation; the server only lists what is already loaded. If the desktop app must install, add `POST /api/experimental/skill/install` with the manifest URL, and follow the experimental rules (`/api/experimental/...`, `experimental.skill.install`, `bun run generate`).

## 6. CLI

New group in `commands.ts`:

```
orbt skill list [--json]
orbt skill search <query> [--tag <tag>] [--sort installs|recent]
orbt skill info <@owner/slug | github:owner/repo>
orbt skill install <@owner/slug[@version] | github:owner/repo[/subdir][@ref] | <url>>
        [--project] [--yes] [--allow-scripts] [--version <v>]
orbt skill update [<name> | --all] [--check]
orbt skill remove <name> [--keep-files]
orbt skill publish [dir] [--name --description --license --tag --dry-run]
orbt skill pack [dir] [--out <file>]        # .orbtskill tarball for GitHub releases
orbt skill link <dir>                       # symlink a working copy for development
```

Handlers: `packages/cli/src/commands/handlers/skill/{list,search,info,install,update,remove,publish,pack,link}.ts`.

Shared service: `packages/cli/src/services/skill-registry.ts`, owning Hub URL resolution (`ORBT_HUB_URL`, default `https://hub.orbt.dev`), token resolution (`ORBT_HUB_TOKEN`, then a stored token), fetch with retry, integrity verification, and lockfile read/write.

There is no CLI-side Hub credential store today. `hub share` posts without one, and the only token handling lives in the Hub package's own dev script, which reads `.orbt-hub-token`. Publishing needs a real store, so add `orbt hub login` (paste a token, or device-code against the Hub, mirroring `provider/opencode.ts`) writing `Global.config/hub.json` with mode `0600`, and have the registry service read it after `ORBT_HUB_TOKEN`.

Install algorithm:

1. Parse the target into a transport and a source.
2. Fetch the manifest. Registry: `GET /api/v1/hub/skills/@owner/slug` (or the pinned version). GitHub: download `https://codeload.github.com/<owner>/<repo>/tar.gz/<ref>` and read the subdirectory.
3. Print the summary: name, publisher, version, license, file count, executables. If executables exist and `--allow-scripts` is absent, ask for confirmation; refuse in a non-interactive shell.
4. Download every file into a staging directory under `Global.cache`.
5. Verify each `sha256` and the manifest `integrity`.
6. Move the staging directory to `<Global.data>/skills/<owner>--<slug>`, replacing any previous version after keeping a one-deep backup.
7. Write `.orbt-skill.json` into the installed directory and update `skills.lock.json`.
8. Add the directory to `skills` in global config using the `plugin/add.ts` JSONC pattern, unless `--project` targets the project config.
9. Print the install path and remind that the skill is pinned.

Update algorithm: read the lockfile, fetch the latest manifest, show the version diff and the executable diff, then run the same install path. `--check` only reports.

Publish algorithm:

1. Resolve the directory; require `SKILL.md`.
2. Run the same validation and scan as the server, locally, so failures happen before upload.
3. Compute hashes and print a dry-run summary.
4. Upload through the existing `POST /upload` (`kind=skill`) or `POST /@handle/slug/new-version`.
5. Print the detail URL and the exact install command.

`pack` exists so a publisher can attach a `.orbtskill` tarball to a GitHub release, which makes the GitHub transport work without a Hub account and gives a stable URL to pin.

## 7. Desktop and app

A new built-in GUI plugin, `packages/gui-plugins/src/skills/`, following the shape of `goal`: `index.ts`, `renderer.tsx`, `machine.ts`, `i18n/en.ts`.

Three views:

- **Browse** — search, tag chips, cards with publisher, installs, and a one-click install.
- **Installed** — version, publisher, integrity status, update available, remove.
- **Detail** — rendered `SKILL.md`, files, versions, scan summary, publisher card, install command for sharing.

Rules that already apply:

- The renderer does not call Hub directly for marketplace data, even though it does for music and session sharing today. Browse and detail go through the server HTTP API, which owns the cache, the host allowlist, and the rate limit. Add experimental server endpoints if needed.
- Every visible string goes through i18n keys.
- The install action shows the executable warning and the version pin in the same dialog. One click must not be able to hide what is being installed.
- `skill.updated` already fires when the loader rescans, so the panel refreshes without polling.

Also add command palette entries (`Install skill…`, `Browse skills`) and a `/skill` slash command in the composer.

## 8. Site

`services/site` already advertises a community registry as "In Development" (`src/routes/index.tsx`, the Developer Community card). When P2 lands, that card becomes a link to `/skills` on Hub, or to a marketing page that explains publishing and links the install command. Do not build a separate marketplace frontend on the site.

## 9. The GitHub-only path

This is worth shipping first because it needs no server.

- `orbt skill install github:nik/orbt-kit` downloads the repo tarball at `HEAD` (or `@v1.2.0`), finds `SKILL.md` at the root or in the given subdirectory, and installs it with the same lockfile and provenance, recording `transport: "github"`.
- `orbt skill publish --github` prints a ready-to-commit workflow and a badge snippet, and checks that `SKILL.md` frontmatter is valid.
- A reusable GitHub Action in `script/` can run `orbt skill pack` and attach the tarball to the release, so a GitHub-hosted skill has a stable download URL.

Trade-off: no search, no install counts, no profiles, no moderation. That is exactly why it is P0 and not the product.

## 10. Abuse, privacy, and operations

- Rate-limit publish and install reporting per token and per IP; Hub already has an `attempts` map for login throttling to copy.
- Cap storage per user and total; blobs are refcounted, so deleting a version must decrement and garbage-collect.
- Never store a user identifier with an install. The salted install key is generated locally and hashed server-side.
- The public "skills I use" list is opt-in and off by default.
- Unpublish keeps the version rows so existing installs still verify; it only removes it from search and detail pages.
- Back up `hub.db` and the blob directory before enabling publishing, and add a `hub_skill` count to the health endpoint.
- Log publish and takedown events with the acting user; moderation decisions need an audit trail.

## 11. Testing

Follow the package test guidance; the contracts worth protecting are:

- `packages/core/test/skill-discovery.test.ts` — extend with install, integrity mismatch, staging swap, and unsafe path cases. This file already exercises `pull` against a local server.
- `packages/core/test/config/skill.test.ts` — origin attached from the installed marker file; a directory without the marker still loads.
- `packages/schema` — optional `origin` omits `undefined`, identifier stability.
- `packages/hub` — publish validation as a table across rejections, version immutability, install dedupe, static mirror shape.
- `packages/cli` — install/update/remove against a local `Bun.serve` fixture, not a fetch mock; config edits are idempotent.
- `packages/gui-plugins` — component test for the install dialog (executable warning, pinned version) and the installed list.
- `packages/app/e2e` — browse, install, and see the skill in the composer's `/skill` list against the mocked server.

## 12. Phases

**P0 — GitHub transport, no server (2–3 days).** `skill install github:`, `skill list`, `skill remove`, lockfile, integrity, `.orbt-skill.json`, `skill pack`. This is useful on its own and proves the install path.

**P1 — Hub as registry (1–2 weeks).** `kind=skill`, `hub_skill`, publish validation and scan, JSON endpoints, static mirror, `/skills` browse and detail pages, profile tab, `skill publish`, `skill update`, install counts.

**P2 — Desktop panel (1–2 weeks).** Browse, installed, detail, update flow, executable warnings, command palette and slash command, site card link.

**P3 — Trust and community (later).** Reports and moderation queue, reviews, verified publishers, organizations, private skills, signing, auto-update opt-in.

Gate P1 and later behind `skill_marketplace` in `packages/schema/src/config/flag.ts`, read with `Flag.enabled("skill_marketplace")`. P0 can ship unflagged because it only reads a URL the user typed.

## 13. Open questions

1. **Registry host.** Hub on `hub.orbt.dev`, or a separate `skills.orbt.dev` deployment of the same code? Same code, different deployment, is the cheap split if moderation or CDN needs diverge.
2. **Anonymous installs.** Counting without an account is recommended. Is a public install count acceptable, or should it be rounded or hidden below a threshold?
3. **Auto-update.** Off by default is recommended. Is an opt-in per skill enough, or do you want a global "keep my skills current" switch?
4. **Executables.** Allow skills that ship scripts at all in P1, or start text-only and add scripts once the warning UI exists?
5. **Moderation owner.** Who reviews reports and publishes takedowns? This decides whether P1 needs an admin UI or only a SQL prompt.
6. **Paid skills.** Out of scope now, but it changes the storage and entitlement design, so decide before P2 whether it is ever planned.
7. **Namespace.** `@handle/slug` is recommended because Hub already uses it. A global flat namespace (`orbt-kit`) reads better in commands but needs name squatting rules.
