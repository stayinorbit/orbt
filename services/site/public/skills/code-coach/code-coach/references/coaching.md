# Coaching: hints, reveals, review

## Hint ladder

One tier per request, in order, recorded by `hint`. The content comes from `hints.md`,
which the coach writes at scaffold time. If `hints.md` is still the template, write it
before revealing anything.

| Tier | What it gives | Example (loops problem: sum a list) |
| --- | --- | --- |
| L1 Concept | names the idea, no code | "You need an accumulator plus a loop. Which variable should hold the running total?" |
| L2 Location | points at the suspect area | "The total is reset inside the loop; check where you declare it." |
| L3 Pseudocode | shape only, no syntax | "start total at 0; for each item: total = total + item; print total" |
| L4 Skeleton | code with blanks | `for (let i = 0; i < ____; i++) { total ____ list[i]; }` |

Hard cap: 4 tiers. After that the next step is a graded attempt, a smaller variant, or
a reveal — not another hint.

## Questions that move a learner

Prefer one question at a time, and wait.

- "Read your loop out loud. What is `i` on the first pass? On the last?"
- "What does the function receive, and what should it hand back?"
- "What is the smallest input that should work? Try it by hand."
- "Which line did you change last? What did you expect it to do?"
- "What does the error say, in your own words?"
- "If you deleted that line, what breaks?"

Avoid: "just", "simply", "obviously", "you forgot to". Name the missing idea, not the
learner's mistake.

## Reveal protocol

A reveal is the last resort, not a teaching tool.

1. At least 3 hint tiers used (`hints.md` recorded).
2. At least 2 recorded checks (`check`).
3. The learner explicitly asks for the solution.
4. Run `reveal`; it refuses until 1 and 2 are true.
5. Write the answer to `solution_ref.<ext>`. Never touch `solution.<ext>`.
6. Ask the learner to read it, close it, and retype it from memory. Next session, start
   with that retype as a review item.

Record the reveal honestly in the explanation: "needed the reference answer".

## Explanation before credit

Ask for one line, not an essay:

- "In one sentence: what does your solution do, and why does it work?"
- "What would break if the input were empty?"
- "Which line are you least sure about?"

If the explanation is wrong but tests pass, treat it as unsolved: ask a follow-up, let
them correct it, then finish with `done --explain`. If they cannot explain it, offer a
smaller variant instead of credit.

## Skips and frustration

- Timebox a problem at `settings.timeboxMin` (20 minutes by default). Say the time is up,
  then offer: one more hint, a smaller variant, or skip.
- A skip needs a reason and stays in the review queue (`done --skip --reason`). Do not
  present it as failure; present it as debt that comes back.
- When the learner is frustrated, cut the problem to one case and ask for the smallest
  thing that prints. Rebuild from there.
- When the learner disappears for a while, do not restart the theory. Resume from
  `status` in five lines.

## Review flow

Solved problems return at 3, 7 and 21 days (`settings.reviewDays`). A review is a
from-scratch re-solve:

1. `review` lists what is due.
2. `review --start <id>` copies the statement, tests and hints into
   `_review/<date>-<id>/`, saves the old attempt as `previous_solution.<ext>`, and resets
   `solution.<ext>` to the starter.
3. The learner re-solves without opening `previous_solution`.
4. Check it the same way. `review --done` refuses until the review copy's tests pass (or
   `--force`, logged unverified), then schedules the next stage.
5. Only after finishing may they diff against `previous_solution`.

Reviews do not block new topics; they are a parallel queue. Keep at most one review open
at a time.

## Reporting progress

Use the numbers from `status`, never from memory:

    js/loops - 3/6 solved, 1 skipped
    overall: 11 solved / 19 attempted, 7 hints, 0 revealed
    reviews due: 1 (p01-countdown)

Mention one concrete thing the learner improved on, and one thing still shaky, both
tied to problems they actually did.

## Mastery and evidence

Tests passing is evidence, not proof. Every problem records an outcome:

| Outcome | Meaning | Weight |
| --- | --- | --- |
| tests-pass | solved, green tests, explained | 1.0 |
| unverified | advanced with failing or missing tests | 0.5 |
| skipped | did not finish | 0 |
| reviewed | re-solved from scratch in a later review | confidence bump |

`mastery` prints the weighted percentage and a label (solid >= 80%, shaky >= 50%,
new < 50%), plus verified/unverified/skipped/reviewed counts and hints used. Never say
"you mastered loops" from one green run; quote the evidence counts.

## Anti-patterns

- Writing code in chat "to illustrate" and then telling the learner to adapt it.
- Scaffolding three problems at once.
- Re-teaching the whole topic when one case fails.
- Marking solved without a check or without an explanation.
- Advancing because the learner says "I get it" while tests fail and no attempt exists.
- Rewriting the learner's file to "clean it up".
- Counting a skipped problem as solved in the summary.
