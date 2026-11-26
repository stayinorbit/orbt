# Updating your code

How to save your work, push it to your own repo, and pull upstream fixes without losing your
changes.

## Your branches

| Branch | What it is |
|---|---|
| `launch-ready` | The launch work (site + desktop config). Work here for launch. |
| `hub-ui` | Hub UI work. Your unfinished hub changes are stashed as `hub-ui wip`. |
| `ux-ui-overhaul` | Same commit as `hub-ui`. |
| `dev` / `orbt-rebrand` | Old base, behind upstream. |

`origin` points at the **upstream** opencode repo. Do not push there.

## Save your work

Check what changed:

```bash
git status
```

Commit it:

```bash
git add -A
git commit -m "feat(desktop): short summary"
```

Use a short message. Examples: `fix(tui): ...`, `feat(site): ...`, `docs: ...`.

## Push to your own repo (first time)

Create a **private** repo on GitHub or GitLab, then:

```bash
git remote add mine https://github.com/<you>/<repo>.git
git push -u mine launch-ready
```

From now on, `mine` is your backup and your push target.

## Push later changes

```bash
git add -A
git commit -m "feat(scope): summary"
git push mine launch-ready
```

Push other branches the same way:

```bash
git push mine hub-ui
```

## Get upstream fixes

Do this on a **separate branch**, test it, then merge. Never merge upstream straight into
`launch-ready`.

```bash
git fetch origin
git switch -c upstream-sync
git merge origin/dev
```

This fork is rebranded and far from upstream, so expect conflicts in branding, desktop config and
copy. Resolve them, run `bun run check`, then merge the result:

```bash
git switch launch-ready
git merge upstream-sync
```

If a full merge is too messy, take one fix at a time:

```bash
git fetch origin
git cherry-pick <commit-hash>
```

That copies a single upstream commit onto your branch.

## Undo something

- Keep changes but switch branches: `git stash push -m "wip"`
- Bring them back: `git stash pop`
- Throw away unstaged changes to one file: `git restore <file>`
- Undo the last commit but keep the files: `git reset --soft HEAD~1`

## Safety rules

- Your source folder is never changed by the app updater.
- `.env` files are ignored by git. Never commit them.
- Do not force-push `launch-ready` once you share it.
- Before pushing: `bun run check`.
