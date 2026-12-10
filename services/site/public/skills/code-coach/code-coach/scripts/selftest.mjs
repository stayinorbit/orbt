#!/usr/bin/env node
// End-to-end self-test for coach.mjs. Run: node scripts/selftest.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const COACH = path.join(import.meta.dirname, 'coach.mjs');
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'coach-selftest-'));
let pass = 0;
let fail = 0;
const failures = [];

function coach(root, args) {
  const r = spawnSync(process.execPath, [COACH, ...args], {
    env: Object.assign({}, process.env, { LEARN_ROOT: root }),
    encoding: 'utf8', timeout: 60000, windowsHide: true
  });
  return { code: r.status, out: ((r.stdout || '') + (r.stderr || '')).trim() };
}
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; failures.push(name); console.log('FAIL ' + name + (detail ? '\n      ' + String(detail).split('\n').join('\n      ') : '')); }
}
function has(r, s) { return r.out.indexOf(s) !== -1; }
function state(root) { return JSON.parse(fs.readFileSync(path.join(root, 'state.json'), 'utf8')); }
function writePassingFixture(dir) {
  fs.writeFileSync(path.join(dir, 'solution.js'), 'function double(n) { return n * 2; }\nmodule.exports = { double };\n');
  fs.writeFileSync(path.join(dir, 'tests.js'), [
    "const { double } = require('./solution.js');",
    'const cases = [[2, 4], [0, 0], [-3, -6]];',
    'let failed = 0;',
    'for (const [input, expected] of cases) {',
    '  const got = double(input);',
    '  const ok = got === expected;',
    "  console.log((ok ? 'PASS ' : 'FAIL ') + input + ' -> ' + got);",
    '  if (!ok) failed++;',
    '}',
    'process.exit(failed ? 1 : 0);',
    ''
  ].join('\n'));
}

// ---------- group 1: full loop ----------
console.log('\n# full learning loop');
const r1 = path.join(BASE, 'learn');
ok('status before init', has(coach(r1, ['status']), 'not initialized'));
ok('start topic', coach(r1, ['start', '--lang', 'js', '--topic', 'loops', '--title', 'Loops']).code === 0);
ok('theory recorded', has(coach(r1, ['theory', '--status', 'read']), 'read'));
ok('problem scaffolded', has(coach(r1, ['problem', '--title', 'Double a number']), 'p01-double-a-number'));
const p1 = path.join(r1, 'js', 'loops', 'p01-double-a-number');
ok('untouched solution refused', coach(r1, ['done', '--explain', 'x']).code !== 0);
ok('starter tests fail', has(coach(r1, ['check']), 'FAIL'));
writePassingFixture(p1);
ok('passing tests', has(coach(r1, ['check']), 'PASS'));
ok('solve recorded', has(coach(r1, ['done', '--explain', 'multiply by two']), 'Solved'));
ok('outcome tests-pass', state(r1).languages.js.topics.loops.problems[0].outcome === 'tests-pass', JSON.stringify(state(r1).languages.js.topics.loops.problems[0]));
ok('mastery 100 solid', has(coach(r1, ['status']), '100% solid'));

ok('second problem', coach(r1, ['problem', '--title', 'Sum a list']).code === 0);
const p2 = path.join(r1, 'js', 'loops', 'p02-sum-a-list');
fs.writeFileSync(path.join(p2, 'solution.js'), 'function sum(list) { return list.reduce(function (a, b) { return a + b; }, 0); }\nmodule.exports = { sum };\n');
ok('advance blocked while open', !has(coach(r1, ['advance']), 'complete'));
ok('force-advance needs consent', coach(r1, ['done', '--force', '--explain', 'reduce adds them']).code === 0);
ok('outcome unverified', state(r1).languages.js.topics.loops.problems[1].outcome === 'unverified');
ok('advance after solve', has(coach(r1, ['advance']), 'complete'));

ok('skip topic start', coach(r1, ['start', '--lang', 'js', '--topic', 'arrays-lists', '--title', 'Arrays']).code === 0);
ok('skip problem', coach(r1, ['problem', '--title', 'First item']).code === 0);
ok('skip recorded', has(coach(r1, ['done', '--skip', '--reason', 'later']), 'skipped'));
ok('skip closes topic', has(coach(r1, ['advance']), 'complete'));

// ---------- group 2: reviews ----------
console.log('\n# spaced review');
ok('review listed or started', has(coach(r1, ['review', '--start', 'p01-double-a-number']), 'Review r01'));
const reviewDirName = fs.readdirSync(path.join(r1, '_review'))[0];
const reviewDir = path.join(r1, '_review', reviewDirName);
ok('review copy exists', fs.existsSync(path.join(reviewDir, 'solution.js')) && fs.existsSync(path.join(reviewDir, 'previous_solution.js')));
ok('review done blocked before grading', coach(r1, ['review', '--done', 'r01']).code !== 0);
ok('review starter fails', has(coach(r1, ['check', '--dir', '_review/' + reviewDirName]), 'FAIL'));
writePassingFixture(reviewDir);
ok('review passes', has(coach(r1, ['check', '--dir', '_review/' + reviewDirName]), 'PASS'));
ok('review recorded', coach(r1, ['review', '--done', 'r01']).code === 0);
ok('problem marked reviewed', state(r1).languages.js.topics.loops.problems[0].reviewed === true);

// ---------- group 3: on-demand topic with spaces in the root ----------
console.log('\n# on-demand topic and a path with spaces');
const r2 = path.join(BASE, 'learn test');
ok('free-form topic accepted', coach(r2, ['start', '--lang', 'js', '--topic', 'binary search']).code === 0);
ok('topic slugified', fs.existsSync(path.join(r2, 'js', 'binary-search')));
ok('topic titled', state(r2).languages.js.topics['binary-search'].title === 'Binary Search');
ok('problem in spaced path', coach(r2, ['problem', '--title', 'Find the index']).code === 0);
const p3 = path.join(r2, 'js', 'binary-search', 'p01-find-the-index');
writePassingFixture(p3);
ok('check in spaced path', has(coach(r2, ['check']), 'PASS'));

// ---------- group 4: guards ----------
console.log('\n# safety guards');
ok('dir traversal blocked', coach(r1, ['check', '--dir', '../../..']).code !== 0);
ok('bad language blocked', coach(r1, ['start', '--lang', 'js;rm', '--topic', 'x']).code !== 0);
const r3 = path.join(BASE, 'bad');
fs.mkdirSync(r3, { recursive: true });
fs.writeFileSync(path.join(r3, 'state.json'), '{oops');
ok('corrupt state reports cleanly', has(coach(r3, ['status']), 'not valid JSON'));

// ---------- group 5: diagnosis ----------
console.log('\n# diagnosis');
ok('diagnose records score', has(coach(r1, ['diagnose', '--lang', 'js', '--score', '2']), '2/5'));
ok('status shows diagnosis', has(coach(r1, ['status']), 'diagnosed 2/5'));
ok('mastery report runs', has(coach(r1, ['mastery']), 'evidence-weighted'));
const r4 = path.join(BASE, 'fresh-diagnose');
ok('diagnose before init', coach(r4, ['diagnose', '--lang', 'js', '--score', '3']).code === 0);
ok('diagnose creates state', fs.existsSync(path.join(r4, 'state.json')));

ok('build created from done topic', has(coach(r1, ['build', '--lang', 'js', '--topic', 'loops', '--from', 'loops', '--name', 'Word Frequencies']), 'Build problem'));
ok('build stub fails', has(coach(r1, ['check']), 'FAIL'));
ok('build blocked until attempt', coach(r1, ['done', '--explain', 'x']).code !== 0);

console.log('\n' + (fail ? 'FAILED ' : 'OK ') + pass + ' passed, ' + fail + ' failed');
console.log('temp root: ' + BASE);
if (fail) { console.log('\nFailures:\n- ' + failures.join('\n- ')); process.exit(1); }
