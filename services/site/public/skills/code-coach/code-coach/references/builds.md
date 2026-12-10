# Build problems

A build stitches finished topics into one small program.

## First build: Word Frequencies (javascript)

Goal: combine three finished skills, functions, arrays and loops, into one program that
counts word frequencies.

Problem statement:

    # Build: Word Frequencies

    ## Goal
    Take three finished skills -- functions, arrays and loops -- and combine them into one
    program: count how many times each word appears in a list of words.

    ## Problem
    Given a list of words, return the frequencies as a list of pairs, sorted by count
    descending; ties may come in any order.

    ## Concepts practised
    - functions
    - arrays
    - loops

    ## Edge cases
    - empty word list -> empty result
    - single word -> one pair
    - repeated words -> counts above 1

    ## Acceptance
    - [ ] one program, all three concepts used
    - [ ] tests pass
    - [ ] can explain the shape in one line

Tests:

    const { solve } = require('./solution.js');
    const cases = [
      { words: [], expected: [] },
      { words: ['only'], expected: [['only', 1]] },
      { words: ['a', 'b', 'a', 'c'], expected: [['a', 2], ['b', 1], ['c', 1]] },
    ];
    let failed = 0;
    for (const c of cases) {
      const got = solve(c.words);
      const ok = JSON.stringify(got) === JSON.stringify(c.expected);
      console.log((ok ? 'PASS ' : 'FAIL ') + JSON.stringify(c.words) + ' -> ' + JSON.stringify(got) + (ok ? '' : ' expected ' + JSON.stringify(c.expected)));
      if (!ok) failed++;
    }
    process.exit(failed ? 1 : 0);

Hints tiers:

    # Hints: Word Frequencies

    ## L1 Concept
    This build needs a loop (iterate words), an array (store pairs) and a function (one entry point).

    ## L2 Location
    The pair step: for each word, count how many times it appears, then store [word, count].

    ## L3 Pseudocode
    function solve(words):
      pairs = []
      for each word in words:
        pairs = pairs + [word, count of word in words]
      sort pairs by count desc
      return pairs

    ## L4 Skeleton
    function solve(words) {
      // TODO
    }

## Adding more builds

After this build is solved, offer a second build using two source topics, for example
arrays + loops, or strings + functions. Keep the pattern:

- one idea borrowed from each source topic,
- small problem, real tests, one hint per tier,
- same gate: attempt required, tests advisory, explain before credit.
