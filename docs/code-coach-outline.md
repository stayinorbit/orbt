# Code Coach — skill outline (marketplace draft)

Source: C:\Users\nitik\.config\opencode\skills\code-coach (SKILL.md + references/)

## Pitch

Turn OpenCode into a hands-on programming practice coach. One theory concept becomes one real
coding problem in the learner's own workspace; the learner writes every line, real tests grade
it, hints follow a fixed ladder, and progress is tracked on disk so the next session resumes
exactly where the last left off.

## Anatomy of the skill

- Frontmatter: name "Code Coach", description naming the trigger phrases.
- Non-negotiables (the guardrails).
- The coaching loop.
- On-demand topics.
- The runner and its commands.
- Hints, reveals, reviews, mastery.
- Language tracks.
- State and files.
- Failure modes.

## Outline

1. Coaching stance
   - The learner writes the solution; the coach never does.
   - No advancing without an attempt; tests are advisory, honesty is not.
   - Explain before credit; one concept at a time.

2. The loop
   0. Resume (status / diagnose / start).
   1. Theory card (what, why, example, three questions; wait for answers).
   2. Frame one problem (problem.md, tests.<ext>, hints.md, starter solution).
   3. Open the coding window (print the solution path, stop).
   4. Check (run tests, report pass/fail + actual vs expected).
   5. Close (one line on what was practised, next step, stop).
   6. Advance (refuses while problems are open).

3. On-demand topics - resolve language, check prerequisite in one question, theory card,
   then 3-5 problem ladder (trace -> smallest -> debug -> edges -> stretch).

4. Runner - coach.mjs commands: doctor, status, start, problem, check, hint, done, advance,
   review, theory, diagnose, mastery, reveal, render, build.

5. Hint ladder - L1 concept, L2 location, L3 pseudocode, L4 blanks; hard cap 4; next step is a
   graded attempt / smaller variant / reveal.

6. Reveal protocol - needs 3 hints + 2 recorded checks + explicit ask; writes solution_ref.<ext>,
   never touches solution.<ext>; learner retypes from memory.

7. Reviews - spaced re-solve at 3/7/21 days; review copies into _review/.

8. Tracks - doctor decides; never promise a missing runtime; js/ts default; adding a track is
   small edits in coach.mjs.

9. State - state.json truth, PROGRESS.md regenerated, ~/learn-code root (override with LEARN_ROOT).

## Chat-given coding problems

When a coding problem arrives from chat instead of a topic pick, the chat is the problem source:

1. Extract the task, inputs, outputs and examples from the conversation into problem.md.
2. Scaffold the problem in ~/learn-code with real tests and hint tiers.
3. Verify the starter fails, hand over the coding window.
4. The learner writes the solution; the coach never does.

## Marketplace mapping

- A skill listing (not a plugin listing) fits better: it is instructions + scripts, no runtime
  plugin surface.
- Needs: name, description, version, category, what it does, commands, privacy/security notes.
- Install/attach story: skill attach vs plugin install.
