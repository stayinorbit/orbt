import type { Branch, Comment, FileRow, MusicTrack, Post, Project, Token, User, Version } from "./db"
import type { DiffLine, FileChange } from "./diff"

/**
 * Hub can be mounted under a path (the Orbt site proxies it at /hub in development).
 * The server sets this once at startup; every link and form action goes through `u`.
 */
let base = ""

export function setBase(value: string) {
  base = value === "/" ? "" : value.replace(/\/$/, "")
}

function u(path: string): string {
  return `${base}${path}`
}

const mark = `<svg viewBox="0 0 24 24" width="20" height="24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="0.9"><ellipse cx="10.78" cy="13.42" rx="8.9" ry="2.9" transform="rotate(-20 10.78 13.42)"/></g><circle cx="10.78" cy="13.42" r="5.26" fill="currentColor"/><circle cx="16.7" cy="11.3" r="0.9" fill="currentColor"/></svg>`

/**
 * The same neutral scale, type scale and hairlines the Orbt site uses
 * (services/site/src/component/site/site.css), so Hub reads as the same product.
 * Square corners, OpenTUI-style mono headings, Inter-style body, link blue for actions.
 */
const css = `
:root {
  color-scheme: light dark;
  --grey-1: light-dark(#fbfbfb, #0c0c0c);
  --grey-2: light-dark(#ffffff, #161616);
  --grey-3: light-dark(#f5f5f5, #1a1a1a);
  --grey-4: light-dark(#eeeeee, #242424);
  --grey-5: light-dark(#e0e0e0, #2e2e2e);
  --grey-6: light-dark(#d2d2d2, #4b4b4b);
  --grey-7: light-dark(#888888, #6a6a6a);
  --grey-8: light-dark(#6b6b6b, #8f8f8f);
  --grey-9: light-dark(#5c5c5c, #aeaeae);
  --grey-10: light-dark(#3a3a3a, #dbdbdb);
  --grey-11: light-dark(#161616, #fafafa);

  --bg: var(--grey-1);
  --surface: var(--grey-2);
  --surface-2: var(--grey-3);
  --surface-3: var(--grey-4);
  --line: var(--grey-5);
  --line-weak: light-dark(#ececec, #1f1f1f);
  --line-strong: var(--grey-6);
  --text: var(--grey-9);
  --text-strong: var(--grey-11);
  --text-weak: var(--grey-8);
  --text-muted: var(--grey-8);
  --text-faint: var(--grey-7);
  --ink: var(--grey-11);
  --ink-text: light-dark(#ffffff, #0c0c0c);
  --link: light-dark(#2563eb, #60a5fa);
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
  --danger: light-dark(#c62b1c, #fc6a55);
  --danger-bg: light-dark(#fff2f0, #2a0f0b);
  --ok: light-dark(hsl(142, 64%, 34%), hsl(142, 60%, 58%));
  --mono: "OpenTUI Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --sans: "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --fs-micro: 12px;
  --fs-meta: 13px;
  --fs-small: 14px;
  --fs-ui: 15px;
  --fs-body: 15px;
  --fs-read: 16px;
  --fs-title: 17px;
  --fs-lead: 18px;
  --fs-h1: clamp(30px, 26px + 1vw, 42px);
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --page: 1180px;
}

* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--sans);
  font-size: var(--fs-body);
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}
a { color: inherit; text-decoration: none; }
button, input, select, textarea { font: inherit; color: inherit; }
:focus-visible { outline: 1px solid var(--link); outline-offset: 2px; }
h1, h2, h3 { margin: 0; font-family: var(--mono); font-weight: 500; letter-spacing: -0.01em; color: var(--text-strong); }
p { margin: 0; }
code, pre, kbd { font-family: var(--mono); }
ul, dl, dd, dt { margin: 0; padding: 0; }
ul { list-style: none; }
h1 { font-size: var(--fs-h1); line-height: 1.08; letter-spacing: -0.03em; }
h2 { font-size: var(--fs-title); line-height: 1.3; }
h3 { font-size: var(--fs-ui); line-height: 1.4; }

.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden;
  clip-path: inset(50%); white-space: nowrap;
}

/* Shell ------------------------------------------------------------------ */
header.site {
  position: sticky; top: 0; z-index: 20;
  border-bottom: 1px solid var(--line-weak);
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: blur(12px) saturate(1.1);
}
.wrap { width: 100%; max-width: var(--page); margin: 0 auto; padding-inline: 24px; }
.head {
  display: flex; align-items: center; gap: 28px;
  height: 60px;
}
.brand {
  display: inline-flex; align-items: center; gap: 9px;
  color: var(--text-strong); flex: none;
}
.brand .name {
  font-family: var(--mono); font-weight: 700; font-size: var(--fs-small);
  letter-spacing: 0.24em;
}
.brand .product {
  font-family: var(--mono); font-size: var(--fs-small); color: var(--text-faint);
  letter-spacing: 0.02em;
}
.brand:hover .name { color: var(--link); }
nav.main { display: flex; align-items: center; gap: 2px; font-family: var(--mono); font-size: var(--fs-meta); }
nav.main a {
  display: inline-flex; align-items: center; height: 30px; padding: 0 10px;
  color: var(--text-weak); border-bottom: 1px solid transparent;
  transition: color 150ms ease, border-color 150ms ease;
}
nav.main a:hover { color: var(--text-strong); }
nav.main a[aria-current="page"] { color: var(--text-strong); border-bottom-color: var(--text-strong); }
nav.main a.plain:hover { text-decoration: none; }
.head-right { margin-inline-start: auto; display: flex; align-items: center; gap: 10px; }
.who { font-family: var(--mono); font-size: var(--fs-meta); color: var(--text-weak); }
.who:hover { color: var(--text-strong); }
.head-right form { margin: 0; }

main.page { min-height: calc(100vh - 60px - 120px); padding-block: 48px 96px; }
footer.site { border-top: 1px solid var(--line-weak); padding-block: 28px; }
.foot { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; font-family: var(--mono); font-size: var(--fs-micro); color: var(--text-faint); }
.foot .spacer { flex: 1; }
.foot a { color: var(--text-weak); }
.foot a:hover { color: var(--text-strong); }

/* Type and shared pieces ------------------------------------------------ */
.eyebrow {
  font-family: var(--mono); font-size: var(--fs-micro); letter-spacing: 0.14em;
  text-transform: uppercase; color: var(--text-faint);
}
.lead { font-size: var(--fs-lead); line-height: 1.45; color: var(--text-weak); max-width: 34em; text-wrap: pretty; }
.muted { color: var(--text-weak); }
.faint { color: var(--text-faint); }
.meta { font-family: var(--mono); font-size: var(--fs-micro); color: var(--text-faint); }
.row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.between { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.stack { display: grid; gap: 16px; }
.stack-lg { display: grid; gap: 28px; }
.divider { height: 1px; background: var(--line-weak); border: 0; margin: 0; }

a.inline { text-decoration: underline; text-underline-offset: 0.16em; text-decoration-thickness: 1px; }
a.inline:hover { color: var(--link); }

/* Buttons --------------------------------------------------------------- */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  height: 36px; padding: 0 14px;
  border: 1px solid transparent; background: var(--ink); color: var(--ink-text);
  font-family: var(--sans); font-size: var(--fs-small); font-weight: 500;
  cursor: pointer; white-space: nowrap; border-radius: var(--radius-sm);
  box-shadow: 0 1px 2px rgba(0,0,0,0.1);
  transition: all 160ms var(--ease-out);
}
.btn:hover { background: var(--grey-10); transform: translateY(-1px); box-shadow: 0 4px 10px rgba(0,0,0,0.2); }
.btn:active { transform: translateY(0) scale(0.985); }
.btn[disabled] { opacity: 0.5; cursor: default; transform: none; box-shadow: none; }
.btn.secondary { background: var(--surface); border-color: var(--line); color: var(--text-strong); }
.btn.secondary:hover { background: var(--surface-2); border-color: var(--line-strong); }
.btn.quiet { background: transparent; color: var(--text-weak); padding: 0 8px; height: 30px; box-shadow: none; }
.btn.quiet:hover { background: var(--surface-2); color: var(--text-strong); transform: none; }
.btn.link { background: transparent; color: var(--link); padding: 0; height: auto; box-shadow: none; }
.btn.link:hover { text-decoration: underline; transform: none; }
.btn.small { height: 30px; padding: 0 10px; font-size: var(--fs-meta); border-radius: 5px; }

/* Pills and chips ------------------------------------------------------- */
.pill {
  display: inline-flex; align-items: center; gap: 6px;
  height: 26px; padding: 0 11px;
  border: 1px solid var(--line); border-radius: 999px;
  font-family: var(--mono); font-size: 11.5px; color: var(--text-weak);
  background: var(--surface);
  white-space: nowrap;
  transition: all 150ms ease;
}
.pill:hover { border-color: var(--line-strong); color: var(--text-strong); background: var(--surface-2); }
.pill[data-active] { border-color: var(--link); background: color-mix(in srgb, var(--link) 12%, var(--surface)); color: var(--text-strong); font-weight: 500; }
.pill.tag { border-style: dashed; }
.chip {
  display: inline-flex; align-items: center; height: 22px; padding: 0 8px;
  border: 1px solid var(--line); border-radius: 5px; font-family: var(--mono); font-size: 10.5px;
  letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-weak); background: var(--surface-2);
}
.chip[data-kind="research"] { border-color: var(--link); color: var(--link); }
.chip[data-kind="project"] { color: var(--text-strong); }
.chip[data-kind="draft"] { border-style: dashed; }
.chip[data-kind="lofi"], .chip[data-kind="synthwave"], .chip[data-kind="ambient"], .chip[data-kind="chillhop"] {
  border-color: color-mix(in srgb, var(--link) 50%, var(--line));
  color: var(--link);
}

/* Home ------------------------------------------------------------------ */
.hero { display: grid; gap: 18px; padding-block: 8px 40px; }
.hero h1 { max-width: 16em; }
.hero .actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 6px; }
.stats { display: flex; gap: 40px; flex-wrap: wrap; padding-block: 22px; border-block: 1px solid var(--line-weak); margin-bottom: 34px; }
.stats div { display: grid; gap: 2px; }
.stats dt { font-family: var(--mono); font-size: var(--fs-micro); color: var(--text-faint); letter-spacing: 0.08em; text-transform: uppercase; }
.stats dd { font-family: var(--mono); font-size: 22px; color: var(--text-strong); }
.feed-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; flex-wrap: wrap; }
.tabs { display: flex; gap: 18px; font-family: var(--mono); font-size: var(--fs-meta); }
.tabs a { color: var(--text-faint); padding-block: 6px; border-bottom: 1px solid transparent; }
.tabs a:hover { color: var(--text-strong); }
.tabs a[aria-current="page"] { color: var(--text-strong); border-bottom-color: var(--text-strong); }

.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }
.card {
  display: flex; flex-direction: column; gap: 10px;
  padding: 18px; background: var(--surface);
  border: 1px solid var(--line-weak); border-radius: var(--radius-md);
  box-shadow: 0 4px 16px -2px rgba(0,0,0,0.18);
  transition: all 180ms ease;
}
.card:hover { border-color: var(--line-strong); background: var(--surface-2); text-decoration: none; transform: translateY(-2px); box-shadow: 0 10px 28px -4px rgba(0,0,0,0.32); }
.card .top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.card h3 { font-size: var(--fs-title); color: var(--text-strong); }
.card .body {
  color: var(--text-weak); font-size: var(--fs-small); line-height: 1.55;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  min-height: 2.9em;
}
.card .foot { display: flex; align-items: center; gap: 8px; margin-top: 2px; font-family: var(--mono); font-size: var(--fs-micro); color: var(--text-faint); }
.card .tags { display: flex; gap: 6px; flex-wrap: wrap; }

/* Project --------------------------------------------------------------- */
.crumbs { display: flex; align-items: center; gap: 8px; font-family: var(--mono); font-size: var(--fs-meta); color: var(--text-faint); margin-bottom: 18px; }
.crumbs a { color: var(--text-weak); }
.crumbs a:hover { color: var(--text-strong); }
.project-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 28px; flex-wrap: wrap; padding-bottom: 26px; }
.project-head .title { display: grid; gap: 10px; max-width: 46em; }
.project-head h1 { font-size: clamp(26px, 22px + 0.8vw, 34px); }
.project-head .desc { font-size: var(--fs-read); color: var(--text-weak); }
.project-head .attrs { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; font-family: var(--mono); font-size: var(--fs-micro); color: var(--text-faint); }
.project-head .actions { display: flex; align-items: center; gap: 8px; }
.project-head .actions form { margin: 0; }

.versions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-block: 16px; border-block: 1px solid var(--line-weak); margin-bottom: 24px; }
.versions .label { font-family: var(--mono); font-size: var(--fs-micro); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-faint); margin-inline-end: 4px; }
.versions .message { margin-inline-start: auto; font-family: var(--mono); font-size: var(--fs-micro); color: var(--text-faint); }

.project-body { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 20px; align-items: start; }
.get-code { margin-bottom: 20px; }
.rows { border: 1px solid var(--line); background: var(--surface); }
.rows .row {
  display: grid; grid-template-columns: minmax(48px, max-content) minmax(0, 1.6fr) minmax(80px, max-content) minmax(90px, max-content) 100px;
  gap: 12px; align-items: center; padding: 10px 14px; border-bottom: 1px solid var(--line-weak);
  font-size: var(--fs-small); color: var(--text-weak);
}
@media (max-width: 760px) {
  .rows .row { grid-template-columns: minmax(0, 1fr); gap: 4px; }
}
.rows .row:last-child { border-bottom: 0; }
.rows .row > span:first-child { font-family: var(--mono); color: var(--text-strong); }
.diff { border: 1px solid var(--line); background: var(--surface); overflow-x: auto; }
.diff div {
  display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 4px; padding: 0 12px;
  font-family: var(--mono); font-size: 12px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere;
}
.diff .same { color: var(--text-weak); }
.diff .add { background: color-mix(in srgb, light-dark(#0a7d33, #3fb950) 14%, transparent); color: var(--text-strong); }
.diff .remove { background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--text-strong); }
.branch-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 14px 0 20px; }
.token-secret { display: flex; gap: 8px; align-items: stretch; margin-top: 12px; }
.token-secret code { flex: 1; padding: 10px 12px; border: 1px solid var(--line); background: var(--surface-2); font-size: var(--fs-micro); overflow-wrap: anywhere; }
.stack { display: grid; gap: 20px; margin-top: 24px; }
.cmd { display: flex; align-items: stretch; gap: 8px; flex-wrap: wrap; margin: 10px 0 12px; }
.cmd code {
  flex: 1 1 320px; min-width: 0; padding: 10px 12px; border: 1px solid var(--line);
  background: var(--surface-2); font-family: var(--mono); font-size: var(--fs-micro);
  color: var(--text-weak); white-space: pre-wrap; overflow-wrap: anywhere;
}
.panel { background: var(--surface); border: 1px solid var(--line-weak); }
.panel-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--line-weak); }
.panel-head h2 { font-size: var(--fs-meta); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-faint); font-family: var(--mono); }
.panel-body { padding: 16px; }
.files { position: sticky; top: 76px; max-height: calc(100vh - 120px); display: flex; flex-direction: column; }
.files .list { overflow: auto; padding: 6px; }
.file-row {
  display: flex; align-items: center; gap: 10px;
  padding: 7px 10px; font-family: var(--mono); font-size: var(--fs-meta); color: var(--text-weak);
}
.file-row .path { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-row .size { margin-inline-start: auto; color: var(--text-faint); font-size: 11px; flex: none; }
.file-row:hover { background: var(--surface-2); color: var(--text-strong); }
.file-row[aria-current="true"] { background: var(--surface-3); color: var(--text-strong); }
.file-row .ext {
  flex: none; width: 26px; height: 18px; display: grid; place-items: center;
  font-size: 9px; letter-spacing: 0.04em; text-transform: uppercase;
  border: 1px solid var(--line); color: var(--text-faint);
}
.preview { min-width: 0; }
.preview .path { font-family: var(--mono); font-size: var(--fs-meta); color: var(--text-strong); }
pre.code {
  margin: 0; padding: 18px; overflow: auto; max-height: 70vh;
  background: var(--surface-2); border-top: 1px solid var(--line-weak);
  font-size: 13px; line-height: 1.65; color: var(--text-strong); tab-size: 2;
}
.note { padding: 20px; color: var(--text-weak); font-size: var(--fs-small); }

/* Post ------------------------------------------------------------------ */
.post-head { display: grid; gap: 14px; padding-bottom: 26px; border-bottom: 1px solid var(--line-weak); margin-bottom: 30px; }
.post-head h1 { font-size: clamp(28px, 24px + 1vw, 40px); max-width: 20em; }
.post-head .byline { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-family: var(--mono); font-size: var(--fs-meta); color: var(--text-faint); }
.post-head .byline a { color: var(--text-strong); }
.post-layout { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 44px; align-items: start; }
.rail { display: grid; gap: 14px; position: sticky; top: 84px; }
.rail .panel-body { display: grid; gap: 12px; }
.rail .kv { display: grid; gap: 4px; }
.rail .k { font-family: var(--mono); font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-faint); }
.rail .v { font-size: var(--fs-small); color: var(--text-weak); }
.rail .v a { color: var(--text-strong); }
.abstract { border-inline-start: 2px solid var(--line); padding-inline-start: 18px; display: grid; gap: 8px; margin-bottom: 26px; }
.abstract p { color: var(--text-weak); font-size: var(--fs-read); }
.cite summary { cursor: pointer; font-family: var(--mono); font-size: var(--fs-micro); color: var(--text-weak); }
.cite summary:hover { color: var(--text-strong); }
.cite pre { margin-top: 10px; padding: 12px; background: var(--surface-2); border: 1px solid var(--line-weak); overflow: auto; font-size: 11.5px; line-height: 1.5; }
.actions-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 30px; padding-top: 22px; border-top: 1px solid var(--line-weak); }
.actions-bar form { margin: 0; }

/* Markdown -------------------------------------------------------------- */
.markdown { max-width: 68ch; color: var(--text); font-size: var(--fs-read); line-height: 1.72; }
.markdown > * + * { margin-top: 1.05em; }
.markdown h1 { font-size: 1.65em; margin-top: 1.19em; }
.markdown h2 { font-size: 1.32em; margin-top: 1.4em; }
.markdown h3 { font-size: 1.12em; margin-top: 1.4em; }
.markdown ul { padding-inline-start: 1.4em; list-style: disc; }
.markdown li + li { margin-top: 0.35em; }
.markdown a { text-decoration: underline; text-underline-offset: 0.16em; }
.markdown a:hover { color: var(--link); }
.markdown code { background: var(--surface-2); border: 1px solid var(--line-weak); padding: 0.1em 0.35em; font-size: 0.88em; }
.markdown pre { background: var(--surface-2); border: 1px solid var(--line-weak); padding: 16px; overflow: auto; }
.markdown pre code { background: none; border: 0; padding: 0; font-size: 0.82em; }
.markdown blockquote { border-inline-start: 2px solid var(--line); padding-inline-start: 16px; color: var(--text-weak); }
.markdown hr { border: 0; border-top: 1px solid var(--line-weak); margin-block: 2em; }

/* Profile --------------------------------------------------------------- */
.profile-wrap { display: grid; gap: 48px; }
.profile-hero {
  display: flex; align-items: flex-start; gap: 28px;
  padding: 36px; background: var(--surface); border: 1px solid var(--line-weak);
  border-radius: var(--radius-lg); flex-wrap: wrap;
  box-shadow: 0 4px 24px -4px rgba(0,0,0,0.22);
}
.profile-head { display: flex; align-items: flex-start; gap: 20px; padding-bottom: 28px; border-bottom: 1px solid var(--line-weak); margin-bottom: 32px; flex-wrap: wrap; }
.avatar {
  flex: none; width: 72px; height: 72px; border-radius: 50%;
  display: grid; place-items: center;
  border: 2px solid var(--line-strong);
  background: linear-gradient(135deg, var(--surface-3) 0%, var(--surface-2) 100%);
  color: var(--text-strong);
  font-family: var(--mono); font-size: 28px; font-weight: 700;
  box-shadow: 0 2px 10px rgba(0,0,0,0.3);
  letter-spacing: -0.02em;
}
.avatar-lg {
  flex: none; width: 88px; height: 88px; border-radius: 50%;
  display: grid; place-items: center;
  background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%);
  border: 2px solid var(--line-strong);
  color: var(--text-strong); font-family: var(--mono);
  font-size: 36px; font-weight: 700;
  box-shadow: 0 4px 16px rgba(0,0,0,0.4);
}
.profile-info { flex: 1; min-width: 0; display: grid; gap: 10px; }
.profile-handle { font-family: var(--mono); font-size: 24px; font-weight: 700; color: var(--text-strong); letter-spacing: -0.02em; }
.profile-name { font-size: var(--fs-small); color: var(--text-weak); margin-top: -4px; }
.profile-bio { color: var(--text-weak); font-size: var(--fs-read); line-height: 1.6; max-width: 46em; }
.profile-meta { display: flex; align-items: center; gap: 6px; font-family: var(--mono); font-size: var(--fs-micro); color: var(--text-faint); flex-wrap: wrap; }
.profile-meta .dot { color: var(--line-strong); }
.profile-stats-row {
  display: flex; gap: 0; border: 1px solid var(--line-weak);
  border-radius: var(--radius-md); overflow: hidden; width: fit-content; margin-top: 4px;
}
.stat-box {
  padding: 10px 20px; display: grid; gap: 2px; text-align: center;
  background: var(--surface-2); border-right: 1px solid var(--line-weak);
  transition: background 150ms ease;
}
.stat-box:last-child { border-right: 0; }
.stat-box:hover { background: var(--surface-3); }
.stat-box dt { font-family: var(--mono); font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-faint); }
.stat-box dd { font-family: var(--mono); font-size: 18px; font-weight: 700; color: var(--text-strong); }
.profile-actions { display: flex; flex-direction: column; gap: 8px; align-items: flex-end; justify-content: flex-start; flex-shrink: 0; }
.profile-actions form { margin: 0; }
.profile-head .who { display: grid; gap: 6px; }
.profile-head h1 { font-size: 28px; }
.profile-head .bio { color: var(--text-weak); font-size: var(--fs-small); max-width: 44em; }
.profile-head .stats { border: 0; padding: 0; margin: 4px 0 0; gap: 24px; }
.profile-head .stats dd { font-size: var(--fs-small); color: var(--text-strong); }
.profile-head .actions { margin-inline-start: auto; display: flex; gap: 8px; align-items: center; }
.profile-head .actions form { margin: 0; }
.section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 34px 0 14px; }
.section-head h2 { font-size: var(--fs-title); font-family: var(--mono); letter-spacing: -0.01em; }
.section-head .count {
  font-family: var(--mono); font-size: var(--fs-micro); color: var(--text-faint);
  background: var(--surface-2); border: 1px solid var(--line-weak);
  padding: 2px 8px; border-radius: 999px;
}

/* Empty and notices ----------------------------------------------------- */
.empty {
  display: grid; justify-items: start; gap: 12px;
  padding: 48px 28px; border: 1px dashed var(--line);
  border-radius: var(--radius-md);
  background: var(--surface); color: var(--text-weak); font-size: var(--fs-small);
}
.empty h2 { font-size: var(--fs-title); color: var(--text-strong); }
.notice {
  padding: 14px 16px; border: 1px solid var(--line);
  border-inline-start: 3px solid var(--danger);
  background: var(--danger-bg); color: var(--text-strong);
  font-size: var(--fs-small); border-radius: var(--radius-sm);
}
.notice.info { border-inline-start-color: var(--link); background: color-mix(in srgb, var(--link) 8%, var(--surface)); color: var(--text-weak); }

/* Forms ----------------------------------------------------------------- */
.form-layout { display: grid; grid-template-columns: minmax(0, 680px) 260px; gap: 40px; align-items: start; }
.form { display: grid; gap: 18px; }
.field { display: grid; gap: 6px; }
.field > label { font-family: var(--mono); font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-faint); }
.field .hint { font-size: var(--fs-micro); color: var(--text-faint); }
input[type="text"], input[type="password"], input[type="email"], select, textarea {
  width: 100%; padding: 9px 12px; min-height: 38px;
  background: var(--surface); color: var(--text-strong);
  border: 1px solid var(--line); border-radius: var(--radius-sm);
  font-size: var(--fs-small);
  box-shadow: 0 1px 2px rgba(0,0,0,0.06);
  transition: border-color 150ms ease, box-shadow 150ms ease;
}
input:focus, select:focus, textarea:focus { outline: none; border-color: var(--link); box-shadow: 0 0 0 3px color-mix(in srgb, var(--link) 20%, transparent); }
input::placeholder, textarea::placeholder { color: var(--text-faint); }
textarea { font-family: var(--mono); font-size: 13px; line-height: 1.65; min-height: 220px; resize: vertical; }
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.help { display: grid; gap: 14px; font-size: var(--fs-small); color: var(--text-weak); }
.help h2 { font-size: var(--fs-meta); font-family: var(--mono); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-faint); }
.help ul { display: grid; gap: 6px; }
.help kbd { border: 1px solid var(--line); padding: 0 4px; font-size: 11px; color: var(--text-strong); border-radius: 4px; }
.drop {
  display: grid; gap: 4px; padding: 26px; text-align: center; cursor: pointer;
  background: var(--surface); border: 1px dashed var(--line); border-radius: var(--radius-md);
  transition: all 150ms ease;
}
.drop:hover { border-color: var(--link); background: var(--surface-2); }
.drop input { display: none; }
.drop strong { color: var(--text-strong); font-weight: 500; }
.form-foot { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; padding-top: 4px; }
.form-foot .meta { font-family: var(--mono); }

/* Auth ------------------------------------------------------------------ */
.auth-page {
  min-height: calc(100vh - 60px);
  display: grid; place-items: center;
  padding: 48px 24px;
  background: radial-gradient(ellipse 80% 60% at 50% -10%, color-mix(in srgb, var(--link) 12%, transparent), transparent);
}
.auth-card {
  width: 100%; max-width: 440px;
  background: var(--surface); border: 1px solid var(--line-weak);
  border-radius: var(--radius-lg);
  padding: 36px 32px;
  box-shadow: 0 8px 40px -8px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.03);
  display: grid; gap: 0;
}
.auth-logo {
  display: flex; align-items: center; gap: 10px;
  color: var(--text-strong); margin-bottom: 28px;
}
.auth-logo-mark {
  width: 36px; height: 36px; border-radius: 10px;
  background: var(--ink); color: var(--ink-text);
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 8px rgba(0,0,0,0.3);
}
.auth-logo-text { display: grid; gap: 0; }
.auth-logo-name { font-family: var(--mono); font-size: 13px; font-weight: 700; letter-spacing: 0.18em; color: var(--text-strong); line-height: 1; }
.auth-logo-sub { font-family: var(--mono); font-size: 11px; color: var(--text-faint); letter-spacing: 0.06em; line-height: 1; margin-top: 2px; }
.auth-heading { font-size: 22px; font-weight: 600; color: var(--text-strong); letter-spacing: -0.02em; margin-bottom: 6px; }
.auth-subtext { font-size: var(--fs-small); color: var(--text-weak); margin-bottom: 28px; line-height: 1.55; }
.auth-subtext a { color: var(--link); }
.auth-subtext a:hover { text-decoration: underline; }
.auth-form { display: grid; gap: 16px; }
.auth-field { display: grid; gap: 7px; }
.auth-label { font-family: var(--mono); font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-faint); }
.auth-input {
  width: 100%; padding: 10px 13px; min-height: 42px;
  background: var(--surface-2); color: var(--text-strong);
  border: 1px solid var(--line); border-radius: var(--radius-sm);
  font-size: var(--fs-small); font-family: inherit;
  box-shadow: inset 0 1px 3px rgba(0,0,0,0.12);
  transition: border-color 160ms ease, box-shadow 160ms ease;
}
.auth-input:focus { outline: none; border-color: var(--link); box-shadow: 0 0 0 3px color-mix(in srgb, var(--link) 22%, transparent), inset 0 1px 3px rgba(0,0,0,0.08); }
.auth-input::placeholder { color: var(--text-faint); }
.auth-hint { font-size: 12px; color: var(--text-faint); line-height: 1.4; }
.auth-submit {
  width: 100%; height: 44px; border-radius: var(--radius-sm);
  background: var(--ink); color: var(--ink-text);
  border: 1px solid transparent; font-size: var(--fs-small); font-weight: 600;
  cursor: pointer; letter-spacing: 0.01em; margin-top: 6px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.3), 0 4px 12px rgba(0,0,0,0.15);
  transition: all 160ms var(--ease-out);
}
.auth-submit:hover { opacity: 0.88; transform: translateY(-1px); box-shadow: 0 4px 16px rgba(0,0,0,0.35); }
.auth-submit:active { transform: translateY(0); opacity: 1; }
.auth-divider { height: 1px; background: var(--line-weak); margin: 24px 0; }
.auth-error {
  padding: 12px 14px; border-radius: var(--radius-sm);
  border: 1px solid color-mix(in srgb, var(--danger) 40%, var(--line));
  background: var(--danger-bg); color: var(--danger);
  font-size: var(--fs-small); display: flex; align-items: center; gap: 8px;
}
/* legacy compat */
.auth { display: grid; place-items: center; padding-block: 40px 20px; }
.auth .card { width: 100%; max-width: 420px; padding: 28px; gap: 18px; border-radius: var(--radius-lg); }
.auth .mark { display: flex; align-items: center; gap: 10px; color: var(--text-strong); }
.auth h1 { font-size: 26px; }
.auth p { color: var(--text-weak); font-size: var(--fs-small); }

/* Comments -------------------------------------------------------------- */
.comments { display: grid; }
.comment { display: grid; grid-template-columns: 32px 1fr; gap: 12px; padding-block: 16px; border-bottom: 1px solid var(--line-weak); }
.comment:last-child { border-bottom: 0; }
.comment .avatar { width: 32px; height: 32px; display: grid; place-items: center; font-family: var(--mono); font-size: 12px; font-weight: 600; color: var(--text-strong); background: var(--surface-3); border: 1px solid var(--line); border-radius: 50%; text-transform: uppercase; }

/* Music Lounge ---------------------------------------------------------- */
.music-card {
  display: flex; flex-direction: column; justify-content: space-between;
  padding: 18px; border-radius: var(--radius-md);
  background: var(--surface); border: 1px solid var(--line-weak);
  transition: all 180ms ease;
}
.music-card:hover {
  border-color: var(--line-strong);
  transform: translateY(-2px);
  box-shadow: 0 8px 24px -4px rgba(0,0,0,0.3);
}
.music-card-header {
  display: flex; align-items: center; gap: 14px; margin-bottom: 14px;
}
.vinyl-disc {
  width: 44px; height: 44px; border-radius: 50%;
  background: #141416; border: 1px solid #27272a;
  display: flex; align-items: center; justify-content: center;
  color: var(--text-weak); flex-shrink: 0;
  box-shadow: 0 2px 8px rgba(0,0,0,0.3);
}
.music-meta { flex: 1; min-width: 0; }
.track-title {
  font-size: 15px; font-weight: 600; color: var(--text-strong);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.track-artist {
  font-size: 12.5px; color: var(--text-weak); margin-top: 2px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.btn-play-track {
  width: 38px; height: 38px; border-radius: 50%;
  border: 1px solid var(--line); background: var(--surface-2);
  color: var(--text-strong); display: flex; align-items: center;
  justify-content: center; cursor: pointer; flex-shrink: 0;
  transition: all 150ms ease;
}
.btn-play-track:hover {
  background: var(--ink); color: var(--ink-text); transform: scale(1.06);
}
.music-card-footer {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  padding-top: 10px; border-top: 1px solid var(--line-weak);
}
.comment .main { display: grid; gap: 6px; min-width: 0; }
.comment .head { display: flex; align-items: center; gap: 10px; font-family: var(--mono); font-size: var(--fs-micro); color: var(--text-faint); flex-wrap: wrap; }
.comment .head a { color: var(--text-strong); text-decoration: none; }
.comment .head a:hover { text-decoration: underline; }
.comment .head form { margin-inline-start: auto; }
.comment .head .delete { opacity: 0; transition: opacity 120ms ease; }
.comment:hover .head .delete { opacity: 1; }
.comment .body { color: var(--text); font-size: var(--fs-small); white-space: pre-wrap; word-break: break-word; line-height: 1.5; }
.comment-form { display: grid; gap: 10px; padding-top: 16px; }
.comment-form textarea { min-height: 90px; }
.like-form { display: inline-flex; }
.like-form button, .like-form .count { display: inline-flex; align-items: center; gap: 6px; }
.heart { font-size: 14px; line-height: 1; }
.liked .heart { color: #e25555; }

/* Responsive ------------------------------------------------------------ */
@media (max-width: 960px) {
  .project-body, .post-layout, .form-layout { grid-template-columns: minmax(0, 1fr); }
  .files, .rail { position: static; max-height: none; }
  .stats { gap: 28px; }
  main.page { padding-block: 34px 72px; }
}
@media (max-width: 720px) {
  .wrap { padding-inline: 16px; }
  .head { gap: 14px; height: 56px; }
  nav.main { gap: 0; overflow-x: auto; }
  nav.main a { padding: 0 8px; }
  .brand .product { display: none; }
  .who { display: none; }
  .feed-head { align-items: flex-start; }
  .project-head { gap: 16px; }
  .project-head .actions { width: 100%; }
  .field-row { grid-template-columns: minmax(0, 1fr); }
  .card { padding: 16px; }
  .stats dd { font-size: 19px; }
}
@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; animation: none !important; }
}
`

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function date(ms: number): string {
  const value = new Date(ms)
  return `${value.getUTCDate()} ${months[value.getUTCMonth()]} ${value.getUTCFullYear()}`
}

function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function extension(file: string): string {
  const name = file.split("/").pop() ?? file
  const index = name.lastIndexOf(".")
  if (index <= 0) return "txt"
  return name.slice(index + 1).slice(0, 4)
}

/** A plain-text teaser for a card, with markdown punctuation stripped. */
export function excerpt(source: string, length = 150): string {
  const text = source
    .replaceAll("\r\n", " ")
    .replaceAll("\n", " ")
    .replace(/[#*`>_\[\]()]/g, "")
    .trim()
  return text.length > length ? `${text.slice(0, length).trimEnd()}…` : text
}

function layout(input: {
  title: string
  user: User | null
  body: string
  script?: string
  current?: "home" | "following" | "publish" | "write" | "music" | "tokens"
}) {
  const account = input.user
    ? `<a class="who" href="${u(`/@${encodeURIComponent(input.user.handle)}`)}">@${escapeHtml(input.user.handle)}</a>
       <form method="post" action="${u("/logout")}"><button class="btn quiet" type="submit">Log out</button></form>`
    : `<a class="btn secondary small" href="${u("/login")}">Log in</a>`

  const navItem = (id: string, href: string, label: string) =>
    `<a href="${href}"${input.current === id ? ` aria-current="page"` : ""}>${label}</a>`

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(input.title)} · Orbt Hub</title>
<style>${css}</style>
</head>
<body>
<header class="site">
  <div class="wrap head">
    <a class="brand" href="${u("/")}" aria-label="Orbt Hub home">${mark}<span class="name">ORBT</span><span class="product">/ hub</span></a>
    <nav class="main" aria-label="Hub">
      ${navItem("home", u("/"), "Feed")}
      ${navItem("following", u("/?tab=following"), "Following")}
      ${navItem("music", u("/music"), "Music")}
      ${navItem("publish", u("/upload"), "Publish")}
      ${navItem("write", u("/new"), "Write")}
      ${input.user ? navItem("tokens", u("/tokens"), "Tokens") : ""}
    </nav>
    <div class="head-right">${account}</div>
  </div>
</header>
<main class="page"><div class="wrap">${input.body}</div></main>
<footer class="site">
  <div class="wrap foot">
    <span>Orbt Hub</span>
    <span>A local-first place for developers to share code, writing and research</span>
    <span class="spacer"></span>
    <a href="${u("/")}">Feed</a>
    <a href="${u("/music")}">Music</a>
    <a href="${u("/upload")}">Publish</a>
    <a href="${u("/new")}">Write</a>
  </div>
</footer>
${input.script ? `<script src="${input.script}" defer></script>` : ""}
</body>
</html>`
}

export function errorPage(input: { user: User | null; message: string }): string {
  return layout({
    title: "Something went wrong",
    user: input.user,
    body: `<div class="hero">
        <p class="eyebrow">Error</p>
        <h1>Something went wrong</h1>
        <p class="lead">${escapeHtml(input.message)}</p>
        <div class="actions"><a class="btn secondary" href="${u("/")}">Back to the feed</a></div>
      </div>`,
  })
}

export function notFoundPage(input: { user: User | null }): string {
  return layout({
    title: "Page not found",
    user: input.user,
    body: `<div class="hero">
        <p class="eyebrow">404</p>
        <h1>Page not found</h1>
        <p class="lead">That page does not exist, or it was taken down. The feed is still here.</p>
        <div class="actions"><a class="btn secondary" href="${u("/")}">Back to the feed</a></div>
      </div>`,
  })
}

export type TimelineItem = { kind: "project"; project: Project } | { kind: "post"; post: Post }

function timeOf(item: TimelineItem): number {
  return item.kind === "project" ? item.project.timeCreated : item.post.timeCreated
}

/** Merges posts and projects into one reverse-chronological feed. */
export function feedItems(posts: Post[], projects: Project[]): TimelineItem[] {
  return [...posts.map((post) => ({ kind: "post" as const, post })), ...projects.map((project) => ({ kind: "project" as const, project }))].sort(
    (a, b) => timeOf(b) - timeOf(a),
  )
}

function tags(source: string | null, limit = 3): string {
  const values = (source ?? "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, limit)
  if (values.length === 0) return ""
  return `<div class="tags">${values.map((tag) => `<span class="pill tag">${escapeHtml(tag)}</span>`).join("")}</div>`
}

function projectCard(project: Project): string {
  return `<a class="card" href="${u(`/@${encodeURIComponent(project.ownerHandle)}/${encodeURIComponent(project.slug)}`)}">
    <div class="top">
      <span class="chip" data-kind="project">Project</span>
      ${project.visibility === "private" ? `<span class="chip" data-kind="draft">Private</span>` : `<span class="meta">★ ${project.stars}</span>`}
    </div>
    <h3>${escapeHtml(project.name)}</h3>
    <p class="body">${project.description ? escapeHtml(project.description) : "No description yet."}</p>
    <div class="foot">
      <span>@${escapeHtml(project.ownerHandle)}</span>
      <span>·</span>
      <span>${date(project.timeCreated)}</span>
    </div>
  </a>`
}

function postCard(post: Post): string {
  return `<a class="card" href="${u(`/@${encodeURIComponent(post.userHandle)}/${encodeURIComponent(post.slug)}`)}">
    <div class="top">
      <span class="chip" data-kind="${post.kind === "research" ? "research" : "post"}">${post.kind === "research" ? "Research" : "Post"}</span>
      <span class="meta">♥ ${post.likes}</span>
    </div>
    <h3>${escapeHtml(post.title)}</h3>
    <p class="body">${escapeHtml(post.abstract ?? excerpt(post.body))}</p>
    ${tags(post.tags)}
    <div class="foot">
      <span>@${escapeHtml(post.userHandle)}</span>
      <span>·</span>
      <span>${date(post.timeCreated)}</span>
    </div>
  </a>`
}

function timeline(items: TimelineItem[]): string {
  return items
    .map((item) => (item.kind === "project" ? projectCard(item.project) : postCard(item.post)))
    .join("")
}

export function homePage(input: {
  user: User | null
  items: TimelineItem[]
  tab: string
  counts: { projects: number; posts: number; builders: number }
}): string {
  const following = input.tab === "following"
  const list = input.items.length
    ? `<div class="grid">${timeline(input.items)}</div>`
    : following
      ? `<div class="empty">
          <h2>${input.user ? "Your feed is quiet" : "Log in to follow people"}</h2>
          <p>${input.user ? "Follow developers and their projects and posts show up here." : "Follow developers and their work shows up in one place."}</p>
          ${input.user ? `<a class="btn secondary small" href="${u("/")}">Browse the latest</a>` : `<a class="btn small" href="${u("/login")}">Log in</a>`}
        </div>`
      : `<div class="empty">
          <h2>Nothing published yet</h2>
          <p>Start with a folder of code or a short write-up. Both take a minute.</p>
          <div class="row">
            <a class="btn small" href="${u("/upload")}">Publish a project</a>
            <a class="btn secondary small" href="${u("/new")}">Write a post</a>
          </div>
        </div>`

  return layout({
    title: "Share what you build",
    user: input.user,
    current: following ? "following" : "home",
    body: `<section class="hero">
        <p class="eyebrow">Orbt Hub</p>
        <h1>Share what you build.</h1>
        <p class="lead">Code, writing and research from developers. Versioned projects, short posts, and the people behind them.</p>
        <div class="actions">
          <a class="btn" href="${u("/upload")}">Publish a project</a>
          <a class="btn secondary" href="${u("/new")}">Write a post</a>
        </div>
      </section>
      <dl class="stats">
        <div><dt>Projects</dt><dd>${input.counts.projects}</dd></div>
        <div><dt>Posts</dt><dd>${input.counts.posts}</dd></div>
        <div><dt>Builders</dt><dd>${input.counts.builders}</dd></div>
      </dl>
      <div class="feed-head">
        <div class="tabs">
          <a href="${u("/")}"${following ? "" : ` aria-current="page"`}>Latest</a>
          <a href="${u("/?tab=following")}"${following ? ` aria-current="page"` : ""}>Following</a>
        </div>
        <span class="meta">${input.items.length} ${input.items.length === 1 ? "item" : "items"}</span>
      </div>
      ${list}`,
  })
}

export function profilePage(input: {
  viewer: User | null
  profile: User
  projects: Project[]
  posts: Post[]
  followers: number
  following: number
  isFollowing: boolean
}): string {
  const own = input.viewer?.id === input.profile.id
  const initials = input.profile.handle.slice(0, 2).toUpperCase()

  const followBtn = own
    ? `<a class="btn secondary small" href="${u("/settings")}">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        Edit profile
      </a>
      <a class="btn small" href="${u("/upload")}">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
        Publish
      </a>`
    : input.viewer
      ? `<form method="post" action="${u(`/@${encodeURIComponent(input.profile.handle)}/follow`)}">
          <button class="${input.isFollowing ? "btn secondary small" : "btn small"}" type="submit">
            ${input.isFollowing
              ? `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg> Following`
              : `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> Follow`
            }
          </button>
        </form>`
      : `<a class="btn small" href="${u("/login")}">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Follow
        </a>`

  const projects = input.projects.length
    ? `<div class="grid">${input.projects.map(projectCard).join("")}</div>`
    : `<div class="empty">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5" style="color:var(--text-faint)"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 9h6M9 12h6M9 15h4"/></svg>
        <p>No projects published yet.</p>
        ${own ? `<a class="btn secondary small" href="${u("/upload")}">Publish your first project</a>` : ""}
      </div>`

  const posts = input.posts.length
    ? `<div class="grid">${input.posts.map(postCard).join("")}</div>`
    : `<div class="empty">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5" style="color:var(--text-faint)"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
        <p>No posts written yet.</p>
        ${own ? `<a class="btn secondary small" href="${u("/new")}">Write your first post</a>` : ""}
      </div>`

  const joinedDate = date(input.profile.timeCreated)
  const bioText = input.profile.bio ? escapeHtml(input.profile.bio) : `<span style="color:var(--text-faint);font-style:italic;">No bio yet.</span>`
  const displayName = input.profile.displayName && input.profile.displayName !== input.profile.handle
    ? `<div class="profile-name">${escapeHtml(input.profile.displayName)}</div>`
    : ""

  return layout({
    title: `@${input.profile.handle}`,
    user: input.viewer,
    body: `
    <div class="profile-wrap">
      <div class="profile-hero">
        <div class="avatar-lg" aria-hidden="true">${escapeHtml(initials)}</div>
        <div class="profile-info">
          <div>
            <div class="profile-handle">@${escapeHtml(input.profile.handle)}</div>
            ${displayName}
          </div>
          <p class="profile-bio">${bioText}</p>
          <div class="profile-meta">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            Joined ${joinedDate}
          </div>
          <dl class="profile-stats-row">
            <div class="stat-box">
              <dt>Projects</dt>
              <dd>${input.projects.length}</dd>
            </div>
            <div class="stat-box">
              <dt>Posts</dt>
              <dd>${input.posts.length}</dd>
            </div>
            <div class="stat-box">
              <dt>Followers</dt>
              <dd>${input.followers}</dd>
            </div>
            <div class="stat-box">
              <dt>Following</dt>
              <dd>${input.following}</dd>
            </div>
          </dl>
        </div>
        <div class="profile-actions">${followBtn}</div>
      </div>

      <div>
        <div class="section-head">
          <h2>Projects</h2>
          <span class="count">${input.projects.length}</span>
        </div>
        ${projects}
      </div>

      <div>
        <div class="section-head">
          <h2>Posts</h2>
          <span class="count">${input.posts.length}</span>
        </div>
        ${posts}
      </div>
    </div>`,
  })
}

export function settingsPage(input: {
  user: User
  error?: string
  notice?: string
}): string {
  const feedback = input.error
    ? `<div class="notice">${escapeHtml(input.error)}</div>`
    : input.notice
      ? `<div class="notice info">${escapeHtml(input.notice)}</div>`
      : ""

  return layout({
    title: "Settings",
    user: input.user,
    body: `<header class="hero">
        <p class="eyebrow">Account</p>
        <h1>Settings</h1>
        <p class="lead">Your public profile and password. Your handle @${escapeHtml(input.user.handle)} is permanent.</p>
      </header>
      <div class="form-layout">
        <div class="stack" style="margin-top:0">
          <form class="form" method="post" action="${u("/settings")}">
            ${feedback}
            <input type="hidden" name="action" value="profile">
            <div class="field">
              <label for="displayName">Display name</label>
              <input id="displayName" name="displayName" type="text" maxlength="60" value="${escapeHtml(input.user.displayName)}" autocomplete="name">
              <span class="hint">Shown on your profile and project pages.</span>
            </div>
            <div class="field">
              <label for="bio">Bio</label>
              <textarea id="bio" name="bio" maxlength="280" style="min-height:110px" placeholder="What you build, in a line or two">${escapeHtml(input.user.bio)}</textarea>
              <span class="hint">Up to 280 characters.</span>
            </div>
            <div class="form-foot"><button class="btn" type="submit">Save profile</button></div>
          </form>
          <form class="form" method="post" action="${u("/settings")}">
            <input type="hidden" name="action" value="password">
            <div class="field">
              <label for="current">Current password</label>
              <input id="current" name="current" type="password" required autocomplete="current-password">
            </div>
            <div class="field-row">
              <div class="field">
                <label for="next">New password</label>
                <input id="next" name="next" type="password" required minlength="8" autocomplete="new-password">
              </div>
              <div class="field">
                <label for="confirmPassword">Repeat new password</label>
                <input id="confirmPassword" name="confirmPassword" type="password" required minlength="8" autocomplete="new-password">
              </div>
            </div>
            <div class="form-foot"><button class="btn secondary" type="submit">Change password</button></div>
          </form>
        </div>
        <aside class="help">
          <h2>More</h2>
          <ul>
            <li><a class="inline" href="${u(`/@${encodeURIComponent(input.user.handle)}`)}'>View your profile</a></li>
            <li><a class="inline" href="${u("/tokens")}">API tokens</a> for the CLI.</li>
            <li><a class="inline" href="${u("/publish")}">Publish commands</a> for a terminal.</li>
          </ul>
        </aside>
      </div>`,
  })
}

export function projectSettingsPage(input: {
  user: User
  project: Project
  error?: string
  notice?: string
}): string {
  const base = u(`/@${encodeURIComponent(input.project.ownerHandle)}/${encodeURIComponent(input.project.slug)}`)
  const feedback = input.error
    ? `<div class="notice">${escapeHtml(input.error)}</div>`
    : input.notice
      ? `<div class="notice info">${escapeHtml(input.notice)}</div>`
      : ""

  return layout({
    title: `Settings · ${input.project.name}`,
    user: input.user,
    body: `<nav class="crumbs" aria-label="Breadcrumb">
        <a href="${u(`/@${encodeURIComponent(input.project.ownerHandle)}`)}">@${escapeHtml(input.project.ownerHandle)}</a>
        <span aria-hidden="true">/</span>
        <a href="${base}">${escapeHtml(input.project.slug)}</a>
        <span aria-hidden="true">/</span><span>Settings</span>
      </nav>
      <header class="hero">
        <p class="eyebrow">Project</p>
        <h1>Project settings</h1>
        <p class="lead">Rename it, describe it, and choose who can see it. The URL stays ${escapeHtml(input.project.slug)}.</p>
      </header>
      <div class="form-layout">
        <form class="form" method="post" action="${base}/settings">
          ${feedback}
          <div class="field">
            <label for="name">Name</label>
            <input id="name" name="name" type="text" required maxlength="80" value="${escapeHtml(input.project.name)}">
          </div>
          <div class="field">
            <label for="description">Description</label>
            <input id="description" name="description" type="text" maxlength="240" value="${escapeHtml(input.project.description)}">
          </div>
          <div class="field-row">
            <div class="field">
              <label for="license">License</label>
              <input id="license" name="license" type="text" maxlength="60" value="${escapeHtml(input.project.license ?? "")}" placeholder="MIT">
            </div>
            <div class="field">
              <label for="visibility">Visibility</label>
              <select id="visibility" name="visibility">
                <option value="public"${input.project.visibility === "public" ? " selected" : ""}>Public</option>
                <option value="private"${input.project.visibility === "private" ? " selected" : ""}>Private, only you can see it</option>
              </select>
            </div>
          </div>
          <div class="form-foot">
            <button class="btn" type="submit">Save project</button>
            <a class="btn secondary" href="${base}">Back to project</a>
          </div>
        </form>
        <aside class="help">
          <h2>Publishing</h2>
          <ul>
            <li>Every upload is a new version on a branch.</li>
            <li><a class="inline" href="${base}/history">History</a> has versions, compare and merge.</li>
            <li>A private project is visible only to you.</li>
          </ul>
        </aside>
      </div>`,
  })
}

export function uploadPage(input: { user: User }): string {
  return layout({
    title: "Publish a project",
    user: input.user,
    current: "publish",
    script: u("/assets/upload.js"),
    body: `<header class="hero">
        <p class="eyebrow">Publish</p>
        <h1>Publish a project</h1>
        <p class="lead">Pick a folder. It becomes version 1, with its structure intact. Upload it again later to publish version 2.</p>
        <div class="actions"><a class="btn secondary small" href="${u("/publish")}">Or push it from a terminal</a></div>
      </header>
      <div class="form-layout">
        <form id="upload-form" class="form" method="post" action="${u("/upload")}" enctype="multipart/form-data">
          <div class="field">
            <label for="name">Project name</label>
            <input id="name" name="name" type="text" required maxlength="80" placeholder="my-agent-tools">
          </div>
          <div class="field">
            <label for="description">Description</label>
            <input id="description" name="description" type="text" maxlength="240" placeholder="What it does, in one line">
          </div>
          <div class="field-row">
            <div class="field">
              <label for="message">Version message</label>
              <input id="message" name="message" type="text" maxlength="200" placeholder="First upload">
            </div>
            <div class="field">
              <label for="license">License</label>
              <input id="license" name="license" type="text" maxlength="60" placeholder="MIT">
            </div>
          </div>
          <div class="field">
            <label for="visibility">Visibility</label>
            <select id="visibility" name="visibility">
              <option value="public">Public</option>
              <option value="private">Private, only you can see it</option>
            </select>
          </div>
          <div class="field">
            <label for="files">Folder</label>
            <label class="drop" for="files">
              <strong>Choose a folder</strong>
              <span class="meta" id="picked">No folder chosen</span>
            </label>
            <input id="files" name="files" type="file" multiple webkitdirectory>
          </div>
          <div class="notice" id="error" hidden></div>
          <div class="form-foot">
            <button id="submit" class="btn" type="submit">Publish project</button>
            <span class="meta">400 files · 2 MB each · 20 MB total</span>
          </div>
          <noscript><p class="faint">JavaScript is required to keep the folder's structure on upload.</p></noscript>
        </form>
        <aside class="help">
          <h2>How it works</h2>
          <ul>
            <li>Every upload becomes a numbered version.</li>
            <li>Files are stored once by content hash.</li>
            <li>Uploads are never executed and always download as attachments.</li>
            <li>The folder's <kbd>README.md</kbd> renders on the project page.</li>
          </ul>
        </aside>
      </div>`,
  })
}

export function loginPage(input: { user: User | null; error?: string }): string {
  const logoMark = `<div class="auth-logo-mark">${mark}</div>`
  const errorBanner = input.error
    ? `<div class="auth-error">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" flex-shrink="0"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        ${escapeHtml(input.error)}
      </div>`
    : ""
  return layout({
    title: "Log in",
    user: input.user,
    body: `<div class="auth-page">
      <div class="auth-card">
        <div class="auth-logo">
          ${logoMark}
          <div class="auth-logo-text">
            <span class="auth-logo-name">ORBT</span>
            <span class="auth-logo-sub">/ hub</span>
          </div>
        </div>
        <h1 class="auth-heading">Welcome back</h1>
        <p class="auth-subtext">Sign in with your handle and password. New here? <a href="${u("/register")}">Create an account</a>.</p>
        ${errorBanner}
        <form class="auth-form" method="post" action="${u("/login")}">
          <div class="auth-field">
            <label class="auth-label" for="handle">Handle</label>
            <input class="auth-input" id="handle" name="handle" type="text" required pattern="[a-z0-9][a-z0-9-]{1,29}" placeholder="yourname" autocomplete="username" autofocus>
          </div>
          <div class="auth-field">
            <label class="auth-label" for="password">Password</label>
            <input class="auth-input" id="password" name="password" type="password" required minlength="8" autocomplete="current-password" placeholder="••••••••">
          </div>
          <button class="auth-submit" type="submit">Sign in to Hub</button>
        </form>
        <div class="auth-divider"></div>
        <p style="font-size: 12px; color: var(--text-faint); text-align: center; margin:0;">
          Local-first developer community &middot; your data, your machine
        </p>
      </div>
    </div>`,
  })
}

export function registerPage(input: { user: User | null; error?: string }): string {
  const logoMark = `<div class="auth-logo-mark">${mark}</div>`
  const errorBanner = input.error
    ? `<div class="auth-error">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        ${escapeHtml(input.error)}
      </div>`
    : ""
  return layout({
    title: "Create an account",
    user: input.user,
    body: `<div class="auth-page">
      <div class="auth-card">
        <div class="auth-logo">
          ${logoMark}
          <div class="auth-logo-text">
            <span class="auth-logo-name">ORBT</span>
            <span class="auth-logo-sub">/ hub</span>
          </div>
        </div>
        <h1 class="auth-heading">Create your account</h1>
        <p class="auth-subtext">Your handle becomes your profile address: <code style="font-family:var(--mono);font-size:12px;background:var(--surface-3);padding:2px 6px;border-radius:4px;">/@yourname</code>. Already a member? <a href="${u("/login")}">Sign in</a>.</p>
        ${errorBanner}
        <form class="auth-form" method="post" action="${u("/register")}">
          <div class="auth-field">
            <label class="auth-label" for="handle">Choose a handle</label>
            <input class="auth-input" id="handle" name="handle" type="text" required pattern="[a-z0-9][a-z0-9-]{1,29}" placeholder="yourname" autocomplete="username" autofocus>
            <span class="auth-hint">Lowercase letters, numbers and hyphens &middot; 2–30 characters &middot; permanent</span>
          </div>
          <div class="auth-field">
            <label class="auth-label" for="password">Password</label>
            <input class="auth-input" id="password" name="password" type="password" required minlength="8" autocomplete="new-password" placeholder="At least 8 characters">
          </div>
          <div class="auth-field">
            <label class="auth-label" for="confirm">Confirm password</label>
            <input class="auth-input" id="confirm" name="confirm" type="password" required minlength="8" autocomplete="new-password" placeholder="••••••••">
          </div>
          <div class="auth-field">
            <label class="auth-label" for="code">Invite code <span style="font-size:10px;color:var(--text-faint);text-transform:none;letter-spacing:0;">(optional)</span></label>
            <input class="auth-input" id="code" name="code" type="password" placeholder="Leave empty if your Hub is open" autocomplete="off">
          </div>
          <button class="auth-submit" type="submit">Create account</button>
        </form>
        <div class="auth-divider"></div>
        <p style="font-size: 12px; color: var(--text-faint); text-align: center; margin:0;">
          By creating an account you agree to run your own local Hub.<br>No third-party data leaves your machine.
        </p>
      </div>
    </div>`,
  })
}

export function claimPage(input: { user: User | null; error?: string }): string {
  const logoMark = `<div class="auth-logo-mark">${mark}</div>`
  const errorBanner = input.error
    ? `<div class="auth-error">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        ${escapeHtml(input.error)}
      </div>`
    : ""
  return layout({
    title: "Claim a handle",
    user: input.user,
    body: `<div class="auth-page">
      <div class="auth-card">
        <div class="auth-logo">
          ${logoMark}
          <div class="auth-logo-text">
            <span class="auth-logo-name">ORBT</span>
            <span class="auth-logo-sub">/ hub</span>
          </div>
        </div>
        <h1 class="auth-heading">Claim your handle</h1>
        <p class="auth-subtext">Set a password for a handle created before Hub had auth. Only available while <code style="font-family:var(--mono);font-size:12px;background:var(--surface-3);padding:2px 6px;border-radius:4px;">ORBT_HUB_CLAIM=1</code> is set.</p>
        ${errorBanner}
        <form class="auth-form" method="post" action="${u("/claim")}">
          <div class="auth-field">
            <label class="auth-label" for="handle">Your handle</label>
            <input class="auth-input" id="handle" name="handle" type="text" required autocomplete="username" autofocus placeholder="yourname">
          </div>
          <div class="auth-field">
            <label class="auth-label" for="password">New password</label>
            <input class="auth-input" id="password" name="password" type="password" required minlength="8" autocomplete="new-password" placeholder="At least 8 characters">
          </div>
          <div class="auth-field">
            <label class="auth-label" for="confirm">Confirm password</label>
            <input class="auth-input" id="confirm" name="confirm" type="password" required minlength="8" autocomplete="new-password" placeholder="••••••••">
          </div>
          <button class="auth-submit" type="submit">Claim handle</button>
        </form>
      </div>
    </div>`,
  })
}

export function projectPage(input: {
  viewer: User | null
  project: Project
  versions: Version[]
  version: Version | null
  files: FileRow[]
  starred: boolean
  forks: number
  forkedFrom: Project | null
  branches: Branch[]
  branch: string
  origin: string
  file?: FileRow
  content?: string
}): string {
  const base = u(`/@${encodeURIComponent(input.project.ownerHandle)}/${encodeURIComponent(input.project.slug)}`)
  const number = input.version?.number
  const versionList = input.versions
    .slice(0, 8)
    .map(
      (version) =>
        `<a class="pill"${version.number === number ? " data-active" : ""} href="${base}/v/${version.number}">v${version.number}</a>`,
    )
    .join("")

  const files = input.files
    .map(
      (file) =>
        `<a class="file-row" href="${base}/v/${number}?file=${encodeURIComponent(file.path)}"${input.file?.path === file.path ? ` aria-current="true"` : ""}>
          <span class="ext" aria-hidden="true">${escapeHtml(extension(file.path))}</span>
          <span class="path">${escapeHtml(file.path)}</span>
          <span class="size">${size(file.size)}</span>
        </a>`,
    )
    .join("")

  const preview = input.file
    ? `<div class="panel preview">
        <div class="panel-head">
          <span class="path">${escapeHtml(input.file.path)}</span>
          <a class="btn secondary small" href="${base}/v/${number}/raw?file=${encodeURIComponent(input.file.path)}">Download</a>
        </div>
        ${
          input.content === undefined
            ? `<p class="note">This file type is not previewed. Download it to open it.</p>`
            : isMarkdown(input.file.path)
              ? `<div class="panel-body markdown">${renderMarkdown(input.content)}</div>`
              : `<pre class="code">${escapeHtml(input.content)}</pre>`
        }
      </div>`
    : `<div class="panel"><div class="note">Choose a file to preview it. Markdown renders as a page and text opens in the reader.</div></div>`

  const star = input.viewer
    ? `<form method="post" action="${base}/star"><button class="${input.starred ? "btn secondary small" : "btn small"}" type="submit">${input.starred ? "★ Starred" : "☆ Star"}</button></form>`
    : `<a class="btn secondary small" href="${u("/login")}">Log in to star</a>`

  const owner =
    input.viewer?.id === input.project.ownerID
      ? `<a class="btn secondary small" href="${base}/settings">Settings</a><a class="btn small" href="${base}/new-version">New version</a>`
      : ""

  const fork =
    input.viewer && input.viewer.id !== input.project.ownerID
      ? `<form method="post" action="${base}/fork"><button class="btn secondary small" type="submit">Fork</button></form>`
      : ""

  const share = `<button class="btn secondary small" type="button" data-copy="${escapeHtml(`${input.origin}${base}`)}">Copy link</button>`

  const history = `<a class="btn secondary small" href="${base}/history">History</a>`

  const branchRow = input.branches.length
    ? `<div class="branch-row"><span class="meta">Branches</span>${input.branches
        .map(
          (branch) =>
            `<a class="pill"${branch.name === input.branch ? " data-active" : ""} href="${base}?branch=${encodeURIComponent(branch.name)}">${escapeHtml(branch.name)}</a>`,
        )
        .join("")}</div>`
    : ""

  const getCode = input.version
    ? (() => {
        const command = `curl -fsSL ${input.origin}${base}/archive/v${input.version.number}.tar.gz | tar -xz`
        return `<div class="panel get-code">
        <div class="panel-head"><h2>Get the code</h2><span class="meta">v${input.version.number}</span></div>
        <div class="panel-body">
          <p class="note">A snapshot of v${input.version.number}. Dependencies and build output are never included, and it carries no git history.</p>
          <div class="cmd">
            <code>${escapeHtml(command)}</code>
            <button class="btn secondary small" type="button" data-copy="${escapeHtml(command)}">Copy</button>
          </div>
          <div class="actions"><a class="btn secondary small" href="${base}/archive/v${input.version.number}.tar.gz">Download .tar.gz</a></div>
        </div>
      </div>`
      })()
    : ""

  const forkedFrom = input.forkedFrom
    ? `<p class="meta">Forked from <a class="inline" href="${u(`/@${encodeURIComponent(input.forkedFrom.ownerHandle)}/${encodeURIComponent(input.forkedFrom.slug)}`)}">@${escapeHtml(input.forkedFrom.ownerHandle)}/${escapeHtml(input.forkedFrom.slug)}</a></p>`
    : ""

  return layout({
    script: u("/assets/copy.js"),
    title: input.project.name,
    user: input.viewer,
    body: `<nav class="crumbs" aria-label="Breadcrumb">
        <a href="${u(`/@${encodeURIComponent(input.project.ownerHandle)}`)}">@${escapeHtml(input.project.ownerHandle)}</a>
        <span aria-hidden="true">/</span>
        <span>${escapeHtml(input.project.slug)}</span>
      </nav>
      <header class="project-head">
        <div class="title">
          <h1>${escapeHtml(input.project.name)}</h1>
          <p class="desc">${input.project.description ? escapeHtml(input.project.description) : "No description yet."}</p>
          ${forkedFrom}
          <div class="attrs">
            <span>★ ${input.project.stars} ${input.project.stars === 1 ? "star" : "stars"}</span>
            <span>${input.forks} ${input.forks === 1 ? "fork" : "forks"}</span>
            <span>${input.project.license ? escapeHtml(input.project.license) : "No license"}</span>
            <span>${date(input.project.timeCreated)}</span>
            ${input.project.visibility === "private" ? `<span class="chip" data-kind="draft">Private</span>` : ""}
          </div>
        </div>
        <div class="actions">${owner}${fork}${history}${share}${star}</div>
      </header>
      ${
        input.versions.length === 0
          ? `<div class="empty"><h2>No versions yet</h2><p>This project has no uploaded files.</p></div>`
          : `<div class="versions">
              <span class="label">Versions</span>
              ${versionList}
              <span class="message">${input.version ? `v${input.version.number} · ${escapeHtml(input.version.branch)} · ${escapeHtml(input.version.message || "no message")} · ${date(input.version.timeCreated)}` : ""}</span>
            </div>
            ${branchRow}
            ${getCode}
            <div class="project-body">
              <aside class="panel files">
                <div class="panel-head"><h2>Files</h2><span class="meta">${input.files.length}</span></div>
                <div class="list">${files}</div>
              </aside>
              <div class="preview">${preview}</div>
            </div>`
      }`,
  })
}

export function newVersionPage(input: { user: User; project: Project; branches: Branch[] }): string {
  const base = u(`/@${encodeURIComponent(input.project.ownerHandle)}/${encodeURIComponent(input.project.slug)}`)
  return layout({
    title: `New version · ${input.project.name}`,
    user: input.user,
    script: u("/assets/upload.js"),
    body: `<nav class="crumbs" aria-label="Breadcrumb">
        <a href="${u(`/@${encodeURIComponent(input.project.ownerHandle)}`)}">@${escapeHtml(input.project.ownerHandle)}</a>
        <span aria-hidden="true">/</span>
        <a href="${base}">${escapeHtml(input.project.name)}</a>
      </nav>
      <header class="hero">
        <p class="eyebrow">New version</p>
        <h1>${escapeHtml(input.project.name)}</h1>
        <p class="lead">Pick the folder again. Everything in it becomes the next numbered version, and earlier versions stay online.</p>
      </header>
      <div class="form-layout">
        <form id="upload-form" class="form" method="post" action="${base}/new-version" enctype="multipart/form-data">
          <div class="field">
            <label for="message">Version message</label>
            <input id="message" name="message" type="text" maxlength="200" placeholder="What changed">
          </div>
          <div class="field-row">
            <div class="field">
              <label for="branch">Branch</label>
              <select id="branch" name="branch">
                ${input.branches.map((branch) => `<option value="${escapeHtml(branch.name)}">${escapeHtml(branch.name)}</option>`).join("")}
                <option value="__new">New branch</option>
              </select>
            </div>
            <div class="field">
              <label for="newBranch">New branch name</label>
              <input id="newBranch" name="newBranch" type="text" maxlength="40" placeholder="feature-name">
            </div>
          </div>
          <div class="field">
            <label for="files">Folder</label>
            <label class="drop" for="files">
              <strong>Choose a folder</strong>
              <span class="meta" id="picked">No folder chosen</span>
            </label>
            <input id="files" name="files" type="file" multiple webkitdirectory required>
          </div>
          <div class="notice" id="error" hidden></div>
          <div class="form-foot">
            <button id="submit" class="btn" type="submit">Publish version</button>
            <a class="btn quiet" href="${base}">Cancel</a>
          </div>
          <noscript><p class="faint">JavaScript is required to keep the folder's structure on upload.</p></noscript>
        </form>
        <aside class="help">
          <h2>Versioning</h2>
          <ul>
            <li>Versions are numbered in the order you publish them.</li>
            <li>Nothing is deleted from earlier versions.</li>
            <li>The newest version is what visitors land on.</li>
          </ul>
        </aside>
      </div>`,
  })
}

export function editorPage(input: { user: User; projects: Project[]; error?: string; title?: string; body?: string }): string {
  const options = input.projects
    .map((project) => `<option value="${project.id}">${escapeHtml(project.name)}</option>`)
    .join("")
  return layout({
    title: "Write",
    user: input.user,
    current: "write",
    body: `<header class="hero">
        <p class="eyebrow">Write</p>
        <h1>Write a post</h1>
        <p class="lead">A short post or a research note, in Markdown. Link a project when the post is about code you published here.</p>
      </header>
      <div class="form-layout">
        <form class="form" method="post" action="${u("/new")}">
          ${input.error ? `<div class="notice">${escapeHtml(input.error)}</div>` : ""}
          <div class="field-row">
            <div class="field">
              <label for="kind">Kind</label>
              <select id="kind" name="kind">
                <option value="post">Post</option>
                <option value="research">Research note</option>
              </select>
            </div>
            <div class="field">
              <label for="status">Status</label>
              <select id="status" name="status">
                <option value="published">Publish now</option>
                <option value="draft">Save as draft</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label for="title">Title</label>
            <input id="title" name="title" type="text" required maxlength="120" placeholder="How I built my agent tools" value="${escapeHtml(input.title ?? "")}">
          </div>
          <div class="field">
            <label for="tags">Tags</label>
            <input id="tags" name="tags" type="text" maxlength="120" placeholder="agents, cli, sqlite">
            <span class="hint">Comma separated, up to six.</span>
          </div>
          <div class="field">
            <label for="body">Body</label>
            <textarea id="body" name="body" rows="16" maxlength="100000" placeholder="# Title&#10;&#10;Write in Markdown, with inline code and fenced blocks.">${escapeHtml(input.body ?? "")}</textarea>
          </div>
          <fieldset class="panel" style="padding:18px">
            <div class="field" style="margin-bottom:14px">
              <label for="abstract">Abstract</label>
              <textarea id="abstract" name="abstract" rows="3" maxlength="2000" style="min-height:80px" placeholder="Research notes only"></textarea>
            </div>
            <div class="field-row">
              <div class="field">
                <label for="authors">Authors</label>
                <input id="authors" name="authors" type="text" maxlength="200" placeholder="A. Nik, B. Dev">
              </div>
              <div class="field">
                <label for="project">Linked project</label>
                <select id="project" name="project"><option value="">None</option>${options}</select>
              </div>
            </div>
          </fieldset>
          <div class="form-foot">
            <button class="btn" type="submit">Save</button>
            <span class="meta">Markdown · code blocks · links</span>
          </div>
        </form>
        <aside class="help">
          <h2>Markdown</h2>
          <ul>
            <li><kbd>#</kbd> heading, <kbd>**bold**</kbd>, <kbd>*italic*</kbd></li>
            <li><kbd>&#96;code&#96;</kbd> inline, fenced blocks for files</li>
            <li><kbd>[label](https://…)</kbd> links</li>
            <li><kbd>- item</kbd> lists, <kbd>&gt;</kbd> quotes</li>
          </ul>
          <h2>Research notes</h2>
          <p>The abstract, authors and linked project appear above the body, and the page offers a copyable citation.</p>
        </aside>
      </div>`,
  })
}

function commentList(input: { user: User | null; comments: Comment[]; basePath: string }): string {
  if (input.comments.length === 0) return `<p class="muted" style="padding-block:14px">No comments yet.</p>`
  return `<div class="comments">
    ${input.comments
      .map((comment) => {
        const mine = input.user?.id === comment.userID
        const initial = (comment.userHandle[0] ?? "?").toUpperCase()
        return `<div class="comment">
          <div class="avatar" aria-hidden="true">${escapeHtml(initial)}</div>
          <div class="main">
            <div class="head">
              <a href="${u(`/@${encodeURIComponent(comment.userHandle)}`)}">@${escapeHtml(comment.userHandle)}</a>
              <span>${date(comment.timeCreated)}</span>
              ${mine ? `<form method="post" action="${input.basePath}/comments/${comment.id}/delete"><button class="btn quiet delete" type="submit">Delete</button></form>` : ""}
            </div>
            <div class="body">${escapeHtml(comment.body)}</div>
          </div>
        </div>`
      })
      .join("")}
  </div>`
}

export function postPage(input: {
  viewer: User | null
  post: Post
  comments: Comment[]
  liked: boolean
  origin: string
}): string {
  const base = u(`/@${encodeURIComponent(input.post.userHandle)}/${encodeURIComponent(input.post.slug)}`)
  const postTags = input.post.tags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean)
    .map((tag) => `<span class="pill tag">${escapeHtml(tag)}</span>`)
    .join(" ")
  const research = input.post.kind === "research"

  const meta = research
    ? `<div class="panel">
        <div class="panel-head"><h2>Research note</h2></div>
        <div class="panel-body">
          ${input.post.authors ? `<div class="kv"><span class="k">Authors</span><span class="v">${escapeHtml(input.post.authors)}</span></div>` : ""}
          ${input.post.projectID ? `<div class="kv"><span class="k">Code</span><span class="v">Linked on the author's profile</span></div>` : ""}
          <div class="kv"><span class="k">Published</span><span class="v">${date(input.post.timeCreated)}</span></div>
          <details class="cite">
            <summary>Cite this note</summary>
            <pre>@misc{${escapeHtml(input.post.userHandle)}-${escapeHtml(input.post.slug)},
  title  = {${escapeHtml(input.post.title)}},
  author = {${escapeHtml(input.post.authors ?? `@${input.post.userHandle}`)}},
  year   = {${new Date(input.post.timeCreated).getUTCFullYear()}},
  url    = {${escapeHtml(`${input.origin}${base}`)}},
}</pre>
          </details>
        </div>
      </div>`
    : ""

  const like = input.viewer
    ? `<form method="post" action="${base}/like" class="like-form"><button class="${input.liked ? "btn secondary small liked" : "btn small"}" type="submit" aria-pressed="${input.liked ? "true" : "false"}"><span class="heart" aria-hidden="true">${input.liked ? "♥" : "♡"}</span><span class="count">${input.post.likes}</span></button></form>`
    : `<a class="btn secondary small" href="${u("/login")}"><span class="heart" aria-hidden="true">♡</span><span class="count">${input.post.likes}</span></a>`

  const commentForm = input.viewer
    ? `<form method="post" action="${base}/comment" class="comment-form">
        <textarea name="body" rows="3" maxlength="4000" required placeholder="Say something useful"></textarea>
        <div><button class="btn small" type="submit">Comment</button></div>
      </form>`
    : `<p class="muted" style="padding-top:16px"><a class="inline" href="${u("/login")}">Log in</a> to comment.</p>`

  // Authors often start the body with the title as an H1; the page already shows it once.
  const source = input.post.body.replace(/^#\s+([^\n]+)\n+/, (heading, text: string) =>
    text.trim().toLowerCase() === input.post.title.trim().toLowerCase() ? "" : heading,
  )
  const body =
    input.post.status === "draft"
      ? `<div class="notice">Draft · only you can see this post.</div><div class="markdown" style="margin-top:20px">${source ? renderMarkdown(source) : "<p>Empty draft.</p>"}</div>`
      : source
        ? `<div class="markdown">${renderMarkdown(source)}</div>`
        : `<p class="muted">No body yet.</p>`

  return layout({
    title: input.post.title,
    user: input.viewer,
    script: u("/assets/copy.js"),
    body: `<header class="post-head">
        <div class="byline">
          <span class="chip" data-kind="${research ? "research" : "post"}">${research ? "Research" : "Post"}</span>
          <a href="${u(`/@${encodeURIComponent(input.post.userHandle)}`)}">@${escapeHtml(input.post.userHandle)}</a>
          <span>·</span>
          <time datetime="${new Date(input.post.timeCreated).toISOString()}">${date(input.post.timeCreated)}</time>
          ${input.post.status === "draft" ? `<span class="chip" data-kind="draft">Draft</span>` : ""}
        </div>
        <h1>${escapeHtml(input.post.title)}</h1>
        ${postTags ? `<div class="row">${postTags}</div>` : ""}
      </header>
      <div class="post-layout">
        <article>
          ${
            input.post.abstract
              ? `<section class="abstract"><span class="eyebrow">Abstract</span><p>${escapeHtml(input.post.abstract)}</p></section>`
              : ""
          }
          ${body}
          <div class="actions-bar">
            ${like}
            <button class="btn secondary small" type="button" data-copy="${escapeHtml(`${input.origin}${base}`)}">Copy link</button>
            <span class="meta">${input.comments.length} ${input.comments.length === 1 ? "comment" : "comments"}</span>
          </div>
          <section class="panel" style="margin-top:32px">
            <div class="panel-head"><h2>Comments</h2><span class="meta">${input.comments.length}</span></div>
            <div class="panel-body">
              ${commentList({ user: input.viewer, comments: input.comments, basePath: base })}
              ${commentForm}
            </div>
          </section>
        </article>
        <aside class="rail">
          <div class="panel">
            <div class="panel-head"><h2>Author</h2></div>
            <div class="panel-body">
              <div class="row">
                <div class="avatar" style="width:36px;height:36px;font-size:15px" aria-hidden="true">${escapeHtml(input.post.userHandle.slice(0, 1).toUpperCase())}</div>
                <a href="${u(`/@${encodeURIComponent(input.post.userHandle)}`)}" style="color:var(--text-strong)">@${escapeHtml(input.post.userHandle)}</a>
              </div>
              <a class="btn secondary small" href="${u(`/@${encodeURIComponent(input.post.userHandle)}`)}">View profile</a>
            </div>
          </div>
          ${meta}
        </aside>
      </div>`,
  })
}

function isMarkdown(file: string): boolean {
  return /\.(md|mdx|markdown)$/i.test(file)
}

function safeHref(href: string): boolean {
  return /^(https?:\/\/|\/|#)/.test(href)
}

function emphasis(source: string): string {
  return source
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label: string, href: string) =>
      safeHref(href) ? `<a href="${href}" rel="nofollow noopener noreferrer">${label}</a>` : whole,
    )
}

function inlineMarkdown(source: string): string {
  return source
    .split("`")
    .map((part, index) => (index % 2 === 1 ? `<code>${part}</code>` : emphasis(part)))
    .join("")
}

/**
 * Very small Markdown renderer for README previews. The source is escaped first,
 * so only the tags produced here can reach the page.
 */
export function renderMarkdown(source: string): string {
  const lines = escapeHtml(source.replaceAll("\r\n", "\n")).split("\n")
  const out: string[] = []
  let paragraph: string[] = []
  let list: string[] = []
  let quote: string[] = []
  let code: string[] | null = null

  const flush = () => {
    if (paragraph.length) {
      out.push(`<p>${inlineMarkdown(paragraph.join(" "))}</p>`)
      paragraph = []
    }
    if (list.length) {
      out.push(`<ul>${list.map((item) => `<li>${inlineMarkdown(item)}</li>`).join("")}</ul>`)
      list = []
    }
    if (quote.length) {
      out.push(`<blockquote>${quote.map(inlineMarkdown).join("<br>")}</blockquote>`)
      quote = []
    }
  }

  for (const line of lines) {
    if (code) {
      if (line.trim().startsWith("```")) {
        out.push(`<pre><code>${code.join("\n")}</code></pre>`)
        code = null
      } else code.push(line)
      continue
    }
    if (line.trim().startsWith("```")) {
      flush()
      code = []
      continue
    }
    if (!line.trim()) {
      flush()
      continue
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      flush()
      const level = heading[1].length
      out.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`)
      continue
    }

    const item = /^\s*[-*+]\s+(.*)$/.exec(line)
    if (item) {
      if (paragraph.length || quote.length) flush()
      list.push(item[1])
      continue
    }

    const quoted = /^>\s?(.*)$/.exec(line)
    if (quoted) {
      if (paragraph.length || list.length) flush()
      quote.push(quoted[1])
      continue
    }

    if (list.length || quote.length) flush()
    paragraph.push(line)
  }
  flush()
  if (code) out.push(`<pre><code>${code.join("\n")}</code></pre>`)

  return out.join("\n")
}

export function tokenPage(input: { user: User; tokens: Token[]; created?: string }): string {
  const rows = input.tokens.length
    ? `<div class="rows">${input.tokens
        .map(
          (token) => `<div class="row">
            <span>${escapeHtml(token.prefix)}…</span>
            <span>${escapeHtml(token.name)}</span>
            <span class="meta">${token.timeUsed ? `used ${date(token.timeUsed)}` : "never used"}</span>
            <span class="meta">${date(token.timeCreated)}</span>
            <form method="post" action="${u(`/tokens/${token.id}/delete`)}"><button class="btn quiet" type="submit">Revoke</button></form>
          </div>`,
        )
        .join("")}</div>`
    : `<p class="note">No tokens yet. Create one below.</p>`

  return layout({
    title: "Tokens",
    user: input.user,
    script: u("/assets/copy.js"),
    body: `<nav class="crumbs" aria-label="Breadcrumb">
        <a href="${u(`/@${encodeURIComponent(input.user.handle)}`)}">@${escapeHtml(input.user.handle)}</a>
        <span aria-hidden="true">/</span><span>Tokens</span>
      </nav>
      <header class="hero">
        <p class="eyebrow">Account</p>
        <h1>Command tokens</h1>
        <p class="lead">A token lets a terminal publish as you, without your password or session cookie. Treat it like a password: anyone holding it can push to your account.</p>
        <div class="actions"><a class="btn secondary" href="${u("/publish")}">Commands to publish</a></div>
      </header>
      ${
        input.created
          ? `<div class="panel" style="margin-bottom:20px">
              <div class="panel-head"><h2>New token</h2><span class="meta">shown once</span></div>
              <div class="panel-body">
                <p class="note">Copy it now. Hub stores only a hash, so it cannot show the value again.</p>
                <div class="token-secret"><code>${escapeHtml(input.created)}</code><button class="btn secondary small" type="button" data-copy="${escapeHtml(input.created)}">Copy</button></div>
              </div>
            </div>`
          : ""
      }
      <section class="panel">
        <div class="panel-head"><h2>Your tokens</h2><span class="meta">${input.tokens.length}</span></div>
        <div class="panel-body">${rows}</div>
      </section>
      <section class="panel" style="margin-top:20px">
        <div class="panel-head"><h2>Create a token</h2></div>
        <div class="panel-body">
          <form class="form" method="post" action="${u("/tokens")}">
            <div class="field"><label for="name">Name</label><input id="name" name="name" type="text" maxlength="40" placeholder="Laptop CLI"></div>
            <div><button class="btn small" type="submit">Create token</button></div>
          </form>
        </div>
      </section>`,
  })
}

export function publishPage(input: { user: User; origin: string; tokens: Token[] }): string {
  const command = `bun --cwd packages/hub run publish ./my-project --hub ${input.origin} --token orbt_your_token`
  const clone = `curl -fsSL ${input.origin}/@${input.user.handle}/my-project/archive/latest.tar.gz | tar -xz`
  const copy = (value: string) =>
    `<button class="btn secondary small" type="button" data-copy="${escapeHtml(value)}">Copy</button>`

  return layout({
    title: "Push your code",
    user: input.user,
    script: u("/assets/copy.js"),
    body: `<header class="hero">
        <p class="eyebrow">Commands</p>
        <h1>Push your code</h1>
        <p class="lead">Publish a folder in the browser, or paste three commands into a terminal. Both create a normal version on your account.</p>
        <div class="actions"><a class="btn" href="${u("/upload")}">Push the code to my account</a><a class="btn secondary" href="${u("/tokens")}">Create a token</a></div>
      </header>
      <div class="form-layout" style="margin-top:28px">
        <div class="form">
          <section class="panel">
            <div class="panel-head"><h2>1 · Create a token</h2></div>
            <div class="panel-body">
              <p class="note">${input.tokens.length ? `You have ${input.tokens.length} token${input.tokens.length === 1 ? "" : "s"}. Create another if you no longer have the value; the old one keeps working until you revoke it.` : "Tokens are shown once and stored only as a hash."}</p>
              <div class="actions"><a class="btn secondary small" href="${u("/tokens")}">Open tokens</a></div>
            </div>
          </section>
          <section class="panel">
            <div class="panel-head"><h2>2 · Publish a folder</h2></div>
            <div class="panel-body">
              <p class="note">Run this from the Orbt checkout and replace the folder and token.</p>
              <div class="cmd"><code>${escapeHtml(command)}</code>${copy(command)}</div>
              <p class="note">node_modules, .git, dist, build, .next, target, .env and similar are skipped automatically.</p>
            </div>
          </section>
          <section class="panel">
            <div class="panel-head"><h2>3 · Let someone clone it</h2></div>
            <div class="panel-body">
              <p class="note">Every project page shows this for the version you are viewing, and the archive is a snapshot with no dependencies.</p>
              <div class="cmd"><code>${escapeHtml(clone)}</code>${copy(clone)}</div>
            </div>
          </section>
        </div>
        <aside class="help">
          <h2>Good to know</h2>
          <ul>
            <li>The same commands work in PowerShell, Terminal and Git Bash.</li>
            <li>A token acts as you. Revoke it on the tokens page if it leaks.</li>
            <li>Publishing again adds a version; it never overwrites the old one.</li>
            <li>History, compare and branch merges live on each project's History page.</li>
          </ul>
        </aside>
      </div>`,
  })
}

export function historyPage(input: {
  user: User | null
  project: Project
  versions: Version[]
  branches: Branch[]
}): string {
  const base = u(`/@${encodeURIComponent(input.project.ownerHandle)}/${encodeURIComponent(input.project.slug)}`)
  const owner = input.user?.id === input.project.ownerID
  const options = input.versions
    .map(
      (version) =>
        `<option value="${version.number}">v${version.number} · ${escapeHtml(version.branch)} · ${escapeHtml(version.message || "no message")}</option>`,
    )
    .join("")
  const rows = input.versions
    .map(
      (version) => `<div class="row">
        <span>v${version.number}</span>
        <span>${escapeHtml(version.message || "No message")}</span>
        <span class="meta">${escapeHtml(version.branch)}</span>
        <span class="meta">${version.fileCount} files · ${size(version.totalBytes)}</span>
        <a class="inline" href="${base}/v/${version.number}">${date(version.timeCreated)}</a>
      </div>`,
    )
    .join("")
  const branchRows = input.branches.length
    ? input.branches
        .map((branch) => {
          const head = input.versions.find((version) => version.id === branch.headVersionID)
          return `<div class="row">
            <span>${escapeHtml(branch.name)}</span>
            <span>${head ? `v${head.number} · ${escapeHtml(head.message || "no message")}` : "No versions yet"}</span>
            <span class="meta">${branch.fromVersionID ? "branched" : "root"}</span>
            <span class="meta">${date(branch.timeCreated)}</span>
            <a class="inline" href="${base}?branch=${encodeURIComponent(branch.name)}">Open</a>
          </div>`
        })
        .join("")
    : `<p class="note">This project has one branch, main.</p>`
  const branchOptions = input.branches
    .filter((branch) => branch.headVersionID)
    .map((branch) => `<option value="${escapeHtml(branch.name)}">${escapeHtml(branch.name)}</option>`)
    .join("")

  return layout({
    title: `History · ${input.project.name}`,
    user: input.user,
    body: `<nav class="crumbs" aria-label="Breadcrumb">
        <a href="${u(`/@${encodeURIComponent(input.project.ownerHandle)}`)}">@${escapeHtml(input.project.ownerHandle)}</a>
        <span aria-hidden="true">/</span>
        <a href="${base}">${escapeHtml(input.project.slug)}</a>
        <span aria-hidden="true">/</span><span>History</span>
      </nav>
      <header class="hero">
        <p class="eyebrow">History</p>
        <h1>Versions and branches</h1>
        <p class="lead">Every upload is kept. Compare any two versions to see exactly what changed, or merge one branch into another.</p>
      </header>
      <section class="panel">
        <div class="panel-head"><h2>Compare two versions</h2><span class="meta">${input.versions.length} versions</span></div>
        <div class="panel-body">
          <form method="get" action="${base}/compare">
            <div class="field-row">
              <div class="field"><label for="from">From</label><select id="from" name="from">${options}</select></div>
              <div class="field"><label for="to">To</label><select id="to" name="to">${options}</select></div>
            </div>
            <div style="margin-top:14px"><button class="btn small" type="submit">Compare</button></div>
          </form>
        </div>
      </section>
      <div class="stack">
        <section class="panel">
          <div class="panel-head"><h2>Versions</h2><span class="meta">newest first</span></div>
          <div class="panel-body">${rows ? `<div class="rows">${rows}</div>` : `<p class="note">No versions yet.</p>`}</div>
        </section>
        <section class="panel">
          <div class="panel-head"><h2>Branches</h2><span class="meta">${input.branches.length}</span></div>
          <div class="panel-body">${branchRows}</div>
        </section>
        ${
          owner
            ? `<section class="panel">
                <div class="panel-head"><h2>Merge a branch</h2><span class="meta">files are merged; both sides changing one file is a conflict</span></div>
                <div class="panel-body">
                  ${
                    input.branches.length < 2
                      ? `<p class="note">Create a second branch first. Upload a new version and choose New branch.</p>`
                      : `<form method="get" action="${base}/merge">
                          <div class="field-row">
                            <div class="field"><label for="merge-from">Bring in</label><select id="merge-from" name="from">${branchOptions}</select></div>
                            <div class="field"><label for="merge-into">Into</label><select id="merge-into" name="into">${branchOptions}</select></div>
                          </div>
                          <div style="margin-top:14px"><button class="btn small" type="submit">Review merge</button></div>
                        </form>`
                  }
                </div>
              </section>
              <section class="panel">
                <div class="panel-head"><h2>Create a branch</h2><span class="meta">from any version</span></div>
                <div class="panel-body">
                  <form method="post" action="${base}/branches">
                    <div class="field-row">
                      <div class="field"><label for="branch-name">Name</label><input id="branch-name" name="name" type="text" maxlength="40" placeholder="feature-name"></div>
                      <div class="field"><label for="branch-from">From version</label><select id="branch-from" name="from">${options}</select></div>
                    </div>
                    <div style="margin-top:14px"><button class="btn small" type="submit">Create branch</button></div>
                  </form>
                </div>
              </section>`
            : ""
        }
      </div>`,
  })
}

export function comparePage(input: {
  user: User | null
  project: Project
  from: Version
  to: Version
  changes: FileChange[]
  diffs: Array<{ change: FileChange; diff: { lines: DiffLine[]; truncated: boolean } | null }>
}): string {
  const base = u(`/@${encodeURIComponent(input.project.ownerHandle)}/${encodeURIComponent(input.project.slug)}`)
  const counts = input.changes.reduce(
    (totals, change) => ({ ...totals, [change.status]: (totals[change.status] ?? 0) + 1 }),
    {} as Record<string, number>,
  )
  const summary = input.changes.filter((change) => change.status !== "same")
  const list = summary.length
    ? `<div class="rows">${summary
        .map(
          (change) => `<div class="row">
            <span>${escapeHtml(change.path)}</span>
            <span class="meta">${change.status === "added" ? "added" : change.status === "removed" ? "removed" : "changed"}</span>
            <span class="meta">${input.from.branch} → ${input.to.branch}</span>
            <span class="meta">v${input.from.number} → v${input.to.number}</span>
            <span></span>
          </div>`,
        )
        .join("")}</div>`
    : `<p class="note">These two versions have identical files.</p>`

  const rendered = input.diffs
    .map(({ change, diff }) => {
      const body = !diff
        ? `<p class="note">This file is binary, not text, or too large to diff here.</p>`
        : `<div class="diff">${diff.lines
            .map(
              (line) =>
                `<div class="${line.kind}"><span>${line.kind === "add" ? "+" : line.kind === "remove" ? "−" : " "}</span><span>${escapeHtml(line.text)}</span></div>`,
            )
            .join("")}</div>${diff.truncated ? `<p class="note">This file is very large, so only the first changes are shown.</p>` : ""}`
      return `<section class="panel">
        <div class="panel-head"><h2>${escapeHtml(change.path)}</h2><span class="meta">changed</span></div>
        <div class="panel-body">${body}</div>
      </section>`
    })
    .join("")

  return layout({
    title: `Compare v${input.from.number} and v${input.to.number}`,
    user: input.user,
    body: `<nav class="crumbs" aria-label="Breadcrumb">
        <a href="${base}">${escapeHtml(input.project.name)}</a>
        <span aria-hidden="true">/</span><a href="${base}/history">History</a>
      </nav>
      <header class="hero">
        <p class="eyebrow">Compare</p>
        <h1>v${input.from.number} → v${input.to.number}</h1>
        <p class="lead">${counts.added ?? 0} added · ${counts.changed ?? 0} changed · ${counts.removed ?? 0} removed</p>
      </header>
      <div class="stack">${list}${rendered}</div>`,
  })
}

export function mergePage(input: {
  user: User
  project: Project
  source: Branch
  target: Branch
  plan: Array<{ path: string; action: string }>
  baseVersionID: string | null
}): string {
  const base = u(`/@${encodeURIComponent(input.project.ownerHandle)}/${encodeURIComponent(input.project.slug)}`)
  const action = (kind: string) =>
    kind === "conflict" ? "both changed" : kind === "take" ? `take ${escapeHtml(input.source.name)}` : kind === "remove" ? "delete" : "keep"
  const conflicts = input.plan.filter((entry) => entry.action === "conflict")
  const rows = input.plan
    .filter((entry) => entry.action !== "keep")
    .map((entry) => {
      const resolve =
        entry.action === "conflict"
          ? `<label class="inline"><input type="checkbox" name="source" value="${escapeHtml(entry.path)}"> take ${escapeHtml(input.source.name)}</label>`
          : `<span class="meta">${action(entry.action)}</span>`
      return `<div class="row">
        <span>${escapeHtml(entry.path)}</span>
        <span class="meta">${action(entry.action)}</span>
        <span>${resolve}</span>
        <span></span><span></span>
      </div>`
    })
    .join("")

  return layout({
    title: `Merge ${input.source.name} into ${input.target.name}`,
    user: input.user,
    body: `<nav class="crumbs" aria-label="Breadcrumb">
        <a href="${base}">${escapeHtml(input.project.name)}</a>
        <span aria-hidden="true">/</span><a href="${base}/history">History</a>
      </nav>
      <header class="hero">
        <p class="eyebrow">Merge</p>
        <h1>${escapeHtml(input.source.name)} → ${escapeHtml(input.target.name)}</h1>
        <p class="lead">${input.baseVersionID ? "Merging from the last version both branches share." : "These branches share no version, so every file is compared from empty."} Files each side changed differently are conflicts; leave a box unticked to keep ${escapeHtml(input.target.name)}.</p>
      </header>
      <form method="post" action="${base}/merge?from=${encodeURIComponent(input.source.name)}&into=${encodeURIComponent(input.target.name)}">
        <section class="panel">
          <div class="panel-head"><h2>What the merge changes</h2><span class="meta">${conflicts.length} conflict${conflicts.length === 1 ? "" : "s"}</span></div>
          <div class="panel-body">
            ${input.plan.every((entry) => entry.action === "keep") ? `<p class="note">Nothing to merge: ${escapeHtml(input.target.name)} already contains everything in ${escapeHtml(input.source.name)}.</p>` : `<div class="rows">${rows}</div>`}
          </div>
        </section>
        <div class="actions" style="margin-top:18px">
          <button class="btn" type="submit">Merge into ${escapeHtml(input.target.name)}</button>
          <a class="btn secondary" href="${base}/history">Cancel</a>
        </div>
      </form>`,
  })
}

export function musicPage(input: {
  user: User | null
  tracks: MusicTrack[]
  currentGenre?: string
  origin?: string
}): string {
  const genres = [
    { id: "all", label: "All Moods" },
    { id: "lofi", label: "Lofi Beats" },
    { id: "synthwave", label: "Synthwave" },
    { id: "ambient", label: "Deep Ambient" },
    { id: "chillhop", label: "Chillhop" },
  ]
  const current = input.currentGenre ?? "all"

  const genrePills = genres
    .map((g) => {
      const href = g.id === "all" ? u("/music") : u(`/music?genre=${g.id}`)
      const active = current === g.id || (g.id === "all" && !input.currentGenre)
      return `<a class="pill"${active ? ' data-active="true"' : ""} href="${href}">${escapeHtml(g.label)}</a>`
    })
    .join("")

  const trackCards =
    input.tracks.length === 0
      ? `<div class="card" style="padding: 36px; text-align: center; color: var(--text-faint);">
          <p>No tracks uploaded in this genre yet. Be the first to publish a track below!</p>
         </div>`
      : input.tracks
          .map((t) => {
            const streamUrl = u(`/api/music/tracks/${t.id}/stream`)
            const createdDate = date(t.timeCreated)
            return `
            <div class="card music-card" data-track-id="${escapeHtml(t.id)}" data-stream-url="${streamUrl}" data-title="${escapeHtml(t.title)}" data-artist="${escapeHtml(t.artist)}">
              <div class="music-card-header">
                <div class="vinyl-disc">
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5">
                    <circle cx="12" cy="12" r="10" stroke="currentColor"/>
                    <circle cx="12" cy="12" r="4" stroke="currentColor"/>
                    <circle cx="12" cy="12" r="1.5" fill="currentColor"/>
                  </svg>
                </div>
                <div class="music-meta">
                  <h3 class="track-title">${escapeHtml(t.title)}</h3>
                  <p class="track-artist">${escapeHtml(t.artist)}</p>
                </div>
                <button class="btn-play-track" aria-label="Play ${escapeHtml(t.title)}" onclick="playTrack('${escapeHtml(t.id)}', '${escapeHtml(t.title)}', '${escapeHtml(t.artist)}', '${streamUrl}')">
                  <svg class="play-icon" viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3"/>
                  </svg>
                  <svg class="pause-icon" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" style="display:none;">
                    <rect x="6" y="4" width="4" height="16"/>
                    <rect x="14" y="4" width="4" height="16"/>
                  </svg>
                </button>
              </div>
              <div class="music-card-footer">
                <span class="chip" data-kind="${escapeHtml(t.genre)}">${escapeHtml(t.genre)}</span>
                <span class="meta">${t.plays} play${t.plays === 1 ? "" : "s"}</span>
                <span class="meta faint">${createdDate}</span>
                <a href="${streamUrl}" download="${escapeHtml(t.title)}.mp3" class="btn quiet small" title="Download track" style="margin-left: auto;">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                  </svg>
                  MP3
                </a>
              </div>
            </div>`
          })
          .join("")

  const body = `
  <div class="stack-lg">
    <div class="hero">
      <div class="eyebrow">Audio & Atmosphere</div>
      <h1>Focus Music Lounge</h1>
      <p class="lead">Curated soundscapes engineered for deep work and high flow state. Stream online, sync automatically with your Orbt Desktop IDE & CLI, or share your own beats.</p>
      <div class="actions">
        <button class="btn" onclick="document.getElementById('upload-music-drawer').style.display = 'block'">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
          Upload Track
        </button>
        <span class="meta faint">Supported: MP3, WAV, OGG · Max 50 MB per track</span>
      </div>
    </div>

    <!-- Upload Drawer / Modal -->
    <div id="upload-music-drawer" class="card" style="display:none; border: 1px solid var(--link); background: var(--surface-2); padding: 24px; border-radius: var(--radius-md); margin-bottom: 24px;">
      <div class="between" style="margin-bottom: 16px;">
        <h3>Upload Audio Track to Hub</h3>
        <button class="btn quiet small" onclick="document.getElementById('upload-music-drawer').style.display = 'none'">Close</button>
      </div>
      <form id="music-upload-form" method="post" action="${u("/api/music/tracks")}" enctype="multipart/form-data" class="stack" onsubmit="handleMusicUpload(event)">
        <div class="grid" style="grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px;">
          <div>
            <label class="eyebrow" style="display:block; margin-bottom: 6px;">Audio File</label>
            <input type="file" name="audio" accept="audio/*,.mp3,.wav,.ogg" required style="width: 100%; font-size: 13px;" />
          </div>
          <div>
            <label class="eyebrow" style="display:block; margin-bottom: 6px;">Title</label>
            <input type="text" name="title" placeholder="e.g. Midnight Horizon" required style="width: 100%;" />
          </div>
          <div>
            <label class="eyebrow" style="display:block; margin-bottom: 6px;">Artist / Creator</label>
            <input type="text" name="artist" placeholder="e.g. Synth Lab" required style="width: 100%;" />
          </div>
          <div>
            <label class="eyebrow" style="display:block; margin-bottom: 6px;">Mood / Genre</label>
            <select name="genre" style="width: 100%;">
              <option value="lofi">Lofi</option>
              <option value="synthwave">Synthwave</option>
              <option value="ambient" selected>Ambient</option>
              <option value="chillhop">Chillhop</option>
            </select>
          </div>
        </div>
        <div class="actions" style="margin-top: 10px;">
          <button type="submit" class="btn" id="upload-btn-submit">Publish Track</button>
          <span id="upload-status" class="meta faint"></span>
        </div>
      </form>
    </div>

    <div class="feed-head">
      <div class="row">${genrePills}</div>
      <div class="meta faint">${input.tracks.length} track${input.tracks.length === 1 ? "" : "s"} available</div>
    </div>

    <div class="grid" style="grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px;">
      ${trackCards}
    </div>
  </div>

  <!-- Persistent Player Bar -->
  <div id="hub-audio-player" style="position: fixed; bottom: 0; left: 0; right: 0; z-index: 100; background: var(--surface-2); border-top: 1px solid var(--line-strong); backdrop-filter: blur(16px); padding: 12px 24px; display: none; box-shadow: 0 -4px 20px rgba(0,0,0,0.4);">
    <div class="wrap" style="display: flex; align-items: center; justify-content: space-between; gap: 20px;">
      <div style="display: flex; align-items: center; gap: 14px; min-width: 200px;">
        <div id="player-vinyl" style="width: 36px; height: 36px; border-radius: 50%; background: #18181b; border: 2px solid #3f3f46; display: flex; align-items: center; justify-content: center;">
          <div style="width: 10px; height: 10px; border-radius: 50%; background: #60a5fa;"></div>
        </div>
        <div>
          <div id="player-title" style="font-weight: 600; font-size: 14px; color: var(--text-strong);">No track selected</div>
          <div id="player-artist" style="font-size: 12px; color: var(--text-weak);">-</div>
        </div>
      </div>
      <div style="display: flex; flex-direction: column; align-items: center; gap: 4px; flex: 1; max-width: 500px;">
        <div style="display: flex; align-items: center; gap: 16px;">
          <button class="btn quiet small" onclick="togglePlayerAudio()" id="btn-player-toggle" style="width: 36px; height: 36px; border-radius: 50%; background: var(--ink); color: var(--ink-text); display: flex; align-items: center; justify-content: center;">
            <svg id="player-play-icon" viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
            <svg id="player-pause-icon" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" style="display:none;"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
          </button>
        </div>
        <div style="display: flex; align-items: center; gap: 10px; width: 100%;">
          <span id="player-current-time" style="font-family: var(--mono); font-size: 11px; color: var(--text-faint);">0:00</span>
          <input type="range" id="player-seek" min="0" max="100" value="0" style="flex: 1; height: 4px; cursor: pointer;" oninput="seekPlayerAudio(this.value)" />
          <span id="player-duration" style="font-family: var(--mono); font-size: 11px; color: var(--text-faint);">0:00</span>
        </div>
      </div>
      <div style="display: flex; align-items: center; gap: 10px; min-width: 150px; justify-content: flex-end;">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
        <input type="range" min="0" max="1" step="0.05" value="0.8" style="width: 80px; height: 4px;" oninput="setPlayerVolume(this.value)" />
      </div>
    </div>
  </div>
  <audio id="global-audio-element" preload="none"></audio>
  <script>
    let currentTrackID = null;
    const audio = document.getElementById('global-audio-element');
    const playerBar = document.getElementById('hub-audio-player');
    const playIcon = document.getElementById('player-play-icon');
    const pauseIcon = document.getElementById('player-pause-icon');
    const titleEl = document.getElementById('player-title');
    const artistEl = document.getElementById('player-artist');
    const seekEl = document.getElementById('player-seek');
    const currentEl = document.getElementById('player-current-time');
    const durationEl = document.getElementById('player-duration');

    function fmtTime(s) {
      if (isNaN(s)) return '0:00';
      const m = Math.floor(s / 60);
      const sec = Math.floor(s % 60);
      return m + ':' + (sec < 10 ? '0' : '') + sec;
    }

    function playTrack(id, title, artist, url) {
      if (currentTrackID === id) {
        togglePlayerAudio();
        return;
      }
      currentTrackID = id;
      titleEl.innerText = title;
      artistEl.innerText = artist;
      playerBar.style.display = 'block';
      audio.src = url;
      audio.play().catch(e => console.log(e));
      updatePlayIcons(true);
    }

    function togglePlayerAudio() {
      if (audio.paused) {
        audio.play().catch(e => console.log(e));
        updatePlayIcons(true);
      } else {
        audio.pause();
        updatePlayIcons(false);
      }
    }

    function updatePlayIcons(playing) {
      playIcon.style.display = playing ? 'none' : 'block';
      pauseIcon.style.display = playing ? 'block' : 'none';
      document.querySelectorAll('.btn-play-track').forEach(btn => {
        const pIcon = btn.querySelector('.play-icon');
        const sIcon = btn.querySelector('.pause-icon');
        pIcon.style.display = 'block';
        sIcon.style.display = 'none';
      });
      if (currentTrackID) {
        const card = document.querySelector('.music-card[data-track-id="' + currentTrackID + '"]');
        if (card) {
          card.querySelector('.play-icon').style.display = playing ? 'none' : 'block';
          card.querySelector('.pause-icon').style.display = playing ? 'block' : 'none';
        }
      }
    }

    audio.addEventListener('timeupdate', () => {
      if (!isNaN(audio.duration) && audio.duration > 0) {
        seekEl.value = (audio.currentTime / audio.duration) * 100;
        currentEl.innerText = fmtTime(audio.currentTime);
        durationEl.innerText = fmtTime(audio.duration);
      }
    });

    audio.addEventListener('ended', () => {
      updatePlayIcons(false);
    });

    function seekPlayerAudio(pct) {
      if (!isNaN(audio.duration)) {
        audio.currentTime = (pct / 100) * audio.duration;
      }
    }

    function setPlayerVolume(v) {
      audio.volume = parseFloat(v);
    }

    async function handleMusicUpload(e) {
      e.preventDefault();
      const form = e.target;
      const status = document.getElementById('upload-status');
      const btn = document.getElementById('upload-btn-submit');
      const data = new FormData(form);
      btn.disabled = true;
      status.innerText = 'Uploading track to Hub...';
      try {
        const res = await fetch(form.action, { method: 'POST', body: data });
        if (res.ok) {
          status.innerText = 'Uploaded successfully! Refreshing...';
          setTimeout(() => location.reload(), 800);
        } else {
          const err = await res.json().catch(() => ({}));
          status.innerText = 'Upload failed: ' + (err.error || 'Server error');
          btn.disabled = false;
        }
      } catch (err) {
        status.innerText = 'Network error during upload.';
        btn.disabled = false;
      }
    }
  </script>
  `

  return layout({
    title: "Focus Music Lounge",
    user: input.user,
    body,
    current: "music",
  })
}

