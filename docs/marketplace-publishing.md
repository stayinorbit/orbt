# Publishing plugins and skills

The Marketplace is a list of two things:

- **Skills**: folders a model reads (`SKILL.md` plus any references and scripts).
- **Plugins**: npm packages that run code in the server, the desktop main process, the app
  window, or the TUI.

The registry is not a separate service. The site in `services/site` owns two committed
files, and the app reads the published copies:

| What | Registry file | Published at | App reads |
| --- | --- | --- | --- |
| Plugins | `services/site/data/plugins.json` | `/plugins.json` | `fetchCatalog` |
| Skills | `services/site/data/skills.json` | `/skills.json` | `fetchSkills` |

A listing appears in the app only after it is on the site. In development the app talks to
`http://localhost:3001`; a release build talks to `https://orbt.dev`. Set
`VITE_ORBT_SITE_URL` to point a build somewhere else.

## Publish a skill

### 1. Write the skill

A skill is a folder named after its id with a `SKILL.md`:

```text
my-skill/
  SKILL.md
  references/
    notes.md
  scripts/
    run.mjs
```

`SKILL.md` starts with front matter. `name` and `description` are what the model and the
Marketplace show; the folder name is the id.

```markdown
---
name: My Skill
description: One line saying when the model should use this.
---

# My Skill

Instructions, examples, and the paths of the files beside this one.
```

Paths inside a skill are relative to its folder. Scripts in `scripts/` run only when the
model chooses to run them, but they run with your machine's permissions: review what a
skill you install does before you use it.

### 2. Try it locally

Put the folder in Orbt's own skills folder:

- Every project: `<config>/skills/my-skill/SKILL.md`. The Marketplace's Publish view shows
  the exact path on your machine; it is `~/.config/orbt/skills` on a default install.
- One project: `.orbt/skills/my-skill/SKILL.md`.

Orbt reads `orbt`, `.orbt`, and its own config folder. It never reads OpenCode's skill or
config folders, so both apps can be installed side by side.

### 3. Publish it in the registry

1. Add the bundle under `services/site/public/skills/my-skill/`. It holds an `index.json`
   and one folder per skill it ships:

   ```text
   public/skills/my-skill/
     index.json
     my-skill/
       SKILL.md
       references/notes.md
       scripts/run.mjs
   ```

   `index.json` names the version and every file to download:

   ```json
   {
     "skills": [
       {
         "name": "my-skill",
         "version": "1.0.0",
         "files": ["SKILL.md", "references/notes.md", "scripts/run.mjs"]
       }
     ]
   }
   ```

   Only list files inside the folder. An install refuses paths that escape it or that
   point at another origin.

2. Add a listing to `services/site/data/skills.json`:

   ```json
   {
     "id": "my-skill",
     "name": "My Skill",
     "summary": "One line under the name.",
     "description": "The detail copy, up to 4000 characters.",
     "version": "1.0.0",
     "publisher": "Your name",
     "categories": ["developer-tools"],
     "source": "/skills/my-skill/"
   }
   ```

   `id` and `source` are checked by `src/skills/registry.ts`: lowercase letters, digits and
   hyphens, and a site path such as `/skills/my-skill/`.

3. Run the site tests, then open a pull request:

   ```sh
   cd services/site
   bun test test/skills.test.ts
   ```

   The test fails when a listing has no `index.json`, when its folder is missing a file,
   or when two listings share an id.

## Publish a plugin

Plugins are npm packages. The Marketplace stores an index, not the package: an install
pins the published version and runs the bundled CLI (`orbt plugin add <package>@<version>`).

### 1. Publish the package

Publish to npm first and pick the exact version you want listed. Version ranges are not
supported in a listing; set the version to the release the registry pins.

A plugin package exports the entrypoints it uses. The details are in
[`docs/plugin-marketplace.md`](./plugin-marketplace.md); the short version is:

```json
{
  "name": "your-plugin",
  "version": "1.0.0",
  "exports": {
    "./server": "./dist/server.js",
    "./gui-experimental": "./dist/gui.js"
  },
  "engines": { "orbt": ">=2.4.0" }
}
```

A plugin runs unsandboxed. Whatever the package does, it does with the user's
permissions, in the server, the desktop main process, and the app window. Declare what it
touches, and expect the listing to be reviewed.

### 2. Add the listing

Either open a pull request against `services/site/data/plugins.json`, or use the
maintainer page at `/plugins/admin`. The page needs the site's `PLUGIN_ADMIN_TOKEN`
secret and writes through `src/plugins/store.ts` (the local file in development, the
GitHub Contents API when `GITHUB_TOKEN` and `PLUGIN_REGISTRY_REPO` are set).

```json
{
  "id": "your-plugin",
  "name": "Your Plugin",
  "summary": "One line under the name.",
  "description": "The detail copy, up to 4000 characters.",
  "package": "your-plugin",
  "version": "1.0.0",
  "publisher": "Your name",
  "categories": ["developer-tools"],
  "homepage": "https://example.com",
  "repository": "https://github.com/you/your-plugin",
  "os": ["macos", "windows", "linux"],
  "permissions": {
    "network": ["api.example.com"],
    "filesystem": false,
    "shell": false
  }
}
```

`id` never changes, even if the package or publisher does. `permissions` is a disclosure,
not a sandbox: the install dialog shows it, and an empty or false value means the plugin
does not declare that access.

### 3. Check it

From `services/site`:

```sh
bun test
```

Then run the site (`bun run dev`, port 3001), open the app, and install the listing from
Extensions → Marketplace. The panel and the page read the same registry, so a listing
works in both.

## Where Orbt keeps its files

Orbt uses its own roots everywhere, so it never reads or writes OpenCode's:

| What | Default location |
| --- | --- |
| Config and skills | `~/.config/orbt` (`<config>/skills` for skills) |
| Data, logs, repos | `~/.local/share/orbt` |
| Cache, pulled skill bundles | `~/.cache/orbt` |
| State | `~/.local/state/orbt` |
| Project config and skills | `.orbt/` in the project |

`XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME` and `XDG_STATE_HOME` move those
roots as usual. A skill pulled from a URL source is cached under
`<cache>/skills/<hash>` and stamped with `.orbt-version`.

## The in-app guide

The Marketplace has a **Publish** button. It repeats this page's steps, shows the exact
skills folder on the current machine with a Reveal action, and links to the maintainer
page. Keep it and this document in sync when the registry layout changes.
