# Orbt Hub

A small, local-first place for developers to share code, writing and research. Part of
the Orbt repo, but a separate server with its own database and its own data directory.

This is **step 3**: projects, posts, research notes, likes, comments, follows, forks and
cloneable version downloads. No search, notifications, DMs, version diffs or git hosting yet.

## Run it

From the repository root:

```sh
bun install
bun run dev:hub
```

Then open <http://127.0.0.1:4097>. Create an account with a handle and a password; the
session lasts seven days. Sessions are signed with `ORBT_HUB_SECRET` and set `HttpOnly`,
`SameSite=Lax` and `Secure` (the last one only when served over HTTPS).

## Run it inside the Orbt site

Hub is a separate server, but the site mounts it at its own origin in development, so the
session cookie and every form post stay same-origin. Start Hub with the mount path:

```sh
bun run dev:hub:site   # ORBT_HUB_BASE=hub
bun run dev:web        # the site, which proxies /hub to 127.0.0.1:4097
```

Then open <http://127.0.0.1:3001/hub>. The site's footer links there while the dev server
runs. `ORBT_HUB_BASE` prefixes every link, form action and redirect Hub emits; leave it
empty to serve Hub at its own root.

## What works

- A light and dark interface that follows the system theme, in the Orbt site's design
  language: neutral greys, mono headings, square corners and hairline borders.
- Register with a handle and password, log in, and log out. Passwords are hashed with
  argon2id through `Bun.password`; the hash is never sent to a page.
- Sessions expire after seven days. Private pages (`/tokens`, editor, publish) are served
  with `cache-control: no-store`, and state-changing form posts must be same-origin
  (`Origin`, falling back to `Referer`). Token clients are identified by their Bearer token.
- Upload a folder as a project. The browser keeps the folder structure.
- Every upload becomes a numbered version: `v1`, `v2`, and so on.
- Browse files per version, preview text and render `README.md` as Markdown.
- Download any single file from a version.
- **Clone** a version without git: the project page shows a `curl … | tar -xz` command and
  offers `/@handle/slug/archive/v1.tar.gz` (or `archive/latest.tar.gz`). The archive is
  streamed from disk, holds one folder named `slug-vN`, and excludes dependencies.
- **Tokens** for the CLI: create one under Tokens and revoke it any time. Only its SHA-256
  hash is stored, so the value is shown once. A token is required to publish from a
  terminal; a handle alone cannot.
- **Fork** someone's project: it copies the latest version into a project under your handle
  and links back to the original, which shows a fork count.
- **Copy link** on a project or post for sharing.
- **Branches**: upload a version onto `main` or a new branch, switch branches on the project
  page, and see every branch head on History.
- **Compare** any two versions on History: added, removed and changed files, with line diffs
  for text files.
- **Merge** one branch into another. Files only one side touched follow that side; files both
  sides changed differently are conflicts you settle file by file on the merge page.
- Publish from a terminal with `bun run login` and `bun run publish` (see below).
- Star a project, and set a project private.
- Write a **post** or a **research note** in Markdown, with code blocks, tags,
  an abstract, authors and an optional linked project.
- Save a post as a **draft**; only you can open it until you publish.
- **Like** and **comment** on posts. Authors can delete their own comments.
- **Follow** people. The Following tab merges their posts and projects into one feed.
- Slugs are unique per handle across projects and posts, so `/@handle/slug` is unambiguous.
- Public pages: `/`, `/?tab=following`, `/new`, `/@handle`, `/@handle/slug`,
  `/@handle/slug/v/2`.
- Small read API: `/api/v1/hub/health`, `/api/v1/hub/projects` (projects and posts),
  `/api/v1/hub/projects/@handle/slug`.

## Publish from a terminal

Sign in once, which stores a token in `packages/hub/.orbt-hub-token` (gitignored):

```sh
bun run login --handle nik --hub http://127.0.0.1:4097/hub
```

The password is read from `ORBT_HUB_PASSWORD` or typed at a prompt, so it stays out of
shell history. The same token can be created and revoked at `/tokens`; pass it explicitly
with `--token` or `ORBT_HUB_TOKEN` to skip the file.

Create a new project, then publish new versions to it:

```sh
bun run publish ./my-project --name "My project"     # creates the project
bun run publish ./my-project --project @nik/my-project --branch main
```

`--project @handle/slug` adds a numbered version to an existing project on the chosen
branch, so it never creates duplicates. It updates that branch's head and records the
parent version, which is what History, Compare and Merge read. Without `--project` the
upload always creates a new project. Pass `--message`, `--description` or `--private` as
needed. `node_modules`, `.git`, `dist`, `build`, `coverage`, `.next`, `target`, `.env`
files and similar are skipped, so a folder can be published without cleaning it first. A
missing, revoked or wrong token prints the 401 and exits non-zero.

## Not built yet

Search, notifications, DMs, nested comment threads, badges, PDF export, text-level merge
inside a file (merges are per file), git protocol hosting (a clone is a snapshot, not a
repository), reports and admin tools, a TUI screen and the `orbt_hub` flag.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `ORBT_HUB_BASE` | empty | Path prefix when mounted under another origin, such as `/hub` |
| `ORBT_HUB_HOST` | `127.0.0.1` | Bind address |
| `ORBT_HUB_PORT` | `4097` | Port |
| `ORBT_HUB_DATA` | `~/.orbt-hub` | Database and blob storage |
| `ORBT_HUB_INVITE` | empty | When set, registering needs this code |
| `ORBT_HUB_CLAIM` | off | `1` allows `/claim`, which sets a first password for a handle created before passwords existed. Anyone who can reach the Hub can claim a password-less handle, so use it only on a loopback bind and turn it off afterwards |
| `ORBT_HUB_SECRET` | generated | Signs the session cookie; stored in the data directory |

If you do not set `ORBT_HUB_SECRET`, Hub generates a random one on first start and
keeps it in `<data>/secret`, so sessions survive restarts without a shared default.

## Data

```
~/.orbt-hub/
  hub.db          SQLite database (users, tokens, projects, versions, branches,
                  files, stars, posts, likes, comments, follows)
  blobs/ab/cd/…   file contents, named by SHA-256
  tmp/            staging for writes
  secret          cookie signing key, generated on first start
```

Files are stored once by content hash, so uploading the same version twice adds no
new blobs. The schema lives in `src/db.ts` and uses plain SQL through `bun:sqlite`.

## Limits and rate limits

Uploads: 400 files, 2 MB per file, 20 MB per version. Paths are normalised; absolute
paths, `..`, control characters and Windows device names are rejected.

Dependencies and build output (`node_modules`, `.git`, `dist`, `build`, `.next`, `target`,
`coverage`, virtual environments) and dotenv files are dropped from uploads, forks and
clone archives; `.env.example` is kept.

In memory, per user or address: posts 10/hour, comments 30/10 minutes, likes and
follows 120/minute, uploads 20/hour, logins 20/10 minutes, signups 5/hour, API logins
10/10 minutes. Limits reset when the server restarts. Coverage: `bun test` in this
package runs unit tests plus HTTP-level tests through the exported `route(req)` handler.

## Notes

- Uploaded files are never executed, and downloads are always served as
  `application/octet-stream` with `attachment`.
- Markdown rendering escapes the source before adding tags, so post bodies cannot
  inject HTML.
- Blobs are reference-counted but nothing collects unreferenced ones yet. Deleting a
  project will leak disk until a collector is added.
- Secrets in uploads are not scanned. Do not publish a folder containing `.env`.
