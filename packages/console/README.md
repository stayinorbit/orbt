# OpenCode Console

The management layer for Orbt, self-hosted, with its own database and data directory. It
records model spend from wherever code runs (desktop, TUI, CLI, agents), then manages
members, credit pools, per-model and per-member spend rules, and usage tokens.

Console does not proxy inference. It is the ledger and the control plane behind
`orbt console sync`, so a workspace sees the same numbers no matter which Orbt surface
produced them.

## Run it

From the repository root:

```sh
bun install
bun run dev:console
```

Then open <http://127.0.0.1:4098>. The first visitor creates the workspace and becomes its
owner. Set `ORBT_CONSOLE_INVITE` to require an invite code for that first step.

The database lives in `~/.orbt-console/console.db`. Money is stored as integer
micro-dollars (`1_000_000` = `$1`), so a sub-cent model call is never rounded away.

### Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `ORBT_CONSOLE_HOST` | `127.0.0.1` | Bind address. Use `0.0.0.0` behind a reverse proxy. |
| `ORBT_CONSOLE_PORT` | `4098` | Port. |
| `ORBT_CONSOLE_BASE` | empty | Path prefix when mounted under another origin, e.g. `/console`. |
| `ORBT_CONSOLE_DATA` | `~/.orbt-console` | Database and secret directory. |
| `ORBT_CONSOLE_SECRET` | generated | Signs the session cookie. A generated value is stored in the data directory. |
| `ORBT_CONSOLE_INVITE` | empty | When set, creating the first workspace requires this code. |

## Create a workspace from the terminal

The server is optional for setup and reporting:

```sh
bun run dev:console:cli -- org create --name "Acme Labs" --handle nik
bun run dev:console:cli -- member add --handle ada --name "Ada"
bun run dev:console:cli -- token create --name workstation
bun run dev:console:cli -- spend --days 30
bun run dev:console:cli -- serve
```

`org create` takes the owner password from `--password`, `ORBT_CONSOLE_PASSWORD`, or an
interactive prompt. Passwords are hashed with argon2id through Bun.

## Connect a client

Create an ingest token in Console under **API tokens**, then run this on any machine that
can reach the Orbt server and the Console:

```sh
orbt console sync --url http://127.0.0.1:4098 --token orbt_c_… --days 30
```

`orbt console sync` resolves the same background server the desktop app, TUI and CLI share,
so one command covers every surface that produced sessions there. It calls the server's
`experimental.session.stats` once per day with tool detail off, sends the per-day,
per-model rows, and prints the balance and any spend rule the batch crossed.

- `--url` defaults to `ORBT_CONSOLE_URL`, then `http://127.0.0.1:4098`.
- `--token` defaults to `ORBT_CONSOLE_TOKEN`.
- `--source` labels the rows, defaulting to `orbt`.
- `--project` narrows the sync to one project. `.` means the current directory's project.
- `--dry-run` prints the rows and total without posting.
- `--server` connects to an explicit Orbt server instead of the background service.

Run it on a schedule (cron, Task Scheduler, a CI job) to keep the ledger current.

### Attribution

A row is attributed to the owner of the ingest token that sent it, not to a handle in the
request body. Give each teammate their own token so member caps and reports stay honest.
The deterministic event id is `sha256(org, source, member, project, day, provider, model,
variant)`, so re-syncing the same day updates a row instead of double counting it.

## API

All API requests use `Authorization: Bearer orbt_c_…`.

### `POST /api/v1/usage`

```json
{
  "source": "orbt",
  "device": "workstation",
  "projectID": "optional",
  "entries": [
    {
      "providerID": "anthropic",
      "modelID": "claude-sonnet-5.5",
      "variant": "high",
      "day": "2026-11-18",
      "calls": 12,
      "input": 3200,
      "output": 900,
      "reasoning": 120,
      "cacheRead": 4000,
      "cacheWrite": 300,
      "cost": 0.0421
    }
  ]
}
```

The response includes `accepted`, `created`, `updated`, `balance`, `spend`, `caps`, and
`blocked` (the crossed rules). Ingesting cost also draws down credit pools and may trigger
auto reload.

### `GET /api/v1/limits`

Returns the workspace, balance, today and 30-day spend, evaluated caps, and `blocked`.

### `GET /api/v1/usage/summary?days=30`

Returns totals, daily spend, top models and top members.

### `GET /api/v1/health`

Returns `{ ok: true, org }`.

## Credits and rules

Credit lots are either `one_time` (never refills) or `recurring` (refills at the start of
each UTC month). Costs are drawn from the oldest lot first. Auto reload adds a one-time lot
when the balance falls under a threshold, at most once an hour.

Spend rules have a scope (`org`, `member`, `model`), a period (`day` or `month`), and a
limit. They are evaluated on every ingest and returned in the sync response.

Enforcement is intentionally honest: Console records what happened and reports which caps a
batch crossed. A request-time hard block belongs in an inference gateway, not in an
after-the-fact ledger.

## Roles

- **Owner** has full control and cannot be removed while they are the last owner.
- **Admin** manages members, credits, rules and tokens.
- **Member** has read-only spend views and an ingest token for their own machines.

## Tests

From this directory:

```sh
bun test
```

The tests use a temporary data directory and exercise the database, credits, rules and the
HTTP surface directly.
