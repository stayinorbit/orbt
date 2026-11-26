# Releasing

How to ship a desktop update and deploy the site.

## One-time setup

Fill these in before a release. Never commit `.env`.

`packages/desktop/.env`:

```bash
OPENCODE_CHANNEL=prod
OPENCODE_UPDATE_URL=https://<your-host>/update/api
```

`services/site/.env`:

```bash
VITE_SITE_URL=https://<your-domain>
VITE_UPDATE_API_URL=https://<your-host>/update/api
SITE_HOST=<your-domain>
CLOUDFLARE_ACCOUNT_ID=<your-account-id>
```

## Ship a desktop update

### 1. Bump the version

Edit `packages/desktop/package.json` and raise `version`. The installed app compares this number
to the feed.

### 2. Build

From the repository root:

```bash
# The CLI the desktop app bundles.
bun --cwd packages/cli build

# The desktop app (prod needs the CLI from step 1).
bun --cwd packages/desktop build

# The installer.
bun --cwd packages/desktop pack
```

Output is in `dist/desktop/`.

### 3. Sign and notarize

- Windows: sign the `.exe` with your certificate.
- macOS: sign with Developer ID and notarize.

Do this after `pack`. Test the installer on clean machines.

### 4. Upload

Put the installer **and** the update metadata file electron-builder writes next to it on your
host. The layout is:

```
<base>/latest/desktop/opencode/orbt-desktop-win-x64.exe
<base>/latest/desktop/opencode/orbt-desktop-mac-arm64.dmg
<base>/latest/desktop/opencode/orbt-desktop-linux-amd64.deb
<base>/latest/desktop/opencode/latest.yml
```

The metadata file is what `electron-updater` reads. On macOS and Linux electron-builder writes
`latest-mac.yml` and `latest-linux.yml`. Upload whichever files it produced.

### 5. Test the update

1. Install the **old** version.
2. Upload the new version and its metadata.
3. Open the old app and check for updates.
4. Confirm it downloads, restarts, and shows the new version.

## How the update works

- The installed app reads its feed from `OPENCODE_UPDATE_URL` (written at pack time).
- It downloads the new installer and replaces the **installed app**.
- It never touches your source folder or git repo.
- Dev builds never check for updates.

## Deploy the site

```bash
bun --cwd services/site build --mode production
bun --cwd services/site deploy:production
```

Before the first production deploy, check `services/site/cloudflare.config.ts`. Production takes
the root domain only while `productionOwnsRoot` is true.

## Roll back

- **Site:** use the Cloudflare dashboard's deployment history.
- **App:** upload the previous installer and its metadata again, and lower the version in the
  feed if needed. Keep old installers on your host.

## While developing

- Desktop: `OPENCODE_CHANNEL=dev`. No installer host needed. Updates are off.
- Site: `bun run dev:site`. Set `VITE_UPDATE_API_URL` before deploying publicly.
