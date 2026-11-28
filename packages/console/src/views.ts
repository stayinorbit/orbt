import type {
  CapStatus,
  Credit,
  Member,
  Org,
  Overview,
  Reload,
  Rule,
  TokenRow,
  UsageDay,
  UsageModel,
  UsageRecord,
} from "./db"
import { compact, date, dayLabel, escapeHtml, money, timeAgo } from "./format"

/**
 * Console can be mounted under a path (the Orbt site can proxy it at /console).
 * The server sets this once at startup; every link and form action goes through `u`.
 */
let base = ""

export function setBase(value: string) {
  base = value === "/" ? "" : value.replace(/\/$/, "")
}

function u(path: string): string {
  return `${base}${path}`
}

const mark = `<svg viewBox="0 0 24 24" width="22" height="26" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="0.9"><ellipse cx="10.78" cy="13.42" rx="8.9" ry="2.9" transform="rotate(-20 10.78 13.42)"/></g><circle cx="10.78" cy="13.42" r="5.26" fill="currentColor"/><circle cx="16.7" cy="11.3" r="0.9" fill="currentColor"/></svg>`

const icon = {
  overview: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 9.5 5 6l2.5 2.5L13 3" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M10 3h3v3" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2 13h12" stroke="currentColor" stroke-width="1.3"/></svg>`,
  usage: `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="8" width="3" height="6" fill="currentColor"/><rect x="6.5" y="5" width="3" height="9" fill="currentColor"/><rect x="11" y="2" width="3" height="12" fill="currentColor"/></svg>`,
  members: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="6" cy="5.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M1.5 13.5c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M11 4.2a2.2 2.2 0 0 1 0 4.3M12 9.8c1.6.4 2.6 1.7 2.6 3.7" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>`,
  credits: `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.8" y="3.5" width="12.4" height="9" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M1.8 6.5h12.4" stroke="currentColor" stroke-width="1.3"/><path d="M4 10h3" stroke="currentColor" stroke-width="1.3"/></svg>`,
  rules: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 14 5v4.2c0 3-2.5 4.6-6 5.9-3.5-1.3-6-2.9-6-5.9V5z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="m5.6 7.8 1.7 1.7 3.2-3.3" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>`,
  tokens: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.2" cy="8" r="2.7" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 8h6M11.6 8v2.6" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>`,
  settings: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 1.6v1.8M8 12.6v1.8M1.6 8h1.8M12.6 8h1.8M3.5 3.5l1.3 1.3M11.2 11.2l1.3 1.3M12.5 3.5l-1.3 1.3M4.8 11.2l-1.3 1.3" stroke="currentColor" stroke-width="1.3"/></svg>`,
  plus: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.5"/></svg>`,
  arrow: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M9 4.5 12.5 8 9 11.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
}

const css = `
:root {
  color-scheme: dark;
  --bg: #101010;
  --panel: #161616;
  --panel-2: #1b1b1b;
  --panel-3: #232323;
  --line: #282828;
  --line-weak: #202020;
  --text: #e9e9ec;
  --text-strong: #fbfbfc;
  --text-weak: #a8a8b0;
  --text-muted: #7d7d87;
  --text-faint: #5c5c66;
  --brand: #fab283;
  --brand-ink: #16100b;
  --brand-dim: rgba(250, 178, 131, 0.12);
  --danger: #fc533a;
  --danger-dim: rgba(255, 107, 87, 0.12);
  --ok: #6fd39a;
  --ok-dim: rgba(111, 211, 154, 0.12);
  --warn: #e7c26a;
  --warn-dim: rgba(231, 194, 106, 0.12);
  --mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --sans: "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --radius: 10px;
  --side: 236px;
  --ease: cubic-bezier(0.23, 1, 0.32, 1);
}

* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0; min-height: 100vh;
  background:
    radial-gradient(1200px 500px at 18% -20%, rgba(250, 178, 131, 0.055), transparent 62%),
    var(--bg);
  color: var(--text);
  font-family: var(--sans); font-size: 14px; line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}
a { color: inherit; text-decoration: none; }
button, input, select, textarea { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 4px; }
h1, h2, h3, h4 { margin: 0; font-weight: 600; letter-spacing: -0.02em; color: var(--text-strong); }
h1 { font-size: 22px; }
h2 { font-size: 15px; }
h3 { font-size: 13px; font-weight: 500; }
p { margin: 0; }
code, pre, kbd, .mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }
ul, dl, dd, dt { margin: 0; padding: 0; }
ul { list-style: none; }
.num { font-family: var(--mono); font-variant-numeric: tabular-nums; letter-spacing: -0.01em; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

/* App shell ------------------------------------------------------------- */
.app { display: grid; grid-template-columns: var(--side) minmax(0, 1fr); min-height: 100vh; }
.side {
  position: sticky; top: 0; align-self: start; height: 100vh;
  display: flex; flex-direction: column; gap: 20px;
  padding: 18px 14px;
  border-inline-end: 1px solid var(--line-weak);
  background: linear-gradient(180deg, rgba(23, 23, 26, 0.72), rgba(10, 10, 11, 0.4));
}
.brand { display: inline-flex; align-items: center; gap: 9px; padding: 4px 8px; color: var(--brand); }
.brand .word { font-family: var(--mono); font-size: 13px; font-weight: 600; letter-spacing: 0.22em; color: var(--text-strong); }
.brand .word em { font-style: normal; color: var(--text-faint); font-weight: 400; }
.org {
  display: grid; gap: 2px; padding: 10px 12px;
  background: var(--panel); border: 1px solid var(--line-weak); border-radius: var(--radius);
}
.org .name { font-size: 13px; font-weight: 600; color: var(--text-strong); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.org .slug { font-family: var(--mono); font-size: 11px; color: var(--text-faint); }
nav.side-nav { display: grid; gap: 1px; }
nav.side-nav a {
  display: flex; align-items: center; gap: 10px;
  height: 34px; padding: 0 10px; border-radius: 7px;
  color: var(--text-muted); font-size: 13px;
  transition: background 140ms var(--ease), color 140ms var(--ease);
}
nav.side-nav a svg { width: 15px; height: 15px; flex: none; opacity: 0.9; }
nav.side-nav a:hover { background: var(--panel-2); color: var(--text); }
nav.side-nav a[aria-current="page"] { background: var(--panel-3); color: var(--text-strong); box-shadow: inset 0 0 0 1px var(--line); }
nav.side-nav a[aria-current="page"] svg { color: var(--brand); opacity: 1; }
.side-foot { margin-top: auto; display: grid; gap: 8px; padding: 12px 10px 4px; border-top: 1px solid var(--line-weak); }
.who { display: flex; align-items: center; gap: 9px; }
.who .avatar {
  width: 26px; height: 26px; display: grid; place-items: center; flex: none;
  border-radius: 6px; background: var(--brand-dim); color: var(--brand);
  font-family: var(--mono); font-size: 11px; font-weight: 600; text-transform: uppercase;
}
.who .meta { display: grid; line-height: 1.25; min-width: 0; }
.who .handle { font-size: 12px; color: var(--text); overflow: hidden; text-overflow: ellipsis; }
.who .role { font-family: var(--mono); font-size: 10px; color: var(--text-faint); text-transform: uppercase; letter-spacing: 0.08em; }

main.main { min-width: 0; display: flex; flex-direction: column; }
.top {
  position: sticky; top: 0; z-index: 10;
  display: flex; align-items: flex-end; justify-content: space-between; gap: 18px;
  padding: 20px 28px 16px;
  border-bottom: 1px solid var(--line-weak);
  background: color-mix(in srgb, var(--bg) 82%, transparent);
  backdrop-filter: blur(14px) saturate(1.2);
}
.top .headline { display: grid; gap: 3px; min-width: 0; }
.top .eyebrow { font-family: var(--mono); font-size: 10px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--text-faint); }
.top .sub { color: var(--text-muted); font-size: 12.5px; }
.top .actions { display: flex; align-items: center; gap: 8px; flex: none; }
.content { padding: 22px 28px 56px; display: grid; gap: 18px; align-content: start; max-width: 1320px; width: 100%; }

/* Buttons and controls --------------------------------------------------- */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  height: 32px; padding: 0 13px; border-radius: 7px; border: 1px solid var(--line);
  background: var(--panel-2); color: var(--text);
  font-size: 12.5px; font-weight: 500; cursor: pointer; white-space: nowrap;
  transition: background 140ms var(--ease), border-color 140ms var(--ease), transform 140ms var(--ease);
}
.btn svg { width: 14px; height: 14px; }
.btn:hover { background: var(--panel-3); border-color: #333; }
.btn:active { transform: translateY(1px); }
.btn.primary { background: var(--brand); border-color: var(--brand); color: var(--brand-ink); font-weight: 600; }
.btn.primary:hover { background: #ffc39a; border-color: #ffc39a; }
.btn.ghost { background: transparent; }
.btn.danger { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 34%, var(--line)); background: var(--danger-dim); }
.btn.danger:hover { background: color-mix(in srgb, var(--danger) 20%, transparent); }
.btn.small { height: 26px; padding: 0 9px; font-size: 11.5px; border-radius: 6px; }
.btn.link { height: auto; padding: 0; border: 0; background: none; color: var(--text-muted); font-weight: 400; }
.btn.link:hover { color: var(--text); background: none; }
.btn[disabled] { opacity: 0.45; cursor: not-allowed; }

.field { display: grid; gap: 5px; min-width: 0; }
.field > label { font-family: var(--mono); font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-faint); }
.input, select.input, textarea.input {
  height: 34px; padding: 0 10px; width: 100%;
  border: 1px solid var(--line); border-radius: 7px; background: var(--panel);
  color: var(--text); font-size: 13px;
  transition: border-color 140ms var(--ease), background 140ms var(--ease);
}
.input:hover { border-color: #333; }
.input:focus { outline: none; border-color: var(--brand); background: var(--panel-2); }
textarea.input { height: auto; padding: 9px 10px; resize: vertical; }
select.input { appearance: none; padding-inline-end: 26px; background-image: linear-gradient(45deg, transparent 50%, var(--text-faint) 50%), linear-gradient(135deg, var(--text-faint) 50%, transparent 50%); background-position: calc(100% - 15px) 14px, calc(100% - 10px) 14px; background-size: 5px 5px; background-repeat: no-repeat; }
.hint { font-size: 11.5px; color: var(--text-faint); }
.row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }

/* Cards ------------------------------------------------------------------ */
.card {
  background: linear-gradient(180deg, rgba(23, 23, 26, 0.86), rgba(18, 18, 20, 0.92));
  border: 1px solid var(--line-weak); border-radius: var(--radius);
  padding: 16px;
}
.card.pad-0 { padding: 0; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.card-head .title { display: grid; gap: 2px; }
.card-head .title span { font-size: 11.5px; color: var(--text-faint); }

.stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.stat {
  position: relative; overflow: hidden;
  padding: 14px 15px 13px; border: 1px solid var(--line-weak); border-radius: var(--radius);
  background: linear-gradient(180deg, rgba(23, 23, 26, 0.88), rgba(16, 16, 19, 0.94));
}
.stat::after {
  content: ""; position: absolute; inset-block-start: 0; inset-inline: 0; height: 1px;
  background: linear-gradient(90deg, transparent, rgba(250, 178, 131, 0.5), transparent);
  opacity: 0.5;
}
.stat .label { display: flex; align-items: center; gap: 6px; font-family: var(--mono); font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--text-faint); }
.stat .value { margin-top: 9px; font-family: var(--mono); font-size: 25px; line-height: 1.1; letter-spacing: -0.03em; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.stat .value.accent { color: var(--brand); }
.stat .hint { margin-top: 6px; font-size: 11.5px; color: var(--text-faint); }
.stat .hint b { color: var(--text-weak); font-weight: 500; }

/* Chart ------------------------------------------------------------------ */
.chart { display: grid; gap: 10px; }
.chart-bars {
  display: flex; align-items: stretch; gap: 3px; height: 150px;
  border-bottom: 1px solid var(--line-weak);
}
.chart-bars .bar {
  flex: 1 1 0; min-width: 2px; display: flex; align-items: flex-end;
  background: transparent; border-radius: 2px 2px 0 0;
  transition: background 120ms var(--ease);
}
.chart-bars .bar i {
  display: block; width: 100%; min-height: 2px; border-radius: 2px 2px 0 0;
  background: linear-gradient(180deg, var(--brand), rgba(250, 178, 131, 0.45));
  opacity: 0.82;
}
.chart-bars .bar.empty i { background: var(--line); opacity: 1; }
.chart-bars .bar:hover i, .chart-bars .bar:focus i { opacity: 1; }
.chart-axis { display: flex; justify-content: space-between; font-family: var(--mono); font-size: 10px; color: var(--text-faint); }
.chart-axis .mid { display: flex; gap: 26px; }

/* Tables ----------------------------------------------------------------- */
.table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.table th {
  padding: 9px 12px; text-align: start; font-family: var(--mono); font-weight: 500;
  font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-faint);
  border-bottom: 1px solid var(--line-weak); white-space: nowrap;
}
.table td { padding: 11px 12px; border-bottom: 1px solid var(--line-weak); vertical-align: middle; }
.table tr:last-child td { border-bottom: 0; }
.table tbody tr { transition: background 120ms var(--ease); }
.table tbody tr:hover { background: rgba(255, 255, 255, 0.018); }
.table .right, .table th.right { text-align: end; }
.table .strong { color: var(--text-strong); font-weight: 500; }
.table .dim { color: var(--text-muted); }
.table .model { display: flex; flex-direction: column; gap: 1px; }
.table .model .provider { font-family: var(--mono); font-size: 10px; color: var(--text-faint); }
.table .model .name { color: var(--text-strong); }

.badge {
  display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 7px;
  border-radius: 5px; border: 1px solid var(--line); background: var(--panel-2);
  font-family: var(--mono); font-size: 10px; letter-spacing: 0.04em; color: var(--text-weak);
  text-transform: uppercase; white-space: nowrap;
}
.badge.ok { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 30%, var(--line)); background: var(--ok-dim); }
.badge.warn { color: var(--warn); border-color: color-mix(in srgb, var(--warn) 30%, var(--line)); background: var(--warn-dim); }
.badge.danger { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 30%, var(--line)); background: var(--danger-dim); }
.badge.brand { color: var(--brand); border-color: color-mix(in srgb, var(--brand) 30%, var(--line)); background: var(--brand-dim); }

/* Progress --------------------------------------------------------------- */
.progress { height: 6px; width: 100%; border-radius: 999px; background: var(--panel-3); overflow: hidden; }
.progress i { display: block; height: 100%; border-radius: inherit; background: var(--brand); }
.progress.hot i { background: var(--warn); }
.progress.full i { background: var(--danger); }

/* Empty ------------------------------------------------------------------ */
.empty { display: grid; justify-items: center; gap: 8px; padding: 44px 20px; text-align: center; }
.empty .glyph { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel-2); color: var(--text-faint); }
.empty h3 { color: var(--text); font-size: 13.5px; font-weight: 500; }
.empty p { color: var(--text-muted); font-size: 12.5px; max-width: 420px; }
.empty .btn { margin-top: 6px; }

/* Auth ------------------------------------------------------------------- */
.auth { min-height: 100vh; display: grid; place-items: center; padding: 32px 20px; }
.auth-card { width: 100%; max-width: 400px; display: grid; gap: 16px; padding: 26px; border: 1px solid var(--line-weak); border-radius: 14px; background: linear-gradient(180deg, rgba(23, 23, 26, 0.92), rgba(14, 14, 16, 0.96)); box-shadow: 0 30px 80px -40px rgba(0, 0, 0, 0.9); }
.auth-brand { display: flex; align-items: center; gap: 10px; color: var(--brand); }
.auth-brand .word { font-family: var(--mono); font-size: 13px; letter-spacing: 0.22em; color: var(--text-strong); font-weight: 600; }
.auth-brand .word em { font-style: normal; color: var(--text-faint); font-weight: 400; }
.auth h1 { font-size: 19px; }
.auth .sub { color: var(--text-muted); font-size: 12.5px; }
.auth form { display: grid; gap: 12px; }
.auth .foot { font-size: 12px; color: var(--text-faint); }

.notice {
  display: flex; gap: 9px; padding: 10px 12px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--panel-2); color: var(--text-weak); font-size: 12.5px;
}
.notice.error { border-color: color-mix(in srgb, var(--danger) 32%, var(--line)); background: var(--danger-dim); color: #ffc4bb; }
.notice.ok { border-color: color-mix(in srgb, var(--ok) 28%, var(--line)); background: var(--ok-dim); color: #bff3d3; }
.notice.warn { border-color: color-mix(in srgb, var(--warn) 28%, var(--line)); background: var(--warn-dim); color: #f3e3b3; }
.notice code { color: var(--text-strong); word-break: break-all; }

/* Code ------------------------------------------------------------------- */
pre.code {
  margin: 0; padding: 12px 14px; border-radius: 8px; border: 1px solid var(--line-weak);
  background: #0d0d0d; color: var(--text-weak); overflow-x: auto;
  font-size: 11.5px; line-height: 1.65;
}
pre.code .accent { color: var(--brand); }
.inline-code { padding: 1px 5px; border-radius: 4px; background: var(--panel-3); border: 1px solid var(--line-weak); font-size: 11.5px; color: var(--text); }

/* Misc ------------------------------------------------------------------- */
.section-title { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.section-title p { color: var(--text-faint); font-size: 12px; }
.stack { display: grid; gap: 12px; }
.divider { height: 1px; background: var(--line-weak); }
.kv { display: grid; gap: 9px; }
.kv .item { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 12.5px; }
.kv .item dt { color: var(--text-muted); }
.kv .item dd { color: var(--text); font-family: var(--mono); font-variant-numeric: tabular-nums; }
.list { display: grid; }
.list .item { display: flex; align-items: center; gap: 12px; padding: 11px 0; border-bottom: 1px solid var(--line-weak); }
.list .item:last-child { border-bottom: 0; }
.list .item .grow { min-width: 0; flex: 1; display: grid; gap: 2px; }
.list .item .name { font-size: 12.5px; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.list .item .meta { font-size: 11px; color: var(--text-faint); }
.pill-row { display: flex; gap: 6px; flex-wrap: wrap; }
.spacer { flex: 1; }
.muted { color: var(--text-muted); }
.faint { color: var(--text-faint); }
.danger-text { color: var(--danger); }
.ok-text { color: var(--ok); }
.nowrap { white-space: nowrap; }
details.disclose summary { cursor: pointer; color: var(--text-muted); font-size: 12px; }
details.disclose[open] summary { margin-bottom: 10px; }

@media (max-width: 1080px) {
  .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .grid-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 860px) {
  .app { grid-template-columns: 1fr; }
  .side { position: static; height: auto; flex-direction: row; flex-wrap: wrap; align-items: center; gap: 10px; border-inline-end: 0; border-block-end: 1px solid var(--line-weak); }
  nav.side-nav { display: flex; flex-wrap: wrap; }
  .side-foot { margin: 0; border: 0; padding: 0; }
  .top { padding: 16px 18px 14px; align-items: flex-start; flex-direction: column; }
  .content { padding: 16px 18px 44px; }
  .grid-2, .grid-3 { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .stats { grid-template-columns: 1fr; }
  .top .actions { width: 100%; }
  .top .actions .btn { flex: 1; }
}
`

/* Pieces ----------------------------------------------------------------- */

function navItem(current: string, key: string, label: string): string {
  return `<a href="${u(key === "overview" ? "/" : `/${key}`)}"${current === key ? ` aria-current="page"` : ""}>${icon[key as keyof typeof icon] ?? ""}<span>${label}</span></a>`
}

function shell(input: {
  member: Member
  org: Org
  current: string
  title: string
  subtitle?: string
  eyebrow?: string
  actions?: string
  banner?: string
  body: string
}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(input.title)} · OpenCode Console</title>
<style>${css}</style>
</head>
<body>
<div class="app">
  <aside class="side">
    <a class="brand" href="${u("/")}">${mark}<span class="word">ORBT <em>CONSOLE</em></span></a>
    <div class="org">
      <span class="name">${escapeHtml(input.org.name)}</span>
      <span class="slug">/${escapeHtml(input.org.slug)} · ${escapeHtml(input.org.plan)}</span>
    </div>
    <nav class="side-nav" aria-label="Console">
      ${navItem(input.current, "overview", "Overview")}
      ${navItem(input.current, "usage", "Usage")}
      ${navItem(input.current, "members", "Members")}
      ${navItem(input.current, "credits", "Credits")}
      ${navItem(input.current, "rules", "Spend rules")}
      ${navItem(input.current, "tokens", "API tokens")}
      ${navItem(input.current, "settings", "Settings")}
    </nav>
    <div class="side-foot">
      <div class="who">
        <span class="avatar" aria-hidden="true">${escapeHtml((input.member.handle[0] ?? "?").toUpperCase())}</span>
        <span class="meta"><span class="handle">@${escapeHtml(input.member.handle)}</span><span class="role">${escapeHtml(input.member.role)}</span></span>
      </div>
      <form method="post" action="${u("/logout")}"><button class="btn link" type="submit">Sign out</button></form>
    </div>
  </aside>
  <main class="main">
    <header class="top">
      <div class="headline">
        ${input.eyebrow ? `<span class="eyebrow">${escapeHtml(input.eyebrow)}</span>` : ""}
        <h1>${escapeHtml(input.title)}</h1>
        ${input.subtitle ? `<span class="sub">${escapeHtml(input.subtitle)}</span>` : ""}
      </div>
      ${input.actions ? `<div class="actions">${input.actions}</div>` : ""}
    </header>
    <div class="content">${input.banner ?? ""}${input.body}</div>
  </main>
</div>
<script src="${u("/assets/console.js")}" defer></script>
</body>
</html>`
}

export function authShell(body: string, title: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · OpenCode Console</title>
<style>${css}</style>
</head>
<body>
<main class="auth">
  <div class="auth-card">
    <div class="auth-brand">${mark}<span class="word">ORBT <em>CONSOLE</em></span></div>
    ${body}
  </div>
</main>
</body>
</html>`
}

function notice(input: { tone?: "error" | "ok" | "warn"; text: string }): string {
  return `<div class="notice ${input.tone ?? ""}">${input.text}</div>`
}

function stat(input: { label: string; value: string; hint?: string; accent?: boolean }): string {
  return `<div class="stat">
    <div class="label">${escapeHtml(input.label)}</div>
    <div class="value${input.accent ? " accent" : ""}">${escapeHtml(input.value)}</div>
    ${input.hint ? `<div class="hint">${input.hint}</div>` : ""}
  </div>`
}

function tokenTotal(tokens: { input: number; output: number; reasoning: number; cacheRead: number; cacheWrite: number }) {
  return tokens.input + tokens.output + tokens.reasoning + tokens.cacheRead + tokens.cacheWrite
}

function barChart(days: UsageDay[]): string {
  const max = Math.max(1, ...days.map((day) => day.costMicros))
  const bars = days
    .map((day) => {
      const height = day.costMicros === 0 ? 0 : Math.max(3, Math.round((day.costMicros / max) * 100))
      const label = `${dayLabel(day.day)} · ${money(day.costMicros)} ・ ${compact(day.calls)} calls`
      return `<div class="bar${day.costMicros === 0 ? " empty" : ""}" title="${escapeHtml(label)}" tabindex="0" aria-label="${escapeHtml(label)}"><i style="height:${height}%"></i></div>`
    })
    .join("")
  const first = days[0]?.day
  const last = days.at(-1)?.day
  return `<div class="chart">
    <div class="chart-bars">${bars}</div>
    <div class="chart-axis"><span>${first ? dayLabel(first) : ""}</span><span class="mid">${last ? dayLabel(last) : ""}</span></div>
  </div>`
}

function progress(used: number, limit: number): string {
  const percent = limit <= 0 ? 100 : Math.min(100, Math.round((used / limit) * 100))
  const tone = percent >= 100 ? " full" : percent >= 80 ? " hot" : ""
  return `<div class="progress${tone}" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${percent}%"></i></div>`
}

function empty(title: string, body: string, action?: string): string {
  return `<div class="empty">
    <span class="glyph" aria-hidden="true">${icon.overview}</span>
    <h3>${escapeHtml(title)}</h3>
    <p>${escapeHtml(body)}</p>
    ${action ?? ""}
  </div>`
}

/* Auth pages ------------------------------------------------------------- */

export function loginPage(input: { error?: string; message?: string }): string {
  return authShell(
    `<h1>Sign in</h1>
    <p class="sub">Manage spend, members and model access for this workspace.</p>
    ${input.error ? notice({ tone: "error", text: escapeHtml(input.error) }) : ""}
    ${input.message ? notice({ tone: "ok", text: escapeHtml(input.message) }) : ""}
    <form method="post" action="${u("/login")}">
      <div class="field"><label for="handle">Handle</label><input class="input" id="handle" name="handle" autocomplete="username" required autofocus></div>
      <div class="field"><label for="password">Password</label><input class="input" id="password" name="password" type="password" autocomplete="current-password" required></div>
      <button class="btn primary" type="submit">Sign in</button>
    </form>
    <p class="foot">A workspace is created on the first visit. <a href="${u("/setup")}" style="color:var(--brand)">Set one up</a></p>`,
    "Sign in",
  )
}

export function setupPage(input: { error?: string; inviteRequired?: boolean }): string {
  return authShell(
    `<h1>Create your workspace</h1>
    <p class="sub">The Console keeps the management layer next to your Orbt servers: members, spend, credits and model rules.</p>
    ${input.error ? notice({ tone: "error", text: escapeHtml(input.error) }) : ""}
    <form method="post" action="${u("/setup")}">
      <div class="field"><label for="orgName">Workspace name</label><input class="input" id="orgName" name="orgName" placeholder="Acme Labs" required autofocus></div>
      <div class="field"><label for="slug">Workspace slug</label><input class="input" id="slug" name="slug" placeholder="acme" pattern="[a-z0-9][a-z0-9-]{1,39}" required></div>
      <div class="grid-2">
        <div class="field"><label for="handle">Your handle</label><input class="input" id="handle" name="handle" placeholder="nik" pattern="[a-z0-9][a-z0-9-]{1,29}" required></div>
        <div class="field"><label for="displayName">Display name</label><input class="input" id="displayName" name="displayName" placeholder="Nik" required></div>
      </div>
      <div class="field"><label for="password">Password</label><input class="input" id="password" name="password" type="password" minlength="8" autocomplete="new-password" required></div>
      ${input.inviteRequired ? `<div class="field"><label for="invite">Invite code</label><input class="input" id="invite" name="invite" required></div>` : ""}
      <button class="btn primary" type="submit">Create workspace</button>
    </form>
    <p class="foot">You become the owner. Members can be invited once the workspace exists.</p>`,
    "Create workspace",
  )
}

/* Overview --------------------------------------------------------------- */

export function overviewPage(input: {
  member: Member
  org: Org
  data: Overview
  rangeDays: number
}): string {
  const { data } = input
  const days = Array.from({ length: input.rangeDays }, (_, index) => {
    const key = new Date(Date.now() - (input.rangeDays - 1 - index) * 86_400_000).toISOString().slice(0, 10)
    return data.days.find((day) => day.day === key) ?? { day: key, costMicros: 0, calls: 0 }
  })
  const monthTokens = tokenTotal(data.month.tokens)
  const balance = data.balance.totalMicros
  const caps = data.caps
  const topModel = data.models[0]

  const models = data.models.length
    ? `<table class="table">
        <thead><tr><th>Model</th><th class="right">Calls</th><th class="right">Tokens</th><th class="right">Spend</th></tr></thead>
        <tbody>${data.models
          .map(
            (model) => `<tr>
              <td><span class="model"><span class="provider">${escapeHtml(model.providerID)}</span><span class="name">${escapeHtml(model.modelID)}${model.variant ? `<span class="faint">#${escapeHtml(model.variant)}</span>` : ""}</span></span></td>
              <td class="right num">${compact(model.calls)}</td>
              <td class="right num dim">${compact(model.tokens)}</td>
              <td class="right num strong">${money(model.costMicros)}</td>
            </tr>`,
          )
          .join("")}</tbody>
      </table>`
    : empty("No usage yet", "Sync a workspace and model spend appears here, grouped by the model that produced it.")

  const members = data.members.length
    ? `<div class="list">${data.members
        .map(
          (row) => `<div class="item">
            <span class="grow"><span class="name">@${escapeHtml(row.member)}</span><span class="meta">${compact(row.calls)} calls this week</span></span>
            <span class="num strong">${money(row.costMicros)}</span>
          </div>`,
        )
        .join("")}</div>`
    : empty("No attributed usage", "Usage entries carry the member handle that synced them.")

  const capsCard = caps.length
    ? `<div class="stack">${caps
        .map(
          (cap) => `<div class="stack" style="gap:7px">
            <div class="row" style="justify-content:space-between">
              <span style="font-size:12.5px">${escapeHtml(cap.name)} <span class="faint">· ${escapeHtml(cap.scope === "org" ? "workspace" : cap.scope)} ${cap.target ? `· ${escapeHtml(cap.target)}` : ""}</span></span>
              <span class="num" style="font-size:11.5px;color:${cap.exceeded ? "var(--danger)" : "var(--text-muted)"}">${money(cap.spentMicros)} / ${money(cap.limitMicros)}</span>
            </div>
            ${progress(cap.spentMicros, cap.limitMicros)}
          </div>`,
        )
        .join("")}</div>`
    : `<div class="empty" style="padding:22px 8px"><p>No spend rules yet. Add a monthly cap to see how close the workspace runs.</p><a class="btn small" href="${u("/rules")}">Add a rule</a></div>`

  return shell({
    member: input.member,
    org: input.org,
    current: "overview",
    eyebrow: "Workspace",
    title: "Overview",
    subtitle: `${input.rangeDays}-day window`,
    actions: `<a class="btn ghost" href="${u("/usage")}">View usage</a><a class="btn primary" href="${u("/tokens")}">${icon.plus} Connect a client</a>`,
    body: `
      <section class="stats">
        ${stat({ label: "Spend today", value: money(data.today.costMicros), hint: `<b>${compact(data.today.calls)}</b> model calls`, accent: true })}
        ${stat({ label: "Spend this month", value: money(data.month.costMicros), hint: `<b>${compact(monthTokens)}</b> tokens across <b>${data.month.sessions}</b> sessions` })}
        ${stat({ label: "Credit balance", value: money(balance), hint: balance > 0 ? `<b>${money(data.balance.recurringMicros)}</b> recurring · <b>${money(data.balance.oneTimeMicros)}</b> one-time` : "No credits configured" })}
        ${stat({ label: "Active members", value: String(data.month.members), hint: `${data.week.sessions} sessions this week` })}
      </section>

      <section class="card">
        <div class="card-head">
          <div class="title"><h2>Daily spend</h2><span>Model cost across every synced client</span></div>
          <div class="pill-row"><span class="badge brand">${money(data.month.costMicros)} total</span><span class="badge">${compact(data.month.calls)} calls</span></div>
        </div>
        ${data.month.costMicros === 0 ? empty("Nothing recorded yet", "Run a sync from a desktop, TUI or CLI session to populate this chart.", `<a class="btn small" href="${u("/tokens")}">Create a token</a>`) : barChart(days)}
      </section>

      <section class="grid-2">
        <div class="card">
          <div class="card-head"><div class="title"><h2>Top models</h2><span>Last ${input.rangeDays} days</span></div><a class="btn link" href="${u("/usage")}">All usage</a></div>
          ${models}
        </div>
        <div class="card">
          <div class="card-head"><div class="title"><h2>Spend by member</h2><span>Last 7 days</span></div><a class="btn link" href="${u("/members")}">Members</a></div>
          ${members}
        </div>
      </section>

      <section class="grid-2">
        <div class="card">
          <div class="card-head"><div class="title"><h2>Spend rules</h2><span>Evaluated on every sync</span></div><a class="btn link" href="${u("/rules")}">Manage</a></div>
          ${capsCard}
        </div>
        <div class="card">
          <div class="card-head"><div class="title"><h2>Auto reload</h2><span>Keeps a balance above the floor</span></div><a class="btn link" href="${u("/credits")}">Configure</a></div>
          ${
            data.reload.enabled
              ? `<dl class="kv">
                  <div class="item"><dt>Status</dt><dd><span class="badge ok">enabled</span></dd></div>
                  <div class="item"><dt>Reload when below</dt><dd>${money(data.reload.thresholdMicros)}</dd></div>
                  <div class="item"><dt>Add each time</dt><dd>${money(data.reload.amountMicros)}</dd></div>
                  <div class="item"><dt>Last reload</dt><dd>${data.reload.timeLast ? timeAgo(data.reload.timeLast) : "never"}</dd></div>
                </dl>`
              : `<div class="empty" style="padding:22px 8px"><p>Auto reload is off. Turn it on to top up credits before a sprint stalls.</p><a class="btn small" href="${u("/credits")}">Turn on</a></div>`
          }
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div class="title"><h2>Connect a client</h2><span>One command per machine</span></div><a class="btn link" href="${u("/tokens")}">Tokens</a></div>
        <pre class="code"><span class="accent">OpenCode Console sync</span> --url ${escapeHtml(base || "http://127.0.0.1:4098")} --token orbt_c_… --days 30</pre>
        <p class="hint" style="margin-top:9px">Sync reads the same server the desktop app, TUI and CLI share, so every surface is covered by one command. ${topModel ? `Top model in range: <b style="color:var(--text-weak)">${escapeHtml(topModel.providerID)}/${escapeHtml(topModel.modelID)}</b>.` : ""}</p>
      </section>
    `,
  })
}

/* Usage ------------------------------------------------------------------ */

export function usagePage(input: {
  member: Member
  org: Org
  records: UsageRecord[]
  totals: Overview["month"]
  rangeDays: number
  memberFilter: string
  modelFilter: string
  members: Member[]
  models: UsageModel[]
}): string {
  const rows = input.records.length
    ? `<table class="table">
        <thead><tr><th>Model</th><th>Member</th><th>Day</th><th class="right">Calls</th><th class="right">Tokens</th><th class="right">Cost</th><th>Source</th></tr></thead>
        <tbody>${input.records
          .map(
            (record) => `<tr>
              <td><span class="model"><span class="provider">${escapeHtml(record.providerID)}</span><span class="name">${escapeHtml(record.modelID)}${record.variant ? `<span class="faint">#${escapeHtml(record.variant)}</span>` : ""}</span></span></td>
              <td class="dim">${record.member ? `@${escapeHtml(record.member)}` : "<span class=\"faint\">unattributed</span>"}</td>
              <td class="num dim nowrap">${escapeHtml(dayLabel(record.day))}</td>
              <td class="right num">${compact(record.calls)}</td>
              <td class="right num dim">${compact(record.input + record.output + record.reasoning + record.cacheRead + record.cacheWrite)}</td>
              <td class="right num strong">${money(record.costMicros)}</td>
              <td><span class="badge">${escapeHtml(record.source)}</span></td>
            </tr>`,
          )
          .join("")}</tbody>
      </table>`
    : empty("No entries in this view", "Widen the window or clear the filters. Entries arrive from `OpenCode Console sync`.")

  const filters = `<form class="row" method="get" action="${u("/usage")}" style="gap:8px">
    <select class="input" name="days" style="width:auto" aria-label="Window">
      ${[7, 14, 30, 90]
        .map((days) => `<option value="${days}"${input.rangeDays === days ? " selected" : ""}>Last ${days} days</option>`)
        .join("")}
    </select>
    <select class="input" name="member" style="width:auto" aria-label="Member">
      <option value="">All members</option>
      ${input.members.map((member) => `<option value="${escapeHtml(member.handle)}"${input.memberFilter === member.handle ? " selected" : ""}>@${escapeHtml(member.handle)}</option>`).join("")}
    </select>
    <select class="input" name="model" style="width:auto" aria-label="Model">
      <option value="">All models</option>
      ${input.models.map((model) => `<option value="${escapeHtml(`${model.providerID}/${model.modelID}`)}"${input.modelFilter === `${model.providerID}/${model.modelID}` ? " selected" : ""}>${escapeHtml(`${model.providerID}/${model.modelID}`)}</option>`).join("")}
    </select>
    <button class="btn" type="submit">Apply</button>
  </form>`

  return shell({
    member: input.member,
    org: input.org,
    current: "usage",
    eyebrow: "Telemetry",
    title: "Usage",
    subtitle: "Per model, per member, per day — the ledger behind every spend decision",
    actions: `<a class="btn ghost" href="${u("/usage")}">Reset</a>${filters}`,
    body: `
      <section class="stats">
        ${stat({ label: "Window spend", value: money(input.totals.costMicros), hint: `<b>${compact(input.totals.calls)}</b> calls`, accent: true })}
        ${stat({ label: "Tokens", value: compact(tokenTotal(input.totals.tokens)), hint: `<b>${compact(input.totals.tokens.cacheRead)}</b> cache reads` })}
        ${stat({ label: "Sessions", value: compact(input.totals.sessions), hint: "distinct sessions reported" })}
        ${stat({ label: "Members", value: String(input.totals.members), hint: "with attributed usage" })}
      </section>
      <section class="card pad-0" style="overflow:hidden">
        <div class="card-head" style="padding:16px 16px 0"><div class="title"><h2>Ledger</h2><span>${input.records.length} entr${input.records.length === 1 ? "y" : "ies"}</span></div></div>
        <div style="overflow-x:auto">${rows}</div>
      </section>
    `,
  })
}

/* Members ---------------------------------------------------------------- */

export function membersPage(input: {
  member: Member
  org: Org
  members: Member[]
  spend: Map<string, { lifetime: number; month: number; calls: number }>
  canManage: boolean
  banner?: string
  newPassword?: string
}): string {
  const rows = input.members
    .map((row) => {
      const usage = input.spend.get(row.handle) ?? { lifetime: 0, month: 0, calls: 0 }
      const cap = row.capMicros
      return `<tr>
        <td>
          <span class="row" style="gap:9px">
            <span class="avatar" style="width:26px;height:26px;display:grid;place-items:center;border-radius:6px;background:var(--brand-dim);color:var(--brand);font-family:var(--mono);font-size:11px;text-transform:uppercase">${escapeHtml((row.handle[0] ?? "?").toUpperCase())}</span>
            <span class="model"><span class="name">${escapeHtml(row.displayName)}</span><span class="provider">@${escapeHtml(row.handle)}</span></span>
          </span>
        </td>
        <td>${row.role === "owner" ? `<span class="badge brand">owner</span>` : row.role === "admin" ? `<span class="badge">admin</span>` : `<span class="badge">member</span>`}</td>
        <td class="right num">${money(usage.month)}</td>
        <td class="right num dim">${money(usage.lifetime)}</td>
        <td style="min-width:150px">
          ${cap ? `${progress(usage.month, cap)}<span class="hint" style="display:block;margin-top:4px">${money(cap)} cap</span>` : `<span class="faint" style="font-size:11.5px">no cap</span>`}
        </td>
        ${
          input.canManage
            ? `<td class="right">
                <details class="disclose"><summary>Edit</summary>
                  <form method="post" action="${u(`/members/${row.id}`)}" class="stack" style="gap:8px;min-width:230px;text-align:start">
                    <div class="field"><label>Role</label><select class="input" name="role"><option value="member"${row.role === "member" ? " selected" : ""}>Member</option><option value="admin"${row.role === "admin" ? " selected" : ""}>Admin</option><option value="owner"${row.role === "owner" ? " selected" : ""}>Owner</option></select></div>
                    <div class="field"><label>Monthly cap (USD, empty for none)</label><input class="input" name="cap" inputmode="decimal" placeholder="100" value="${cap ? (cap / 1_000_000).toFixed(2) : ""}"></div>
                    <button class="btn small" type="submit">Save member</button>
                  </form>
                </details>
              </td>`
            : ""
        }
      </tr>`
    })
    .join("")

  return shell({
    member: input.member,
    org: input.org,
    current: "members",
    eyebrow: "Access",
    title: "Members",
    subtitle: "Roles gate what a teammate can change; caps gate what they can spend",
    banner: input.banner,
    actions: input.canManage
      ? `<details class="disclose"><summary class="btn small" style="display:inline-flex">${icon.plus} Invite</summary>
          <form method="post" action="${u("/members")}" class="card stack" style="position:absolute;right:28px;z-index:5;margin-top:8px;width:300px;box-shadow:0 24px 60px -30px #000">
            <div class="field"><label for="handle">Handle</label><input class="input" id="handle" name="handle" placeholder="ada" required></div>
            <div class="field"><label for="displayName">Display name</label><input class="input" id="displayName" name="displayName" placeholder="Ada" required></div>
            <div class="field"><label for="password">Temporary password</label><input class="input" id="password" name="password" type="password" minlength="8" required></div>
            <div class="field"><label for="role">Role</label><select class="input" id="role" name="role"><option value="member">Member</option><option value="admin">Admin</option></select></div>
            <button class="btn primary small" type="submit">Create member</button>
          </form>
        </details>`
      : "",
    body: `
      ${input.newPassword ? notice({ tone: "ok", text: `Temporary password: <code>${escapeHtml(input.newPassword)}</code> — share it once, then have the member change it.` }) : ""}
      <section class="card pad-0" style="overflow:hidden">
        <div style="overflow-x:auto">
          <table class="table">
            <thead><tr><th>Member</th><th>Role</th><th class="right">This month</th><th class="right">Lifetime</th><th>Cap</th>${input.canManage ? "<th></th>" : ""}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>
      <section class="card">
        <div class="card-head"><div class="title"><h2>How roles work</h2><span>Inherited from the Console model</span></div></div>
        <div class="grid-3">
          <div class="stack" style="gap:4px"><span class="badge brand">owner</span><p class="hint">Full control: billing, credits, rules, members, tokens. At least one owner must exist.</p></div>
          <div class="stack" style="gap:4px"><span class="badge">admin</span><p class="hint">Manage members, credits, rules and tokens. Cannot remove the last owner.</p></div>
          <div class="stack" style="gap:4px"><span class="badge">member</span><p class="hint">Read-only view of spend and an ingest token for their own machines.</p></div>
        </div>
      </section>
    `,
  })
}

/* Credits ---------------------------------------------------------------- */

export function creditsPage(input: {
  member: Member
  org: Org
  credits: Credit[]
  balance: { recurringMicros: number; oneTimeMicros: number; totalMicros: number }
  reload: Reload
  reloads: Array<{ id: string; amountMicros: number; reason: string; timeCreated: number }>
  canManage: boolean
  spendMonth: number
}): string {
  const lots = input.credits.length
    ? `<div class="list">${input.credits
        .map(
          (credit) => `<div class="item">
            <span class="grow">
              <span class="name">${escapeHtml(credit.name)} <span class="badge${credit.kind === "recurring" ? " brand" : ""}">${escapeHtml(credit.kind === "recurring" ? "recurring" : "one-time")}</span></span>
              <span class="meta">${credit.kind === "recurring" && credit.timeResets ? `Refills ${new Date(credit.timeResets).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : `Added ${date(credit.timeCreated)}`}</span>
              <span style="display:block;margin-top:6px">${progress(credit.amountMicros - credit.remainingMicros, credit.amountMicros)}</span>
            </span>
            <span class="stack" style="gap:2px;text-align:end;min-width:110px">
              <span class="num strong">${money(credit.remainingMicros)}</span>
              <span class="faint" style="font-size:11px">of ${money(credit.amountMicros)}</span>
            </span>
            ${
              input.canManage
                ? `<form method="post" action="${u(`/credits/${credit.id}/delete`)}"><button class="btn small danger" type="submit">Remove</button></form>`
                : ""
            }
          </div>`,
        )
        .join("")}</div>`
    : empty("No credit lots", "Add a one-time pool for a launch sprint, or a recurring lot that refills each month.")

  return shell({
    member: input.member,
    org: input.org,
    current: "credits",
    eyebrow: "Billing",
    title: "Credits",
    subtitle: "Recurring allowances and one-time pools, drawn down oldest first",
    body: `
      <section class="stats">
        ${stat({ label: "Available", value: money(input.balance.totalMicros), hint: "across every pool", accent: true })}
        ${stat({ label: "Recurring", value: money(input.balance.recurringMicros), hint: "refills monthly" })}
        ${stat({ label: "One-time", value: money(input.balance.oneTimeMicros), hint: "does not refill" })}
        ${stat({ label: "Spent this month", value: money(input.spendMonth), hint: "deducted from pools" })}
      </section>

      <section class="grid-2">
        <div class="card">
          <div class="card-head"><div class="title"><h2>Credit lots</h2><span>${input.credits.length} pool${input.credits.length === 1 ? "" : "s"}</span></div></div>
          ${lots}
        </div>
        <div class="stack">
          ${
            input.canManage
              ? `<div class="card">
                  <div class="card-head"><div class="title"><h2>Add credits</h2><span>USD, converted to micro-dollars</span></div></div>
                  <form method="post" action="${u("/credits")}" class="stack" style="gap:10px">
                    <div class="field"><label for="name">Name</label><input class="input" id="name" name="name" placeholder="Launch pool" required></div>
                    <div class="grid-2">
                      <div class="field"><label for="amount">Amount (USD)</label><input class="input" id="amount" name="amount" inputmode="decimal" placeholder="250.00" required></div>
                      <div class="field"><label for="kind">Kind</label><select class="input" id="kind" name="kind"><option value="one_time">One-time</option><option value="recurring">Recurring</option></select></div>
                    </div>
                    <button class="btn primary" type="submit">Add credits</button>
                  </form>
                </div>`
              : ""
          }
          <div class="card">
            <div class="card-head"><div class="title"><h2>Auto reload</h2><span>Runs after every sync</span></div>${input.reload.enabled ? `<span class="badge ok">on</span>` : `<span class="badge">off</span>`}</div>
            ${
              input.canManage
                ? `<form method="post" action="${u("/credits/reload")}" class="stack" style="gap:10px">
                    <label class="row" style="gap:8px;font-size:12.5px"><input type="checkbox" name="enabled" value="1"${input.reload.enabled ? " checked" : ""}> Enable automatic top-up</label>
                    <div class="grid-2">
                      <div class="field"><label for="threshold">When below (USD)</label><input class="input" id="threshold" name="threshold" inputmode="decimal" value="${(input.reload.thresholdMicros / 1_000_000).toFixed(2)}"></div>
                      <div class="field"><label for="reloadAmount">Add (USD)</label><input class="input" id="reloadAmount" name="amount" inputmode="decimal" value="${(input.reload.amountMicros / 1_000_000).toFixed(2)}"></div>
                    </div>
                    <button class="btn" type="submit">Save auto reload</button>
                  </form>`
                : `<p class="hint">Auto reload is managed by an owner or admin.</p>`
            }
            ${input.reloads.length ? `<div class="divider" style="margin:12px 0"></div><div class="list">${input.reloads.map((reload) => `<div class="item"><span class="grow"><span class="name">+${money(reload.amountMicros)}</span><span class="meta">${escapeHtml(reload.reason)}</span></span><span class="faint" style="font-size:11px">${timeAgo(reload.timeCreated)}</span></div>`).join("")}</div>` : ""}
          </div>
        </div>
      </section>
    `,
  })
}

/* Rules ------------------------------------------------------------------ */

export function rulesPage(input: {
  member: Member
  org: Org
  rules: Rule[]
  caps: CapStatus[]
  canManage: boolean
  banner?: string
}): string {
  const capsFor = new Map(input.caps.map((cap) => [cap.id, cap]))
  const rows = input.rules.length
    ? `<table class="table">
        <thead><tr><th>Rule</th><th>Scope</th><th>Period</th><th class="right">Spent</th><th class="right">Limit</th><th>Status</th><th></th></tr></thead>
        <tbody>${input.rules
          .map((rule) => {
            const cap = capsFor.get(rule.id)
            return `<tr>
              <td><span class="model"><span class="name">${escapeHtml(rule.name)}</span><span class="provider">${escapeHtml(rule.target || (rule.scope === "org" ? "whole workspace" : "—"))}</span></span></td>
              <td><span class="badge">${escapeHtml(rule.scope)}</span></td>
              <td class="dim">${escapeHtml(rule.period)}</td>
              <td class="right num">${cap ? money(cap.spentMicros) : "—"}</td>
              <td class="right num strong">${money(rule.limitMicros)}</td>
              <td>${!rule.enabled ? `<span class="badge">paused</span>` : cap?.exceeded ? `<span class="badge danger">cap reached</span>` : `<span class="badge ok">within limit</span>`}</td>
              ${
                input.canManage
                  ? `<td class="right"><span class="row" style="justify-content:flex-end;gap:6px">
                      <form method="post" action="${u(`/rules/${rule.id}/toggle`)}"><input type="hidden" name="enabled" value="${rule.enabled ? "0" : "1"}"><button class="btn small ghost" type="submit">${rule.enabled ? "Pause" : "Resume"}</button></form>
                      <form method="post" action="${u(`/rules/${rule.id}/delete`)}"><button class="btn small danger" type="submit">Delete</button></form>
                    </span></td>`
                  : ""
              }
            </tr>`
          })
          .join("")}</tbody>
      </table>`
    : empty("No spend rules", "A workspace cap is the simplest guardrail. Model and member rules narrow it down.")

  return shell({
    member: input.member,
    org: input.org,
    current: "rules",
    eyebrow: "Governance",
    title: "Spend rules",
    subtitle: "Evaluated on every ingestion, so a client learns about the cap on its next sync",
    banner: input.banner,
    body: `
      <section class="grid-2">
        <div class="card pad-0" style="overflow:hidden">
          <div class="card-head" style="padding:16px 16px 0"><div class="title"><h2>Active rules</h2><span>${input.rules.length} configured</span></div></div>
          <div style="overflow-x:auto">${rows}</div>
        </div>
        ${
          input.canManage
            ? `<div class="card">
                <div class="card-head"><div class="title"><h2>Add a rule</h2><span>Daily or monthly</span></div></div>
                <form method="post" action="${u("/rules")}" class="stack" style="gap:10px">
                  <div class="field"><label for="name">Name</label><input class="input" id="name" name="name" placeholder="Monthly workspace cap" required></div>
                  <div class="grid-2">
                    <div class="field"><label for="scope">Scope</label><select class="input" id="scope" name="scope"><option value="org">Workspace</option><option value="member">Member</option><option value="model">Model</option></select></div>
                    <div class="field"><label for="period">Period</label><select class="input" id="period" name="period"><option value="month">Month</option><option value="day">Day</option></select></div>
                  </div>
                  <div class="field"><label for="target">Target <span class="faint">(handle or provider/model; empty for workspace)</span></label><input class="input" id="target" name="target" placeholder="ada or anthropic/claude-sonnet-5.5"></div>
                  <div class="field"><label for="limit">Limit (USD)</label><input class="input" id="limit" name="limit" inputmode="decimal" placeholder="500.00" required></div>
                  <button class="btn primary" type="submit">Create rule</button>
                </form>
              </div>`
            : `<div class="card"><p class="hint">Rules are managed by an owner or admin.</p></div>`
        }
      </section>
      <section class="card">
        <div class="card-head"><div class="title"><h2>How enforcement works</h2><span>Honest about the boundary</span></div></div>
        <p class="hint" style="max-width:760px">The Console records usage and reports which rules a batch crossed. A sync never silently drops cost — the client prints the exceeded caps so the next run can stop early. Hard request-time blocking belongs in the inference gateway, not in an after-the-fact ledger.</p>
      </section>
    `,
  })
}

/* Tokens ----------------------------------------------------------------- */

export function tokensPage(input: {
  member: Member
  org: Org
  tokens: TokenRow[]
  created?: { token: string; name: string }
  canManage: boolean
}): string {
  const rows = input.tokens.length
    ? `<table class="table">
        <thead><tr><th>Name</th><th>Kind</th><th>Prefix</th><th>Created</th><th>Last used</th><th></th></tr></thead>
        <tbody>${input.tokens
          .map((token) => {
            const revoke = input.canManage || token.memberID === input.member.id
            return `<tr>
              <td class="strong">${escapeHtml(token.name)}</td>
              <td><span class="badge${token.kind === "ingest" ? " brand" : ""}">${escapeHtml(token.kind)}</span></td>
              <td class="num dim">${escapeHtml(token.prefix)}…</td>
              <td class="dim">${date(token.timeCreated)}</td>
              <td class="dim">${token.timeUsed ? timeAgo(token.timeUsed) : "never"}</td>
              <td class="right">${revoke ? `<form method="post" action="${u(`/tokens/${token.id}/delete`)}"><button class="btn small danger" type="submit">Revoke</button></form>` : ""}</td>
            </tr>`
          })
          .join("")}</tbody>
      </table>`
    : empty("No tokens", "Create an ingest token, then run `OpenCode Console sync` with it on any machine.")

  return shell({
    member: input.member,
    org: input.org,
    current: "tokens",
    eyebrow: "Connect",
    title: "API tokens",
    subtitle: "Ingest tokens are shown once and stored only as a hash",
    body: `
      ${
        input.created
          ? notice({
              tone: "ok",
              text: `Token <b>${escapeHtml(input.created.name)}</b> created. Copy it now — it cannot be shown again.<br><code>${escapeHtml(input.created.token)}</code> <button class="btn small" type="button" data-copy="${escapeHtml(input.created.token)}">Copy</button>`,
            })
          : ""
      }
      <section class="grid-2">
        <div class="card pad-0" style="overflow:hidden">
          <div class="card-head" style="padding:16px 16px 0"><div class="title"><h2>Tokens</h2><span>${input.tokens.length} active</span></div></div>
          <div style="overflow-x:auto">${rows}</div>
        </div>
        <div class="stack">
          <div class="card">
            <div class="card-head"><div class="title"><h2>New token</h2><span>For a machine, a CI job or an agent</span></div></div>
            <form method="post" action="${u("/tokens")}" class="stack" style="gap:10px">
              <div class="field"><label for="name">Label</label><input class="input" id="name" name="name" placeholder="workstation" required></div>
              <div class="field"><label for="kind">Kind</label><select class="input" id="kind" name="kind"><option value="ingest">Ingest (usage sync)</option>${input.canManage ? `<option value="admin">Admin (read API)</option>` : ""}</select></div>
              <button class="btn primary" type="submit">Create token</button>
            </form>
          </div>
          <div class="card">
            <div class="card-head"><div class="title"><h2>Sync from a client</h2><span>Desktop, TUI and CLI share one server</span></div></div>
            <pre class="code"><span class="accent">OpenCode Console sync</span> \\
  --url ${escapeHtml(base || "http://127.0.0.1:4098")} \\
  --token orbt_c_… \\
  --days 30</pre>
            <p class="hint" style="margin-top:9px">The command reads aggregated model spend from the live Orbt server and posts it here. Run it on a schedule (cron, Task Scheduler or a CI job) to keep the ledger current.</p>
          </div>
        </div>
      </section>
    `,
  })
}

/* Settings --------------------------------------------------------------- */

export function settingsPage(input: {
  member: Member
  org: Org
  canManage: boolean
  audit: Array<{ id: string; action: string; detail: string; timeCreated: number; memberHandle: string | null }>
  dataDir: string
}): string {
  const trail = input.audit.length
    ? `<div class="list">${input.audit
        .map(
          (entry) => `<div class="item">
            <span class="grow"><span class="name">${escapeHtml(entry.action)}${entry.detail ? ` <span class="faint">· ${escapeHtml(entry.detail)}</span>` : ""}</span><span class="meta">${entry.memberHandle ? `@${escapeHtml(entry.memberHandle)}` : "system"} · ${date(entry.timeCreated)}</span></span>
          </div>`,
        )
        .join("")}</div>`
    : `<p class="hint">No changes recorded yet.</p>`

  return shell({
    member: input.member,
    org: input.org,
    current: "settings",
    eyebrow: "Workspace",
    title: "Settings",
    subtitle: "Identity, plan and the audit trail",
    body: `
      <section class="grid-2">
        ${
          input.canManage
            ? `<div class="card">
                <div class="card-head"><div class="title"><h2>Workspace</h2><span>Name and plan label</span></div></div>
                <form method="post" action="${u("/settings")}" class="stack" style="gap:10px">
                  <div class="field"><label for="name">Name</label><input class="input" id="name" name="name" value="${escapeHtml(input.org.name)}" required></div>
                  <div class="field"><label for="plan">Plan</label><select class="input" id="plan" name="plan">${["team", "business", "enterprise"].map((plan) => `<option value="${plan}"${input.org.plan === plan ? " selected" : ""}>${plan}</option>`).join("")}</select></div>
                  <button class="btn primary" type="submit">Save workspace</button>
                </form>
              </div>`
            : `<div class="card"><p class="hint">Workspace settings are managed by an owner or admin.</p></div>`
        }
        <div class="card">
          <div class="card-head"><div class="title"><h2>Installation</h2><span>Where this Console keeps state</span></div></div>
          <dl class="kv">
            <div class="item"><dt>Slug</dt><dd>/${escapeHtml(input.org.slug)}</dd></div>
            <div class="item"><dt>Plan</dt><dd>${escapeHtml(input.org.plan)}</dd></div>
            <div class="item"><dt>Created</dt><dd>${date(input.org.timeCreated)}</dd></div>
            <div class="item"><dt>Data</dt><dd style="font-size:11.5px">${escapeHtml(input.dataDir)}</dd></div>
          </dl>
          <div class="divider" style="margin:12px 0"></div>
          <p class="hint">Set <span class="inline-code">ORBT_CONSOLE_DATA</span>, <span class="inline-code">ORBT_CONSOLE_PORT</span> and <span class="inline-code">ORBT_CONSOLE_SECRET</span> to move or harden an installation.</p>
        </div>
      </section>
      <section class="card">
        <div class="card-head"><div class="title"><h2>Audit trail</h2><span>Last 20 changes</span></div></div>
        ${trail}
      </section>
    `,
  })
}

/* Errors ----------------------------------------------------------------- */

export function errorPage(input: { message: string; status: number }): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${input.status} · OpenCode Console</title><style>${css}</style></head>
<body><main class="auth"><div class="auth-card">
  <div class="auth-brand">${mark}<span class="word">ORBT <em>CONSOLE</em></span></div>
  <h1>${input.status}</h1>
  <p class="sub">${escapeHtml(input.message)}</p>
  <a class="btn" href="${u("/")}">Back to overview</a>
</div></main></body></html>`
}

export function notFoundPage(): string {
  return errorPage({ message: "That page does not exist.", status: 404 })
}

export function copyScript(): string {
  return `document.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-copy]")
  if (!target) return
  const value = target.getAttribute("data-copy")
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    target.textContent = "Copied"
    setTimeout(() => { target.textContent = "Copy" }, 1400)
  } catch {}
})`
}
