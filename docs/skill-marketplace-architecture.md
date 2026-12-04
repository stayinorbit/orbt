# Skill Marketplace Architecture

Status: draft, companion to [Skill Marketplace](./skill-marketplace.md). That document argues what to build and why. This one describes the shape of the system: which processes exist, who talks to whom, what each one owns, where trust changes hands, and how it fails.

## 1. System context

```text
                    writes                         reads
   ┌──────────┐   ┌────────────┐              ┌────────────┐   ┌───────────┐
   │  Author  │──▶│ Orbt CLI   │              │ Orbt CLI   │──▶│  Consumer │
   └──────────┘   │  desktop   │              │  desktop   │   └───────────┘
                  └─────┬──────┘              └─────┬──────┘
                        │                           │
              publish   │                 install   │  (files + config)
                        ▼                           ▼
                 ┌─────────────┐            ┌──────────────┐
                 │  Orbt Hub   │◀───────────│ Local server │
                 │  (registry) │   browse   │  (Location)  │
                 └──────┬──────┘            └──────┬───────┘
                        │                          │ loads at runtime
                        │                          ▼
                        │                   ┌──────────────┐
                        │                   │ Skill state  │
                        │                   └──────┬───────┘
                        │                          │ prompt
                        ▼                          ▼
                 ┌─────────────┐            ┌──────────────┐
                 │   SQLite    │            │     LLM      │
                 │  + blobs    │            └──────────────┘
                 └─────────────┘
```

Four processes matter: the CLI (short-lived), the local server (long-lived, owns skills at runtime), Hub (long-lived, owns publication), and the site (static/CDN, owns marketing and the Hub mount in development). The desktop app is a renderer plus the same local server, and it can also reach Hub directly for read-only social features.

## 2. Two planes, not one

The marketplace looks like one feature but is two systems with different failure budgets.

**Publish plane (write).** Rare, interactive, authenticated, moderated. A human waits for it, so latency is irrelevant and correctness is everything. It runs through Hub, which is the only writer.

**Consumption plane (read).** Frequent, automated, unauthenticated by default. It must work when Hub is slow or down, must be cacheable, and must never half-apply. It runs locally: download to cache, verify, swap, edit config.

Conflating them is the classic mistake. A registry that requires an account to read cannot be mirrored or cached; a registry that trusts the read path to validate content cannot be safe. Keep the write path strict and the read path verifiable.

The runtime plane is a third, separate concern: once a skill is on disk, loading it must not depend on the network at all. Today `ConfigSkillPlugin` already works that way for directory sources; installed skills must join that path, not add a network call to session start.

## 3. Components

### 3.1 Local (the consumer machine)

| Component | Path | Responsibility | Change |
| --- | --- | --- | --- |
| Skill contract | `packages/schema/src/skill.ts` | `Info`, `Source`, `ID` | add optional `Origin` |
| Skill discovery | `packages/core/src/skill/discovery.ts` | `pull(url)` static registry | add `install`/`verify` beside it |
| Config skill plugin | `packages/core/src/config/plugin/skill.ts` | source list, watch, rescan, register | read per-install marker |
| Skill file parser | `packages/core/src/config/plugin/skill-file.ts` | frontmatter, id derivation | none |
| Skill scanner | `packages/core/src/config/plugin/skill-scan.ts` | bounded directory walk | none |
| Skill state | `packages/core/src/skill.ts` | `Info` map, virtual files, permissions | none |
| HTTP surface | `packages/protocol/src/groups/skill.ts` | `GET /api/skill` | none (or one experimental install) |
| CLI commands | `packages/cli/src/commands/commands.ts` | `skill` group | new group |
| CLI handlers | `packages/cli/src/commands/handlers/skill/*.ts` | one file per verb | new |
| Registry client | `packages/cli/src/services/skill-registry.ts` | fetch, verify, lockfile, token | new |
| Desktop panel | `packages/gui-plugins/src/skills/` | browse, installed, detail | new plugin |

The split that matters: **the CLI mutates the machine, the server reads it.** The CLI owns install, update, remove, and the config edit. The server only lists what the loader found. That is why no install endpoint is needed for the terminal flow, and why the desktop flow needs one only because the renderer cannot write files.

### 3.2 Hub (the registry)

| Component | Path | Responsibility | Change |
| --- | --- | --- | --- |
| Router | `packages/hub/src/index.ts` | path dispatch, auth, rate limits | skill routes |
| Schema | `packages/hub/src/db.ts` | SQLite tables and queries | `hub_skill*` tables |
| Views | `packages/hub/src/views.ts` | server-rendered pages | browse, detail, profile tab |
| Storage | `packages/hub/src/storage.ts` | content-addressed blobs | none |
| Path rules | `packages/hub/src/path.ts` | `safePath`, `ignoredPath`, `isText` | none |
| Diff | `packages/hub/src/diff.ts` | version compare | reuse for changelog |
| Publish CLI | `packages/hub/script/publish.ts` | folder upload with token | `kind=skill` |

Hub is deliberately boring: one process, one SQLite file, one blob directory, server-rendered HTML, no client framework. That is an asset. A registry with no SPA has no hydration bugs, no CORS, and no separate deploy for its API.

### 3.3 Supporting services

- `services/site` (Cloudflare Worker) links to the marketplace and, in development, proxies `/hub` to Hub so cookies and form posts stay same-origin.
- `packages/console` is the enterprise/auth surface and already serves remote skill bundles over `/api/v2/skills/<slug>`. It is a separate distribution channel, not the public marketplace; do not merge them.

## 4. What each layer owns

| Data | Owner | Mutability |
| --- | --- | --- |
| Skill files (installed) | the machine, `<data>/skills/<owner>--<slug>/` | replaced only by install/update |
| Install provenance | `skills.lock.json` | CLI only |
| Per-install marker | `<installed>/.orbt-skill.json` | CLI only, travels with the folder |
| Config entry | global or project `orbt.json` | CLI via JSONC edit |
| Loaded skill state | server, in memory | rebuilt on rescan |
| Published versions | Hub SQLite | immutable once written |
| File bytes | Hub blob store, SHA-256 named | never mutated |
| Install counters | Hub SQLite | append-only, deduped |

Two invariants hold the design together:

1. **A published version never changes.** Editing means publishing version N+1. This is already true of `hub_version`, and it is what makes pinning meaningful.
2. **A loaded skill always matches its recorded integrity.** The check happens at load, not only at install, so a file edited by hand or by another tool is caught.

## 5. Control flows

### 5.1 Install

```text
consumer        cli              hub/github         local fs          config
   │             │                   │                 │                │
   │ skill install│                  │                 │                │
   ├────────────▶│                   │                 │                │
   │             │ resolve target    │                 │                │
   │             ├──────────────────▶│ manifest        │                │
   │             │◀──────────────────┤ files+hashes    │                │
   │             │                   │                 │                │
   │  summary    │                   │                 │                │
   │◀────────────┤ name, version, executables?          │                │
   │  confirm    │                   │                 │                │
   ├────────────▶│                   │                 │                │
   │             │ download to cache │                 │                │
   │             ├──────────────────▶│                 │                │
   │             │                   │                 │                │
   │             │ verify hashes ────────────────────▶ │ staging        │
   │             │                   │                 │                │
   │             │ atomic swap ──────────────────────▶ │ installed      │
   │             │ write marker/lock ────────────────▶ │                │
   │             │ add source ───────────────────────────────────────▶  │
   │             │                   │                 │   config.updated
   │             │                   │                 │                │
   │             │                   │        server rescans, skill.updated
   │  installed  │                   │                 │                │
   │◀────────────┤                   │                 │                │
```

Steps 5 through 9 are one critical section. A crash after the swap but before the config edit leaves an installed folder that is simply not loaded; the next `install` repairs it. A crash before the swap leaves a staging directory that the next run deletes. Nothing can leave a half-written skill in place.

### 5.2 Runtime load

```text
server boot
   │
   ├─ ConfigSkillPlugin starts
   │     ├─ read config entries → sources()
   │     │     ├─ <project>/skill, <project>/skills
   │     │     ├─ config.skills paths (incl. installed skill dirs)
   │     │     └─ config.skills URLs → SkillDiscovery.pull
   │     ├─ SkillScan.scan each source (depth ≤ 6)
   │     ├─ SkillFile.parse frontmatter → Skill.Info
   │     └─ ctx.skill.transform(editor.add)
   │
   ├─ watchers on each source dir (100 ms debounce)
   │
   └─ session prompt
         └─ Skill.available(skills, permissions)   // skill.use policy
               └─ Skill.prepare → <skill_content> + up to 10 file names
                     └─ LLM
```

No network in this path except the pre-existing `url` source, which resolves through the cache and only re-fetches when a version marker changes. Installed skills are plain directories, so they inherit the existing watcher, the existing parser, and the existing permission gate with no new machinery.

### 5.3 Publish

```text
author        cli/hub page        hub                      storage
   │              │                │                          │
   │ skill publish│                │                          │
   ├─────────────▶│ validate locally (same rules as server)   │
   │              │ hash files     │                          │
   │              ├───────────────▶│ auth token               │
   │              │                ├─ path safety             │
   │              │                ├─ limits, frontmatter     │
   │              │                ├─ content scan            │
   │              │                ├─ insert version+files ──▶│ blobs
   │              │                ├─ update branch head      │
   │              │                └─ update latest_version   │
   │              │◀───────────────┤ 303 detail URL           │
   │  URL + install command       │                          │
   │◀─────────────┤                │                          │
```

Validation runs twice, locally for fast feedback and on the server for authority. The server copy is the only one that counts; the local copy is a convenience that must not diverge, so both should call the same rules from `packages/hub/src/path.ts` and one shared validator rather than two implementations.

### 5.4 Browse (desktop)

```text
renderer            local server            hub
   │                    │                    │
   │ GET /api/skill     │                    │
   ├───────────────────▶│                    │
   │◀───────────────────┤ installed          │
   │                    │                    │
   │ marketplace list   │                    │
   ├───────────────────▶│ GET /api/v1/hub/skills
   │                    ├───────────────────▶│
   │                    │◀───────────────────┤ cards
   │◀───────────────────┤                    │
```

The renderer does not call Hub for marketplace data. It already calls Hub directly for music and session sharing, so this is a deliberate tightening, not an existing rule: those paths are read-only or post-once, while a marketplace read needs a cache, a rate limit, and a host allowlist that only the server can enforce.

## 6. Trust boundaries

| Boundary | Untrusted side | What crosses | Control |
| --- | --- | --- | --- |
| author → Hub | publisher | files, metadata, frontmatter | auth, path safety, limits, scan, moderation |
| Hub → client | registry | manifest, file bytes | TLS, per-file SHA-256, manifest integrity |
| GitHub → client | any repo | tarball | TLS, ref pinning, hash recorded in lockfile |
| client → config | CLI | config edit | JSONC parse, atomic temp+rename, mode 0600 |
| skill → model | skill author | instructions | explicit install, `autoinvoke` off, `skill.use` policy |
| skill → tools | skill author | scripts a model may run | declared `executables`, normal tool permissions |

The last two rows are the ones that get forgotten. A skill is not sandboxed: its text becomes part of the prompt, and a script it ships runs with whatever permissions the session already has. The architecture can only make that visible and explicit. It cannot make it safe by construction.

## 7. Failure modes

| Failure | Effect | Recovery |
| --- | --- | --- |
| Hub down at install | install fails, nothing changes | retry; nothing written |
| Hub down at boot | installed skills load normally | none needed |
| hash mismatch | install aborts before swap | retry, then report the publisher |
| partial download | staging directory discarded | retry |
| crash mid-install | staging orphan or unconfigured folder | next install cleans and repairs |
| config edit fails | files installed, skill not loaded | `skill list` detects and repairs |
| two installs at once | last writer wins on config | flock on the lockfile, per-skill |
| watcher storm | debounce collapses to one rescan | existing 100 ms debounce |
| disk full | staging write fails, old version intact | atomic swap means no loss |
| version drift | pinned skill stays on its version | `skill update` is explicit |

The important property: every failure leaves the machine either at the old state or at the new state, never in between. That comes from staging plus rename, which the existing `pull` already implements and which `install` should reuse rather than reimplement.

## 8. Concurrency and consistency

- **One writer per machine.** Install/update/remove take an exclusive lock on `<data>/skills/.lock` (`flock`), so a CLI run and a desktop install cannot interleave.
- **One writer per config.** The config edit is read-modify-write under the same lock; `plugin/add.ts` already does the atomic temp+rename part.
- **Eventual read.** The server notices the new directory through its watcher and publishes `skill.updated`. The CLI does not need to talk to the server at all, which keeps it working when the server is stopped.
- **Idempotent.** Re-running install for the same version and integrity is a no-op, which makes retries safe and makes the desktop button forgiving.
- **Hub writes.** SQLite serializes them. Version creation, branch head update, and `latest_version_id` must be one transaction, or a reader can see a head pointing at a version whose files are not yet visible.

## 9. Deployment and scaling

```text
        ┌───────────────┐        ┌────────────────────┐
        │ Cloudflare    │  /hub  │  Hub (Bun)         │
        │ Worker (site) ├───────▶│  SQLite + blobs    │
        └───────────────┘        └─────────┬──────────┘
                                           │
                              ┌────────────┴────────────┐
                              │ static mirror (CDN)     │
                              │ /@o/s/skills/index.json │
                              └─────────────────────────┘
```

- **Hub**: one Bun process, one SQLite file, one disk. Vertical scaling is fine for a long time. The read API and the static mirror are the only parts that need to scale, and both are cacheable.
- **Static mirror**: put it behind a CDN with immutable URLs. That turns the popular read path into a cache hit and makes the registry survive a Hub outage for already-published skills.
- **SQLite**: single writer, WAL. Publish is rare; install counting is the only write-heavy path. Batch install reports or write them to an append-only table and aggregate on read.
- **Blobs**: content-addressed and refcounted, but nothing collects unreferenced blobs yet (Hub README says so). Adding GC is a prerequisite for unpublish, not for launch.
- **Backups**: `hub.db` plus `blobs/` are the entire registry. Snapshot both together; a database restored without its blobs is worse than no backup.

## 10. Observability

- Hub health already answers `/api/v1/hub/health`. Add skill counts, blob bytes, and the age of the oldest uncollected blob.
- Log publish, takedown, and scan failures with the acting user; those are audit events, not debug output.
- Client side: `skill.updated` is the single refresh signal. The desktop panel should not poll.
- Track install success and failure separately. A high failure rate usually means a publisher ships a broken `SKILL.md`, and that is a moderation signal, not a network problem.

## 11. Threat model

| Threat | Vector | Mitigation |
| --- | --- | --- |
| Typosquatting | `@nik/orbt-kit` vs `@nik/orbt-kitt` | verified publishers, exact-match search, publisher shown on install |
| Prompt injection by design | skill text becomes prompt | explicit install, no auto-invoke, provenance in the transcript |
| Malicious scripts | `scripts/*` run by the model | declared `executables`, warning, update diff, normal tool permissions |
| Supply-chain update | publisher swaps content in place | immutable versions, pinned installs, integrity check at load |
| Token theft | CLI token on disk | mode 0600, hashed at rest in Hub, revocable, prefix shown |
| Installer deanonymization | install counters | salted local key, no user id, opt-in public list |
| Malicious upload | oversized, binary, secrets | limits, scan, reject, moderation |
| Registry compromise | Hub itself | content hashes in the lockfile; a tampered file fails verification |

## 12. Extension seams

- **Organizations**: add `hub_org` and `owner_type` on `hub_project`; the `@handle/slug` shape already generalizes to `@org/slug`.
- **Private skills**: `visibility` already exists on projects; the read API just needs auth and the static mirror must refuse private rows.
- **Signing**: the manifest already carries `integrity`; add a detached signature field and verify it with a publisher key from the profile.
- **Ratings and reviews**: `hub_skill.rating_sum/count` are placeholders; reviews reuse `hub_post`-style moderation.
- **Paid skills**: would change the read path from public blobs to entitlement-scoped URLs. Decide before P2 whether it is ever planned, because it changes storage, not just billing.
- **Enterprise distribution**: Console already serves bundles to authenticated workspaces. That channel can reuse the same manifest shape without touching the public registry.

## 13. Decisions in one table

| Decision | Choice | Why |
| --- | --- | --- |
| Registry host | Hub, a project with `kind='skill'` | identity, versions, forks, blobs, profiles already exist |
| Read path | static manifest + content hashes | cacheable, mirrorable, works offline |
| Write path | Hub only, token auth | one writer, one audit trail |
| Install location | `<data>/skills/<owner>--<slug>` | durable, outside project trees, one config entry per skill |
| Provenance | lockfile + per-install marker | CLI owns it, loader stays dumb, folder stays portable |
| Update policy | pinned, explicit | a registry must not change behavior silently |
| Client topology | CLI mutates, server reads | no new install endpoint for the terminal path |
| Desktop reads | through local server | cache, allowlist, and one place to rate limit |
| Trust | visible, not sandboxed | skills are prompts; honesty beats false guarantees |

## 14. What breaks first

In order, honestly:

1. **Moderation.** The first malicious skill that ships will be a policy problem, not a technical one. Reports and unpublish must exist before the first public listing, not after.
2. **Blob garbage collection.** Unpublish and version churn will grow the disk with no reclamation. Cheap to fix, easy to forget.
3. **Install counters as writes.** Every install writing a row will be the first thing to feel slow. Batch or aggregate early.
4. **The `skills` config list.** One entry per skill is explicit but grows without bound, and a user with forty skills has a forty-line config. If that becomes painful, the fix is a `skills.d` directory scanned once, not a different install layout.
5. **Version drift in the docs.** The static mirror and the JSON API must serve the same manifest from the same code path, or they will diverge. One function, two encodings.
