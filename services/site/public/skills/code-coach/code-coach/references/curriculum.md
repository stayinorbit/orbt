# Curriculum, tracks and test harnesses

## Tracks

Run `doctor` before promising anything.

| Track | Runtime | Ext | Default test command | Notes |
| --- | --- | --- | --- | --- |
| `js` | node | js | `node tests.js` | Default. CommonJS harness, no package.json needed. |
| `ts` | node 22+ | ts | `node tests.ts` | Add `{"type":"module"}` package.json in the problem dir; erasable syntax only. |
| `python` | python / py | py | `python tests.py` | On Windows try `py tests.py` if `python` is the Store stub. |
| `c` | gcc | c | `gcc -O2 -Wall -Wextra solution.c tests.c -o tests.exe && tests.exe` | Solution must not define `main` when tests do. |
| `cpp` | g++ | cpp | `g++ -O2 -Wall -Wextra solution.cpp tests.cpp -o tests.exe && tests.exe` | Same main rule. |
| `rust` | rustc | rs | `rustc -O tests.rs -o tests.exe && tests.exe` | Test file `include!`s the solution; solution has no `main`. |
| `go` | go | go | `go run tests.go solution.go` | Both `package main`; only the test file has `main`. |

If the learner's runtime is missing: say exactly what is missing, then offer to install it
or pick another available track. Do not silently downgrade.

## Topic ladder

Shared order for every language. Skip topics the learner already knows — ask once,
then move on. Prerequisites matter: do not start `functions` before `loops` unless the
learner demonstrates it.

| # | id | Focus |
| --- | --- | --- |
| 1 | values-and-types | literals, numbers vs strings, booleans, printing |
| 2 | variables | naming, assignment, mutation vs const |
| 3 | operators | arithmetic, comparison, logical, precedence |
| 4 | conditions | if / else if / else, truthiness, early return |
| 5 | loops | for, while, counters, accumulators, break/continue |
| 6 | functions | parameters, return values, scope, small pure functions |
| 7 | arrays-lists | index, length, iteration, push/append, filtering |
| 8 | maps-objects | key-value lookup, nesting, counting occurrences |
| 9 | strings | slicing, splitting, joining, searching, formatting |
| 10 | errors | try/catch, validation, clear failure messages |
| 11 | files | read, write, parse lines, missing-file handling |
| 12 | modules | imports, exports, splitting a program |
| 13 | testing | writing cases, edge cases, reading failures |
| 14 | recursion | base case, reduce the problem, stack traces |
| 15 | data-structures | stack, queue, set, when to use which |
| 16 | sorting-searching | built-in sort, linear vs binary search |
| 17 | structs-oop | records/classes, methods, invariants |
| 18 | async | callbacks, promises/async, ordering |
| 19 | small-project | multi-file build using earlier topics |

A topic is 3-5 problems; `loops` and `functions` get 5-6. Never start a new topic while
the current one has open problems.

## Problem mix per topic

| Kind | Share | Shape |
| --- | --- | --- |
| warmup | 1 | one idea, 5 minutes, builds confidence |
| core | 2 | the actual concept, 10 minutes |
| debug | 1 | broken code in `problem.md`; learner fixes it |
| build | 1 | 15-20 minutes, combines 2-3 ideas from the topic |
| stretch | optional | only if the learner asks for more |

Every problem must be testable automatically and solvable in 5-20 minutes at the
learner's level. If a problem needs an essay answer, it is the wrong problem.

## Placement diagnostic

Five questions, one at a time, no editor. Score 1 per correct answer.

1. What does this print? `x = 3`, then `x = x + 2`, then `print(x)` — 5
2. `n = 7`: write the condition that is true when n is even — `n % 2 == 0`
3. What is the last value printed? `for i in range(1, 4): print(i)` — 3
4. What does a function return if it has no return statement? — nothing / null
5. In `[3, 8, 1]`, which index holds 8? — 1

Score 0-1 -> `values-and-types`; 2 -> `conditions`; 3 -> `loops`; 4 -> `functions`;
5 -> `arrays-lists`. Record with `diagnose --score <n>`. The score decides the start;
"what is your level" guesses do not.

## On-demand topics

A named topic ("binary search in C", "closures in JS") gets its own workspace and a
mini-ladder. No curriculum edit is needed.

| Step | Problem | Example (binary search in C) |
| --- | --- | --- |
| 1 | trace by hand | "Which indices are compared for [1,3,5,7], target 5?" |
| 2 | smallest implementation | "Return the index, or -1 when absent." |
| 3 | debug | broken mid calculation; find the bug |
| 4 | edges | empty, one element, not found, duplicates |
| 5 | stretch | count comparisons, or first occurrence |

Check one prerequisite question first. If they cannot write a loop and compare values,
teach loops first and say why. Three problems is enough for a narrow algorithm; five for
a broad idea.

## After a topic group: a small build

When three topics in a row are done, offer one build problem that combines them (arrays
+ loops + functions -> "word frequency counter"). Use the build recipe, 15-20 minutes,
as the last problem in that topic. Do not open a new topic for it.

## Theory card

At most 12 lines. Example for `loops`:

    Theory: loops (5 min)
    A loop repeats a block while a condition holds. Use "for" when you know how many
    times; "while" when you stop on a condition. Every loop has three parts: a start,
    a condition, and a step that moves toward the end.

        for (let i = 0; i < 3; i++) console.log(i);   // 0 1 2

    Check yourself:
    1. What prints if the condition is i <= 3?
    2. When is "while" a better fit than "for"?
    3. What happens if the step is missing?

Ask, wait for answers, correct briefly, then scaffold. If the learner answers all three
wrong, re-teach with one different example before coding — do not skip ahead.

## Test harnesses

Rules for every harness: print one line per case, print actual vs expected on failure,
exit 0 only when everything passes, cover at least 3 normal cases and 2 edge cases
(empty, zero, negative, one element, wrong type).

### JavaScript (CommonJS)

    const { solve } = require('./solution.js');

    const cases = [
      { name: 'doubles 2', args: [2], expected: 4 },
      { name: 'zero', args: [0], expected: 0 },
      { name: 'negative', args: [-3], expected: -6 },
      { name: 'fraction', args: [0.5], expected: 1 },
      { name: 'big', args: [1e6], expected: 2e6 },
    ];

    let failed = 0;
    for (const c of cases) {
      let got;
      try { got = solve.apply(null, c.args); } catch (e) { got = 'threw: ' + e.message; }
      const ok = Object.is(got, c.expected);
      console.log((ok ? 'PASS ' : 'FAIL ') + c.name + ' -> ' + JSON.stringify(got) + (ok ? '' : ' expected ' + JSON.stringify(c.expected)));
      if (!ok) failed++;
    }
    console.log(failed ? failed + ' case(s) failed' : 'all ' + cases.length + ' cases passed');
    process.exit(failed ? 1 : 0);

### TypeScript

Add `package.json`: `{"type":"module"}`. Use only erasable syntax (no enums, no
namespaces). Import with the explicit extension:

    import { solve } from './solution.ts';

Keep the same case table and exit logic as JavaScript.

### Python

    from solution import solve

    cases = [
        ('doubles 2', (2,), 4),
        ('zero', (0,), 0),
        ('negative', (-3,), -6),
        ('empty list', ([],), 0),
        ('one item', ([7],), 7),
    ]

    failed = 0
    for name, args, expected in cases:
        try:
            got = solve(*args)
        except Exception as exc:
            got = 'threw: ' + repr(exc)
        ok = got == expected
        print(('PASS ' if ok else 'FAIL ') + name + ' -> ' + repr(got) + ('' if ok else ' expected ' + repr(expected)))
        failed += 0 if ok else 1

    print(str(len(cases) - failed) + '/' + str(len(cases)) + ' passed')
    raise SystemExit(1 if failed else 0)

### C

`solution.c` defines the function and no `main`; `tests.c` owns `main`:

    #include <stdio.h>
    #include "solution.c"

    int main(void) {
        int failed = 0;
        struct { int in; int out; const char *name; } cases[] = {
            {2, 4, "doubles 2"}, {0, 0, "zero"}, {-3, -6, "negative"},
            {1000, 2000, "large"}, {0, 0, "boundary"},
        };
        for (int i = 0; i < 5; i++) {
            int got = double_it(cases[i].in);
            int ok = got == cases[i].out;
            printf("%s %s -> %d expected %d\n", ok ? "PASS" : "FAIL", cases[i].name, got, cases[i].out);
            if (!ok) failed++;
        }
        printf("%d/%d passed\n", 5 - failed, 5);
        return failed ? 1 : 0;
    }

### C++

Same shape with `std::cout`; `solution.cpp` has no `main`.

### Rust

`solution.rs` has the function and no `main`; `tests.rs`:

    include!("solution.rs");

    fn main() {
        let cases = [(2, 4, "doubles 2"), (0, 0, "zero"), (-3, -6, "negative")];
        let mut failed = 0;
        for (input, expected, name) in cases {
            let got = double_it(input);
            let ok = got == expected;
            println!("{} {} -> {} expected {}", if ok { "PASS" } else { "FAIL" }, name, got, expected);
            if !ok { failed += 1; }
        }
        std::process::exit(if failed > 0 { 1 } else { 0 });
    }

### Go

Both files `package main`; only `tests.go` has `main`:

    package main

    import "fmt"

    func main() {
        cases := []struct{ in, out int; name string }{{2, 4, "doubles 2"}, {0, 0, "zero"}, {-3, -6, "negative"}}
        failed := 0
        for _, c := range cases {
            got := DoubleIt(c.in)
            ok := got == c.out
            fmt.Printf("%s %s -> %d expected %d\n", map[bool]string{true: "PASS", false: "FAIL"}[ok], c.name, got, c.out)
            if !ok { failed++ }
        }
        if failed > 0 { panic("cases failed") }
    }

## Adding a track

Four edits in `scripts/coach.mjs`: `defaultExt`, `defaultTest`, `starterCode`,
`testStub`; plus its probe in `cmdDoctor` and `runtimeLine`. Then add the row to the
track table above. Keep the test command in `.coach.json` when a problem needs a custom
build.
