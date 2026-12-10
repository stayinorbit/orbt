#!/usr/bin/env node
// Code Coach state keeper -- zero dependencies, Node 18+.
// Root: LEARN_ROOT env var, else ~/learn-code
// Commands: doctor, status, start, problem, check, hint, done, advance, review, render

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(process.env.LEARN_ROOT || path.join(os.homedir(), 'learn-code'));
const STATE_PATH = path.join(ROOT, 'state.json');
const PROGRESS_PATH = path.join(ROOT, 'PROGRESS.md');
const REVIEW_DIR = path.join(ROOT, '_review');

let rest = process.argv.slice(2);
const cmd = rest.length && !rest[0].startsWith('--') ? rest.shift() : '';
const opts = {};
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (!a.startsWith('--')) continue;
  const key = a.slice(2);
  if (i + 1 < rest.length && !rest[i + 1].startsWith('--')) opts[key] = rest[++i];
  else opts[key] = true;
}

function die(msg) { console.error('ERROR: ' + msg); process.exit(1); }
function iso() { return new Date().toISOString(); }
function today() { return iso().slice(0, 10); }
function addDays(n) { return new Date(Date.now() + n * 86400000).toISOString().slice(0, 10); }
function pad(s, n) { s = String(s); return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length); }
function bar(frac, width) { const n = Math.max(0, Math.min(width, Math.round(frac * width))); return '#'.repeat(n) + '-'.repeat(width - n); }
function slugify(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'problem'; }
function titleFromSlug(s) { return String(s).split('-').map(function (w) { return w ? w[0].toUpperCase() + w.slice(1) : w; }).join(' '); }

function safeLang(v) { const s = String(v || '').toLowerCase(); if (!/^[a-z0-9]+$/.test(s)) die('Bad language id: ' + v + ' (letters and digits only, e.g. js, ts, python, c, cpp, rust, go)'); return s; }
function safeExt(v) { const s = String(v || '').toLowerCase(); if (!/^[a-z0-9]+$/.test(s)) die('Bad --ext: ' + v); return s; }
function insideRoot(p) { const r = path.relative(ROOT, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); }
function requireInsideRoot(p, label) { const abs = path.resolve(p); if (!insideRoot(abs)) die(label + ' must stay inside ' + ROOT + ' (got ' + abs + ')'); return abs; }

function blankState() {
  return {
    version: 1,
    createdAt: iso(),
    settings: { hintCap: 4, reviewDays: [3, 7, 21], timeboxMin: 20 },
    active: { lang: null, topic: null, problem: null },
    languages: {},
    reviews: []
  };
}

function loadState() {
  if (!fs.existsSync(STATE_PATH)) return null;
  try { return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')); }
  catch (e) { die('state.json is not valid JSON: ' + e.message); }
}

function mustState() {
  const s = loadState();
  if (!s) die('No learner state at ' + STATE_PATH + '. Start with: node coach.mjs start --lang js --topic loops');
  s.languages = s.languages || {};
  s.reviews = s.reviews || [];
  s.settings = Object.assign({ hintCap: 4, reviewDays: [3, 7, 21], timeboxMin: 20 }, s.settings || {});
  return s;
}

function saveState(s) {
  fs.mkdirSync(ROOT, { recursive: true });
  const tmp = STATE_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n');
  fs.renameSync(tmp, STATE_PATH);
  renderProgress(s);
}

function writeIfMissing(p, content) {
  if (!fs.existsSync(p)) fs.writeFileSync(p, content);
}

function getTopic(s, lang, topic) {
  return s.languages[lang] && s.languages[lang].topics[topic];
}

function findProblem(s, id) {
  let hit = null;
  Object.keys(s.languages).forEach(function (lang) {
    const topics = s.languages[lang].topics || {};
    Object.keys(topics).forEach(function (topic) {
      topics[topic].problems.forEach(function (p) {
        if (p.id === id) hit = { lang: lang, topic: topic, p: p };
      });
    });
  });
  return hit;
}

function activeTarget(s) {
  const lang = opts.lang || s.active.lang;
  const topic = opts.topic || s.active.topic;
  if (!lang || !topic) die('No active topic. Run: node coach.mjs start --lang js --topic <topic>');
  const t = getTopic(s, lang, topic);
  if (!t) die('Unknown topic ' + lang + '/' + topic);
  const id = opts.problem || s.active.problem;
  if (!id) die('No active problem. Run: node coach.mjs problem --title "..."');
  const p = t.problems.find(function (x) { return x.id === id; });
  if (!p) die('Unknown problem ' + id + ' in ' + lang + '/' + topic);
  return { lang: lang, topic: topic, t: t, p: p, dir: path.join(ROOT, lang, topic, id) };
}

// ---------- content templates ----------

function notesDoc(title, lang) {
  return [
    '# ' + title + ' (' + lang + ')',
    '',
    '## Concept in my own words',
    '- ',
    '',
    '## My questions',
    '- ',
    '',
    '## Things I got wrong',
    '- ',
    ''
  ].join('\n');
}

function problemDoc(title, lang) {
  return [
    '# ' + title,
    '',
    '## Problem',
    '<!-- coach: replace this with the actual task. Be concrete. -->',
    '',
    '## Input / output',
    '    input:  ...',
    '    output: ...',
    '',
    '## Constraints',
    '- ',
    '',
    '## Concepts practised',
    '- ',
    '',
    '## Edge cases to try',
    '- ',
    '',
    '## Acceptance',
    '- [ ] tests pass',
    '- [ ] I can explain my approach in one line',
    '',
    'Language: ' + lang,
    ''
  ].join('\n');
}

function hintsDoc(title) {
  return [
    '# Hints: ' + title,
    '',
    'Four tiers, revealed one at a time by the coach. Never put the finished answer here.',
    '',
    '## L1 Concept',
    'Which idea does this problem exercise? Name it, do not solve it.',
    '',
    '## L2 Location',
    'Where to look: which function, loop, condition or line is suspect?',
    '',
    '## L3 Pseudocode',
    'The shape of the solution in plain English or pseudocode, no syntax.',
    '',
    '## L4 Skeleton',
    'Code with the key parts replaced by ____ and a comment saying what each blank must do.',
    ''
  ].join('\n');
}

function starterCode(lang) {
  const map = {
    js: '// TODO: write your solution\n',
    ts: '// TODO: write your solution\n',
    python: '# TODO: write your solution\n',
    c: '#include <stdio.h>\n\nint main(void) {\n    // TODO: write your solution\n    return 0;\n}\n',
    cpp: '#include <iostream>\n\nint main() {\n    // TODO: write your solution\n    return 0;\n}\n',
    rust: 'fn main() {\n    // TODO: write your solution\n}\n',
    go: 'package main\n\nimport "fmt"\n\nfunc main() {\n\t// TODO: write your solution\n\t_ = fmt.Println\n}\n'
  };
  return map[lang] || '// TODO: write your solution\n';
}

function testStub(lang) {
  const map = {
    js: '// Coach: replace with real tests. Print each case, exit 0 only when all pass.\nconsole.error("tests not written yet");\nprocess.exit(1);\n',
    ts: '// Coach: replace with real tests. Exit 0 only when all cases pass.\nconsole.error("tests not written yet");\nprocess.exit(1);\n',
    python: '# Coach: replace with real tests. Exit 0 only when all cases pass.\nprint("tests not written yet")\nraise SystemExit(1)\n',
    c: '#include <stdio.h>\n/* Coach: replace with real tests. */\nint main(void) { fprintf(stderr, "tests not written yet\\n"); return 1; }\n',
    cpp: '#include <iostream>\n// Coach: replace with real tests.\nint main() { std::cerr << "tests not written yet\\n"; return 1; }\n',
    rust: '// Coach: replace with real tests.\nfn main() { eprintln!("tests not written yet"); std::process::exit(1); }\n',
    go: 'package main\n\nimport (\n\t"fmt"\n\t"os"\n)\n\nfunc main() {\n\tfmt.Fprintln(os.Stderr, "tests not written yet")\n\tos.Exit(1)\n}\n'
  };
  return map[lang] || map.js;
}

function defaultExt(lang) {
  return { js: 'js', ts: 'ts', python: 'py', c: 'c', cpp: 'cpp', rust: 'rs', go: 'go' }[lang] || 'txt';
}

function defaultTest(lang, ext) {
  const map = {
    js: 'node tests.js',
    ts: 'node tests.ts',
    python: 'python tests.py',
    c: 'gcc -O2 -Wall -Wextra solution.c tests.c -o tests.exe && tests.exe',
    cpp: 'g++ -O2 -Wall -Wextra solution.cpp tests.cpp -o tests.exe && tests.exe',
    rust: 'rustc -O tests.rs -o tests.exe && tests.exe',
    go: 'go run tests.go'
  };
  return map[lang] || 'echo "set testCmd in .coach.json" && exit 1';
}

// ---------- attempt detection ----------

function hasAttempt(dir, ext, lang) {
  const f = path.join(dir, 'solution.' + ext);
  if (!fs.existsSync(f)) return false;
  const raw = fs.readFileSync(f, 'utf8');
  const norm = function (s) { return s.replace(/\s+/g, ''); };
  if (norm(raw) === norm(starterCode(lang))) return false;
  const code = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/#[^\n]*/g, '')
    .trim();
  return code.length >= 20 && !/TODO/i.test(code);
}

// ---------- commands ----------

function cmdStart() {
  const s = loadState() || blankState();
  const lang = safeLang(opts.lang || s.active.lang || 'js');
  if (!opts.topic) die('start needs --topic <name>, e.g. --topic loops or --topic "binary search"');
  const topic = slugify(opts.topic);
  s.languages[lang] = s.languages[lang] || { topics: {} };
  const topics = s.languages[lang].topics;
  let created = false;
  if (!topics[topic]) {
    created = true;
    topics[topic] = { title: opts.title || titleFromSlug(topic), createdAt: iso(), status: 'active', theory: { read: false, quiz: 'none' }, problems: [] };
  } else {
    topics[topic].status = 'active';
  }
  if (s.active.lang !== lang || s.active.topic !== topic) s.active.problem = null;
  s.active.lang = lang;
  s.active.topic = topic;
  saveState(s);
  const tdir = path.join(ROOT, lang, topic);
  fs.mkdirSync(tdir, { recursive: true });
  writeIfMissing(path.join(tdir, 'NOTES.md'), notesDoc(topics[topic].title, lang));
  console.log((created ? 'Created' : 'Resumed') + ' topic ' + lang + '/' + topic + ' (' + topics[topic].title + ')');
  console.log('  notes:    ' + path.join(tdir, 'NOTES.md'));
  console.log('  problems: ' + topics[topic].problems.length);
  console.log('Next: node coach.mjs problem --title "..."');
}

function cmdProblem() {
  const s = mustState();
  const lang = opts.lang || s.active.lang;
  const topic = opts.topic || s.active.topic;
  if (!lang || !topic) die('No active topic. Run: node coach.mjs start --lang js --topic loops');
  const t = getTopic(s, lang, topic);
  if (!t) die('Unknown topic ' + lang + '/' + topic);
  const title = opts.title;
  if (!title) die('problem needs --title "Problem name"');
  const n = t.problems.length + 1;
  const id = 'p' + String(n).padStart(2, '0') + '-' + (opts.slug ? slugify(opts.slug) : slugify(title));
  if (t.problems.some(function (p) { return p.id === id; })) die('Problem ' + id + ' already exists');
  const ext = opts.ext || defaultExt(lang);
  const pdir = path.join(ROOT, lang, topic, id);
  fs.mkdirSync(pdir, { recursive: true });
  writeIfMissing(path.join(pdir, 'problem.md'), problemDoc(title, lang));
  writeIfMissing(path.join(pdir, 'solution.' + ext), starterCode(lang));
  writeIfMissing(path.join(pdir, 'tests.' + ext), testStub(lang));
  writeIfMissing(path.join(pdir, 'hints.md'), hintsDoc(title));
  const meta = { lang: lang, topic: topic, id: id, title: title, ext: ext, testCmd: opts.test || defaultTest(lang, ext) };
  fs.writeFileSync(path.join(pdir, '.coach.json'), JSON.stringify(meta, null, 2) + '\n');
  t.problems.push({
    id: id, title: title, dir: [lang, topic, id].join('/'), ext: ext, testCmd: meta.testCmd,
    status: 'active', startedAt: iso(), solvedAt: null, checks: 0, lastCheck: 'none',
    lastCheckAt: null, hints: 0, revealed: false, skipped: false, explain: '', reviewStage: 0, reviewDue: null
  });
  s.active.problem = id;
  saveState(s);
  console.log('Problem ' + id + ': ' + title);
  console.log('  statement: ' + path.join(pdir, 'problem.md'));
  console.log('  code here: ' + path.join(pdir, 'solution.' + ext));
  console.log('  tests:     ' + path.join(pdir, 'tests.' + ext));
  console.log('  hints:     ' + path.join(pdir, 'hints.md'));
  console.log('Fill problem.md, tests and hints.md first, then hand it to the learner.');
}

function cmdCheck() {
  const s = mustState();
  let tgt;
  let reviewRec = null;
  if (opts.dir) {
    const d = requireInsideRoot(path.resolve(ROOT, String(opts.dir)), '--dir');
    const mp0 = path.join(d, '.coach.json');
    if (!fs.existsSync(mp0)) die('No .coach.json in ' + d);
    const m = JSON.parse(fs.readFileSync(mp0, 'utf8'));
    tgt = { lang: m.lang, topic: m.topic, p: { id: m.id, title: m.title, ext: m.ext }, dir: d };
    const relDir = path.relative(ROOT, d).split(path.sep).join('/');
    reviewRec = s.reviews.find(function (r) { return String(r.dir).replace(/\\/g, '/') === relDir; });
  } else {
    tgt = activeTarget(s);
  }
  const metaPath = path.join(tgt.dir, '.coach.json');
  if (!fs.existsSync(metaPath)) die('Missing .coach.json in ' + tgt.dir);
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  const timeout = Math.max(5, Number(opts.timeout || 120)) * 1000;
  const started = Date.now();
  const r = spawnSync(meta.testCmd, { cwd: tgt.dir, shell: true, encoding: 'utf8', timeout: timeout, windowsHide: true });
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  const pass = r.status === 0;
  if (reviewRec) {
    reviewRec.checks = (reviewRec.checks || 0) + 1;
    reviewRec.lastCheck = pass ? 'pass' : 'fail';
  } else {
    tgt.p.checks = (tgt.p.checks || 0) + 1;
    tgt.p.lastCheck = pass ? 'pass' : 'fail';
    tgt.p.lastCheckAt = iso();
    if (tgt.p.status !== 'solved') tgt.p.status = 'active';
  }
  saveState(s);
  console.log('Problem: ' + tgt.p.id + ' - ' + tgt.p.title + (reviewRec ? '  [review]' : ''));
  console.log('Command: ' + meta.testCmd);
  console.log('Result:  ' + (pass ? 'PASS' : 'FAIL') + '  (exit ' + r.status + ', ' + (Math.round((Date.now() - started) / 100) / 10) + 's)');
  if (r.error && r.error.code === 'ETIMEDOUT') console.log('ERROR: timed out after ' + timeout / 1000 + 's');
  const lines = out.split(/\r?\n/);
  if (out) {
    console.log('--- output (last ' + Math.min(lines.length, 60) + ' lines) ---');
    console.log(lines.slice(-60).join('\n'));
  }
}

function parseSections(md) {
  const out = [];
  let cur = null;
  md.split(/\r?\n/).forEach(function (line) {
    const m = line.match(/^##\s+(.*)$/);
    if (m) {
      if (cur) out.push(cur);
      cur = { title: m[1].trim(), body: '' };
    } else if (cur) {
      cur.body += line + '\n';
    }
  });
  if (cur) out.push(cur);
  return out;
}

function cmdHint() {
  const s = mustState();
  const tgt = activeTarget(s);
  const hp = path.join(tgt.dir, 'hints.md');
  if (!fs.existsSync(hp)) die('No hints.md in ' + tgt.dir + '. Write four tiers first.');
  const sections = parseSections(fs.readFileSync(hp, 'utf8'));
  if (!sections.length) die('hints.md has no "## " sections.');
  if (opts.list) {
    sections.forEach(function (sec, i) { console.log('L' + (i + 1) + '  ' + sec.title); });
    return;
  }
  const cap = Math.min(Number(s.settings.hintCap || 4), sections.length);
  let want = opts.level ? Number(opts.level) : (tgt.p.hints || 0) + 1;
  if (want > cap) {
    console.log('All ' + cap + ' hint tiers used for ' + tgt.p.id + '.');
    console.log('Next step is an attempt review or a reveal, not another hint.');
    want = cap;
  }
  if (!Number.isFinite(want) || want < 1) die('Bad --level. Use 1-' + cap + '.');
  tgt.p.hints = Math.max(tgt.p.hints || 0, want);
  saveState(s);
  const sec = sections[want - 1];
  console.log('Hint ' + want + '/' + cap + ' - ' + sec.title);
  console.log(sec.body.trim());
}

function cmdDone() {
  const s = mustState();
  const tgt = activeTarget(s);
  const p = tgt.p;
  if (opts.skip) {
    p.status = 'skipped';
    p.skipped = true;
    p.solvedAt = iso();
    p.reviewStage = 0;
    p.reviewDue = addDays(3);
    p.explain = String(opts.reason || 'skipped');
    p.outcome = 'skipped';
    s.active.problem = null;
    saveState(s);
    console.log('Marked ' + p.id + ' skipped (' + p.explain + '). It returns in review on ' + p.reviewDue + '.');
    return;
  }
  if (!hasAttempt(tgt.dir, p.ext, tgt.lang)) die('solution.' + p.ext + ' still looks untouched. The learner must write an attempt first: ' + path.join(tgt.dir, 'solution.' + p.ext));
  if (p.lastCheck === 'none' && !opts.force) die('Run check first so the attempt is on the record: node coach.mjs check');
  if (p.lastCheck === 'fail' && !opts.force) die('Tests are failing. Fix them, or use --force to advance anyway (recorded as unverified).');
  if (!opts.explain) die('Explain the solution in one line: node coach.mjs done --explain "..."');
  p.status = 'solved';
  p.skipped = false;
  p.solvedAt = iso();
  p.explain = String(opts.explain);
  p.unverified = p.lastCheck !== 'pass';
  p.outcome = p.unverified ? 'unverified' : 'tests-pass';
  p.reviewStage = 0;
  p.reviewDue = addDays(s.settings.reviewDays[0]);
  s.active.problem = null;
  saveState(s);
  console.log('Solved ' + p.id + ': ' + p.title + (p.unverified ? '  [unverified: tests were not passing]' : ''));
  console.log('Review scheduled for ' + p.reviewDue + '.');
}

function cmdAdvance() {
  const s = mustState();
  const lang = opts.lang || s.active.lang;
  const topic = opts.topic || s.active.topic;
  if (!lang || !topic) die('No active topic.');
  const t = getTopic(s, lang, topic);
  if (!t) die('Unknown topic ' + lang + '/' + topic);
  const open = t.problems.filter(function (p) { return p.status !== 'solved' && !p.skipped; });
  if (open.length) die('Cannot advance: open problem(s) ' + open.map(function (p) { return p.id; }).join(', ') + '. Finish or skip them first.');
  t.status = 'done';
  s.active.topic = null;
  s.active.problem = null;
  saveState(s);
  console.log('Topic ' + lang + '/' + topic + ' complete: ' + t.problems.length + ' problem(s).');
  console.log('Pick the next topic from references/curriculum.md:');
  console.log('  node coach.mjs start --lang ' + lang + ' --topic <next> --title "..."');
}

function dueList(s) {
  const out = [];
  const now = today();
  Object.keys(s.languages).forEach(function (lang) {
    const topics = s.languages[lang].topics || {};
    Object.keys(topics).forEach(function (topic) {
      topics[topic].problems.forEach(function (p) {
        if (p.status === 'solved' && p.reviewDue && p.reviewDue <= now) out.push({ lang: lang, topic: topic, p: p });
      });
    });
  });
  return out;
}

function startReview(s, task) {
  const p = task.p;
  const srcdir = path.join(ROOT, p.dir);
  const rdir = path.join(REVIEW_DIR, today() + '-' + p.id);
  fs.mkdirSync(rdir, { recursive: true });
  ['problem.md', 'hints.md', 'tests.' + p.ext, '.coach.json'].forEach(function (f) {
    const src = path.join(srcdir, f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(rdir, f));
  });
  const sol = path.join(srcdir, 'solution.' + p.ext);
  if (fs.existsSync(sol)) fs.copyFileSync(sol, path.join(rdir, 'previous_solution.' + p.ext));
  fs.writeFileSync(path.join(rdir, 'solution.' + p.ext), starterCode(task.lang));
  const rid = 'r' + String(s.reviews.length + 1).padStart(2, '0');
  s.reviews.push({
    id: rid, problem: p.id, lang: task.lang, topic: task.topic,
    dir: path.join('_review', path.basename(rdir)), startedAt: iso(), done: false
  });
  saveState(s);
  console.log('Review ' + rid + ' started for ' + p.id + ' (' + task.lang + '/' + task.topic + ')');
  console.log('  from scratch: ' + path.join(rdir, 'solution.' + p.ext));
  console.log('  your old try: ' + path.join(rdir, 'previous_solution.' + p.ext) + '  (do not open until done)');
  console.log('Same test command: ' + p.testCmd);
  console.log('When it passes: node coach.mjs review --done ' + rid);
}

function cmdReview() {
  const s = mustState();
  if (opts.done) {
    const want = String(opts.done);
    const rv = s.reviews.find(function (r) { return r.id === want || r.problem === want; });
    if (!rv) die('No review with id or problem ' + want);
    if (rv.done) die('Review ' + rv.id + ' is already done');
    if (rv.lastCheck !== 'pass' && !opts.force) die('Review tests have not passed. Grade it first: node coach.mjs check --dir "' + rv.dir + '" (or use --force).');
    rv.done = true;
    rv.outcome = rv.lastCheck === 'pass' ? 'reviewed' : 'reviewed-unverified';
    rv.finishedAt = iso();
    const hit = findProblem(s, rv.problem);
    let next = 'n/a';
    if (hit) {
      const stages = s.settings.reviewDays;
      hit.p.reviewStage = Math.min((hit.p.reviewStage || 0) + 1, stages.length - 1);
      hit.p.reviewDue = addDays(stages[hit.p.reviewStage]);
      if (rv.outcome === 'reviewed') hit.p.reviewed = true;
      next = hit.p.reviewDue;
    }
    saveState(s);
    console.log('Review ' + rv.id + ' recorded. Next review: ' + next);
    return;
  }
  const due = dueList(s);
  if (opts.start) {
    let task = due[0];
    if (typeof opts.start === 'string') {
      const hit = findProblem(s, String(opts.start));
      if (!hit) die('No problem with id ' + opts.start);
      task = hit;
    }
    if (!task) { console.log('No reviews due today. Nothing to start.'); return; }
    startReview(s, task);
    return;
  }
  if (!due.length) { console.log('No reviews due today.'); return; }
  console.log('Reviews due (' + due.length + '):');
  due.forEach(function (d) {
    console.log('  ' + pad(d.p.id, 26) + pad(d.lang + '/' + d.topic, 22) + 'due ' + d.p.reviewDue);
  });
  console.log('Start one: node coach.mjs review --start ' + due[0].p.id);
}

function runtimeLine() {
  const probes = [
    { name: 'node', cmd: 'node', args: ['-v'] },
    { name: 'python', cmd: 'python', args: ['--version'] },
    { name: 'gcc', cmd: 'gcc', args: ['--version'] },
    { name: 'rustc', cmd: 'rustc', args: ['--version'] },
    { name: 'go', cmd: 'go', args: ['version'] }
  ];
  return probes.map(function (p) {
    const r = spawnSync(p.cmd + ' ' + p.args.join(' '), { shell: true, encoding: 'utf8', timeout: 4000, windowsHide: true });
    const txt = ((r.stdout || '') + (r.stderr || '')).split(/\r?\n/)[0].trim();
    if (r.status !== 0 || !txt) return p.name + ' missing';
    return p.name + ' ' + txt.replace(/^[^0-9]*/, '').slice(0, 20);
  }).join(' | ');
}

function masteryOf(t) {
  const out = { total: t.problems.length, pct: 0, verified: 0, unverified: 0, skipped: 0, reviewed: 0, label: 'new' };
  if (!out.total) return out;
  let score = 0;
  t.problems.forEach(function (p) {
    if (p.status === 'solved') {
      if (p.unverified) { score += 0.5; out.unverified++; } else { score += 1; out.verified++; }
    } else if (p.skipped) {
      out.skipped++;
    }
    if (p.reviewed) out.reviewed++;
  });
  out.pct = Math.round((score / out.total) * 100);
  out.label = out.pct >= 80 ? 'solid' : out.pct >= 50 ? 'shaky' : 'new';
  return out;
}

function statsOf(s) {
  const st = { total: 0, solved: 0, skipped: 0, attempted: 0, hints: 0, revealed: 0, topicsDone: 0, topicsOpen: 0, theoryDone: 0, rows: [] };
  Object.keys(s.languages).forEach(function (lang) {
    const topics = s.languages[lang].topics || {};
    Object.keys(topics).forEach(function (topic) {
      const t = topics[topic];
      if (t.theory && t.theory.read) st.theoryDone++;
      if (t.status === 'done') st.topicsDone++;
      else if (t.problems.length) st.topicsOpen++;
      const solved = t.problems.filter(function (p) { return p.status === 'solved'; }).length;
      const skipped = t.problems.filter(function (p) { return p.skipped; }).length;
      st.rows.push({ lang: lang, topic: topic, t: t, solved: solved, skipped: skipped });
      t.problems.forEach(function (p) {
        st.total++;
        if (p.status === 'solved') st.solved++;
        if (p.skipped) st.skipped++;
        if (p.checks > 0 || p.status === 'solved' || p.skipped) st.attempted++;
        st.hints += p.hints || 0;
        if (p.revealed) st.revealed++;
      });
    });
  });
  return st;
}

function renderProgress(s) {
  const st = statsOf(s);
  const due = dueList(s);
  const lines = [];
  lines.push('# Code Coach progress', '');
  lines.push('Updated: ' + iso(), '');
  lines.push('- Problems: **' + st.solved + ' solved**, ' + st.attempted + ' attempted, ' + st.skipped + ' skipped, ' + st.total + ' total');
  lines.push('- Hints used: ' + st.hints + ' | solutions revealed: ' + st.revealed);
  lines.push('- Topics: ' + st.topicsDone + ' done, ' + st.topicsOpen + ' in progress');
  lines.push('- Theory cards covered: ' + st.theoryDone);
  lines.push('- Reviews due: ' + due.length, '');
  if (due.length) {
    due.slice(0, 10).forEach(function (d) { lines.push('- ' + d.p.id + ' (' + d.lang + '/' + d.topic + ') due ' + d.p.reviewDue); });
    lines.push('');
  }
  lines.push('## Topics', '');
  lines.push('| Language | Topic | Solved | Skipped | Total | Mastery | Status |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  st.rows.forEach(function (r) {
    const m = masteryOf(r.t);
    lines.push('| ' + r.lang + ' | ' + r.topic + ' | ' + r.solved + ' | ' + r.skipped + ' | ' + r.t.problems.length + ' | ' + m.pct + '% ' + m.label + ' | ' + (r.t.status || 'active') + ' |');
  });
  lines.push('');
  const solved = [];
  Object.keys(s.languages).forEach(function (lang) {
    const topics = s.languages[lang].topics || {};
    Object.keys(topics).forEach(function (topic) {
      topics[topic].problems.forEach(function (p) {
        if (p.status === 'solved') solved.push({ lang: lang, topic: topic, p: p });
      });
    });
  });
  solved.sort(function (a, b) { return String(b.p.solvedAt).localeCompare(String(a.p.solvedAt)); });
  lines.push('## Recent solves', '');
  if (!solved.length) lines.push('_none yet_');
  solved.slice(0, 8).forEach(function (x) {
    lines.push('- ' + x.p.id + ' - ' + x.p.title + ' (' + x.lang + '/' + x.topic + ')' + (x.p.unverified ? ' - unverified' : ''));
  });
  lines.push('');
  fs.mkdirSync(ROOT, { recursive: true });
  fs.writeFileSync(PROGRESS_PATH, lines.join('\n'));
}

function cmdTheory() {
  const s = mustState();
  const lang = opts.lang || s.active.lang;
  const topic = opts.topic || s.active.topic;
  if (!lang || !topic) die('No active topic.');
  const t = getTopic(s, lang, topic);
  if (!t) die('Unknown topic ' + lang + '/' + topic);
  const level = String(opts.status || 'quizzed');
  t.theory = t.theory || { read: false, quiz: 'none' };
  t.theory.read = true;
  t.theory.quiz = level === 'read' ? 'pending' : 'pass';
  t.theory.at = iso();
  saveState(s);
  console.log('Theory ' + lang + '/' + topic + ': read, quiz ' + t.theory.quiz);
}

function cmdReveal() {
  const s = mustState();
  const tgt = activeTarget(s);
  if ((tgt.p.hints || 0) < 3) die('Hints used: ' + (tgt.p.hints || 0) + '. Work the ladder to L3 first; reveal needs at least 3 hints.');
  if ((tgt.p.checks || 0) < 2) die('Only ' + (tgt.p.checks || 0) + ' test run(s). Attempt it at least twice before a reveal.');
  tgt.p.revealed = true;
  saveState(s);
  console.log('Reveal allowed for ' + tgt.p.id + '.');
  console.log('Write the reference answer to: ' + path.join(tgt.dir, 'solution_ref.' + tgt.p.ext));
  console.log('Never overwrite solution.' + tgt.p.ext + '. The learner retypes it from memory next session.');
}

function cmdBuild() {
  const s = mustState();
  const lang = safeLang(opts.lang || s.active.lang || 'js');
  if (!opts.topic) die('build needs --topic <final-topic>');
  const finalTopic = slugify(opts.topic);
  const sources = String(opts.from || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x.length > 0; });
  if (!sources.length) die('build needs --from <topic-a>,<topic-b>,<topic-c>');
  const t = getTopic(s, lang, finalTopic);
  if (!t) die('Unknown topic ' + lang + '/' + finalTopic);
  const missing = [];
  sources.forEach(function (st) { const stt = getTopic(s, lang, st); if (!stt || stt.status !== 'done') missing.push(st); });
  if (missing.length) die('Cannot build yet: sources not done: ' + missing.join(', '));
  const n = t.problems.length + 1;
  const id = 'p' + String(n).padStart(2, '0') + '-build-' + slugify(opts.name || 'build');
  if (t.problems.some(function (p) { return p.id === id; })) die('Problem ' + id + ' already exists');
  const ext = safeExt(opts.ext || defaultExt(lang));
  const bdir = path.join(ROOT, lang, finalTopic, id);
  fs.mkdirSync(bdir, { recursive: true });
  fs.writeFileSync(path.join(bdir, 'problem.md'), [
    '# ' + (opts.name || 'Build'),
    '',
    '## Goal',
    'Combine: ' + sources.join(', ') + '.',
    '',
    '## Problem',
    '<!-- coach: replace with the task. -->',
    '',
    '## Concepts practised',
    '- ' + sources.join(' + '),
    '',
    '## Edge cases',
    '- ',
    ''
  ].join('\n'));
  fs.writeFileSync(path.join(bdir, 'solution.' + ext), starterCode(lang));
  fs.writeFileSync(path.join(bdir, 'tests.' + ext), testStub(lang));
  fs.writeFileSync(path.join(bdir, 'hints.md'), hintsDoc(opts.name || 'Build'));
  fs.writeFileSync(path.join(bdir, '.coach.json'), JSON.stringify({ lang: lang, topic: finalTopic, id: id, title: opts.name || 'Build', ext: ext, testCmd: defaultTest(lang, ext), sources: sources, isBuild: true }, null, 2) + '\n');
  t.problems.push({
    id: id, title: opts.name || 'Build', dir: [lang, finalTopic, id].join('/'), ext: ext, testCmd: defaultTest(lang, ext),
    status: 'active', startedAt: iso(), solvedAt: null, checks: 0, lastCheck: 'none', lastCheckAt: null, hints: 0, revealed: false, skipped: false, explain: '', reviewStage: 0, reviewDue: null, isBuild: true
  });
  s.active.lang = lang;
  s.active.topic = finalTopic;
  s.active.lang = lang;
  s.active.topic = finalTopic;
  s.active.problem = id;
  saveState(s);
  console.log('Build problem ' + id + ' created from: ' + sources.join(', '));
  console.log('  goal: ' + bdir);
  console.log('  write here: ' + path.join(bdir, 'solution.' + ext));
}

function cmdMastery() {
  const s = mustState();
  console.log('Mastery is evidence-weighted, not a completion flag.');
  console.log('verified solve = 1.0, unverified solve = 0.5, skip = 0, a passed review marks confidence.');
  console.log('');
  let any = false;
  Object.keys(s.languages).forEach(function (lang) {
    const topics = s.languages[lang].topics || {};
    Object.keys(topics).forEach(function (topic) {
      const tt = topics[topic];
      if (!tt.problems.length) return;
      any = true;
      const m = masteryOf(tt);
      const hints = tt.problems.reduce(function (a, p) { return a + (p.hints || 0); }, 0);
      console.log(pad(lang + '/' + topic, 26) + pad(m.pct + '% ' + m.label, 13) + 'verified ' + m.verified + ', unverified ' + m.unverified + ', skipped ' + m.skipped + ', reviewed ' + m.reviewed + ', hints ' + hints);
    });
  });
  if (!any) console.log('No problems yet.');
}

function cmdDiagnose() {
  const s = loadState() || blankState();
  const lang = safeLang(opts.lang || s.active.lang || 'js');
  s.languages[lang] = s.languages[lang] || { topics: {} };
  const l = s.languages[lang];
  const ladder = [
    { max: 0, topic: 'values-and-types', note: 'start at values, printing and variables' },
    { max: 1, topic: 'conditions', note: 'start at conditions, then loops' },
    { max: 2, topic: 'loops', note: 'start at loops and accumulators' },
    { max: 3, topic: 'functions', note: 'start at functions, then arrays' },
    { max: 4, topic: 'arrays-lists', note: 'start at arrays and maps; skip the basics' },
    { max: 5, topic: 'strings', note: 'start at strings and data structures' }
  ];
  if (opts.score === undefined) {
    if (!l.diagnostic) {
      console.log('No diagnostic recorded for ' + lang + '.');
      console.log('Ask the five placement questions (references/curriculum.md), then record:');
      console.log('  node coach.mjs diagnose --lang ' + lang + ' --score <0-5> [--level beginner]');
      return;
    }
    console.log('Diagnostic ' + lang + ': ' + l.diagnostic.score + '/5 (' + l.diagnostic.level + ') on ' + String(l.diagnostic.at).slice(0, 10));
    console.log('Recommended start: ' + l.diagnostic.startTopic + ' - ' + l.diagnostic.note);
    return;
  }
  const score = Number(opts.score);
  if (!Number.isFinite(score) || score < 0 || score > 5) die('--score must be a number 0-5');
  const level = opts.level || (score <= 1 ? 'beginner' : score <= 3 ? 'early' : 'intermediate');
  const rec = ladder.find(function (d) { return score <= d.max; });
  l.diagnostic = { at: iso(), score: score, level: String(level), startTopic: rec.topic, note: rec.note };
  if (!s.active.lang) s.active.lang = lang;
  saveState(s);
  console.log('Diagnostic recorded for ' + lang + ': ' + score + '/5 (' + level + ')');
  console.log('Recommended start: ' + rec.topic + ' - ' + rec.note);
}

function cmdStatus() {
  const s = loadState();
  if (!s) {
    console.log('Code Coach is not initialized at ' + ROOT);
    console.log('Start with: node coach.mjs start --lang js --topic loops --title "Loops"');
    return;
  }
  if (opts.json) { console.log(JSON.stringify(s, null, 2)); return; }
  console.log('Code Coach - ' + ROOT);
  console.log('Runtimes: ' + runtimeLine());
  const st = statsOf(s);
  Object.keys(s.languages).forEach(function (lang) {
    const langDiag = s.languages[lang] && s.languages[lang].diagnostic;
    console.log('');
    console.log(lang.toUpperCase() + (langDiag ? '  (diagnosed ' + langDiag.score + '/5 -> ' + langDiag.startTopic + ')' : ''));
    st.rows.filter(function (r) { return r.lang === lang; }).forEach(function (r) {
      const total = r.t.problems.length;
      const open = r.t.problems.filter(function (p) { return p.status !== 'solved' && !p.skipped; });
      let line = '  ' + pad(r.topic, 16) + bar(total ? r.solved / total : 0, 10) + '  ' + r.solved + '/' + total;
      if (r.skipped) line += ' +' + r.skipped + ' skipped';
      if (total) { const m = masteryOf(r.t); line += '  ' + m.pct + '% ' + m.label; }
      if (r.t.theory && r.t.theory.read) line += '  [theory]';
      if (r.t.status === 'done') line += '  [done]';
      else if (open.length) line += '  open: ' + open.map(function (p) { return p.id; }).join(', ');
      else if (!total) line += '  (no problems yet)';
      console.log(line);
    });
  });
  const due = dueList(s);
  console.log('');
  console.log('Problems: ' + st.solved + ' solved, ' + st.skipped + ' skipped, ' + st.attempted + ' attempted / ' + st.total + ' total');
  console.log('Hints: ' + st.hints + '   Revealed: ' + st.revealed + '   Theory covered: ' + st.theoryDone + '   Reviews due: ' + due.length);
  if (s.active.problem) {
    const t = getTopic(s, s.active.lang, s.active.topic);
    const p = t && t.problems.find(function (x) { return x.id === s.active.problem; });
    if (p) {
      console.log('');
      console.log('Active: ' + s.active.lang + '/' + s.active.topic + '/' + p.id + ' - ' + p.title);
      console.log('  code: ' + path.join(ROOT, p.dir, 'solution.' + p.ext));
      console.log('  next: node coach.mjs check');
    }
  } else if (s.active.topic) {
    console.log('');
    console.log('Active topic: ' + s.active.lang + '/' + s.active.topic + ' - no active problem');
    console.log('  next: node coach.mjs problem --title "..."');
  }
}

function cmdDoctor() {
  console.log('Code Coach doctor');
  console.log('  root: ' + ROOT + (fs.existsSync(ROOT) ? '' : '  (not created yet)'));
  const probes = [
    { track: 'js, ts', name: 'node', cmd: 'node', args: ['-v'] },
    { track: 'python', name: 'python', cmd: 'python', args: ['--version'] },
    { track: 'c', name: 'gcc', cmd: 'gcc', args: ['--version'] },
    { track: 'cpp', name: 'g++', cmd: 'g++', args: ['--version'] },
    { track: 'rust', name: 'rustc', cmd: 'rustc', args: ['--version'] },
    { track: 'go', name: 'go', cmd: 'go', args: ['version'] }
  ];
  const ok = [];
  probes.forEach(function (p) {
    const r = spawnSync(p.cmd + ' ' + p.args.join(' '), { shell: true, encoding: 'utf8', timeout: 4000, windowsHide: true });
    const txt = ((r.stdout || '') + (r.stderr || '')).split(/\r?\n/)[0].trim();
    if (r.status === 0 && txt) {
      ok.push(p.track);
      console.log('  [ok]      ' + pad(p.name, 8) + txt.slice(0, 60));
    } else {
      console.log('  [missing] ' + pad(p.name, 8) + 'needed for the ' + p.track + ' track');
    }
  });
  console.log('');
  console.log('Usable tracks: ' + (ok.length ? ok.join(', ') : 'none'));
}

function cmdRender() {
  const s = mustState();
  renderProgress(s);
  console.log('Wrote ' + PROGRESS_PATH);
}

switch (cmd) {
  case 'start': cmdStart(); break;
  case 'problem': cmdProblem(); break;
  case 'check': cmdCheck(); break;
  case 'hint': cmdHint(); break;
  case 'done': cmdDone(); break;
  case 'advance': cmdAdvance(); break;
  case 'review': cmdReview(); break;
  case 'status': cmdStatus(); break;
  case 'doctor': cmdDoctor(); break;
  case 'theory': cmdTheory(); break;
  case 'mastery': cmdMastery(); break;
  case 'build': cmdBuild(); break;
  case 'diagnose': cmdDiagnose(); break;
  case 'reveal': cmdReveal(); break;
  case 'render': cmdRender(); break;
  default:
    console.log('Code Coach - hands-on programming practice');
    console.log('');
    console.log('Usage: node coach.mjs <command> [--options]');
    console.log('');
    console.log('  doctor                          check language runtimes');
    console.log('  status [--json]                 progress, mastery, active problem, due reviews');
    console.log('  diagnose [--score 0-5]          record placement, recommend a start topic');
    console.log('  mastery                         evidence-weighted report per topic');
    console.log('  build --lang <lang> --topic <final> --from a,b --name "<name>"  start a small build');
    console.log('  start --lang js --topic loops   create/activate a topic workspace');
    console.log('  problem --title "Countdown"     scaffold the next problem');
    console.log('  check [--timeout 120]           run the problem tests');
    console.log('  hint [--level 1-4]              reveal the next hint tier');
    console.log('  done --explain "..."            record a solved problem');
    console.log('  done --skip --reason "..."      skip, keep it in review');
    console.log('  theory [--status read]          record that the theory card was covered');
    console.log('  reveal                          allow a reference solution after 3 hints + 2 attempts');
    console.log('  advance                         close a topic when nothing is open');
    console.log('  review [--start id] [--done id] spaced review');
    console.log('  render                          rewrite PROGRESS.md');
    console.log('');
    console.log('Root: ' + ROOT + '  (set LEARN_ROOT to change)');
}
