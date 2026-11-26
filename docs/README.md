# Orbt docs (for you)

Plain notes for running this fork. Start with `UPDATING.md`.

- [UPDATING.md](UPDATING.md) — save your work, push it, and pull updates safely.
- [RELEASING.md](RELEASING.md) — build installers, ship an app update, deploy the site.
- [../LAUNCH.md](../LAUNCH.md) — the launch checklist.

## The short version

- Your source code lives in this folder. Git tracks it.
- The app updater only replaces the **installed app**. It never touches this folder.
- `origin` is the upstream opencode repo. Do not push there.
- Push your work to **your own private repo** (setup in `UPDATING.md`).
- To ship a new app version, see `RELEASING.md`.
