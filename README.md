# 268 Study Planner AI - AI

A local study scheduler: enter subjects with difficulty, priority and
exam dates plus your available hours per day, and it builds a
day-by-day plan with tick-off sessions and progress tracking. Runs
fully offline.

## Honest label
This is a local, rule-based scheduling demo. It is not a cloud LLM. It
does not know your syllabus, your teacher, or how fast you learn. It
only distributes the hours you give it using the weighting formula
below, so the plan is only as realistic as the numbers you enter.

## Features
- Add and remove subjects, each with difficulty 1-5, priority 1-5 and
  an exam date; duplicate names and past exam dates are rejected
- Start date and study hours per day (0.5 to 16, half-hour steps)
- Day-by-day schedule: every day lists its subject sessions in hours,
  with days-to-exam and the weight that produced the split
- Tick sessions done; progress is shown as hours done, percent by
  hours, and sessions done out of total
- Regenerate after any change; done ticks survive regeneration when
  the same date and subject appear again
- Per-subject planned-hours totals in the subject table
- Subjects, settings, schedule and done ticks persist in localStorage
  (guarded); a reset button restores the seeded demo data
- All rendered text is escaped

## How to run
Open index.html in any browser. No server, no network, no build step.
Works from file:// offline.

## Algorithm
1. Study days run from the start date up to, but not including, the
   latest exam date. A subject stops receiving hours on and after its
   own exam date.
2. Each subject has a weight on each day:

       weight = priority x (0.6 + 0.2 x difficulty)
                x (1 + 7 / (days until exam + 1))

   Higher priority, harder subjects and nearer exams push the weight
   up, so urgency grows as an exam approaches.
3. Each day is split into 30-minute blocks, shared between that day's
   eligible subjects in proportion to weight using the
   largest-remainder method: each subject first gets the whole blocks
   below its exact share, then leftover blocks go to the largest
   fractional remainders. Every day therefore adds up to exactly the
   available hours.
4. Total scheduled hours always equal study days x hours per day.
   Worked example: 3 subjects, latest exam 14 days after the start,
   4 hours per day gives 14 days and exactly 56 planned hours.

## Honest limits
- The formula treats every day the same: no weekends, holidays,
  classes, revision-only days or rest days.
- It spreads hours across all eligible subjects every day, which can
  mean many short sessions. It does not block whole days per subject.
- Difficulty and priority are your guesses. The plan cannot know that
  one chapter is heavier than another.
- No spaced repetition, no syllabus topics, no tracking of what you
  actually understood. Ticking a session only records that you did it.
- Plans are capped at 180 study days to keep the page usable.
- Data lives only in this browser.

Built by MITHAIGHAR TOUFIQ
