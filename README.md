# Ledge

A personal-use PWA for tracking nutrition, lifting, running, and climbing training in one place. No backend — everything lives in the browser's `localStorage` (data) and `IndexedDB` (photos).

## Deploying to GitHub Pages

1. **Create an empty GitHub repo**
   - Go to github.com → click **+** (top right) → **New repository**.
   - Name it anything generic (e.g. `cut-plan-tracker`). Keep it **Public** (Pages needs that on a free plan) — the app itself has no personal info in it either way.
   - Do **not** initialize with a README/gitignore — leave it empty.
   - Copy the repo URL it shows you (looks like `https://github.com/<you>/cut-plan-tracker.git`).

2. **Push the code** — send me that URL and I'll run:
   ```
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin <your-repo-url>
   git push -u origin main
   ```

3. **Enable GitHub Pages**
   - In the repo, go to **Settings → Pages**.
   - Under "Build and deployment", set **Source: Deploy from a branch**.
   - Branch: `main`, folder: `/ (root)`. Save.
   - Wait ~1 minute; GitHub will show the live URL: `https://<you>.github.io/cut-plan-tracker/`.

4. **Install on iPhone**
   - Open that URL in **Safari** on your iPhone (must be Safari, not Chrome, for "Add to Home Screen" to create a standalone app).
   - Tap the **Share** icon → **Add to Home Screen** → Add.
   - Open it from the home screen icon going forward — it'll run full-screen and keep working offline after the first load.

## 6-week home block (current program)

Three lifting sessions for looks plus climbing prep, rotating by session — **Push → Pull →
Arms** — so a missed day just shifts the next one. Two home cardio sessions (**Intervals**,
**Steady**) are optional: start one any day from the Today card ("Or cardio, if you'd rather"),
and it never moves the lifting rotation.

| Push + Squat | Pull + Hinge + Core | Shoulders + Arms |
|---|---|---|
| Squat 3×5 (maintenance, first — fresh shoulders under the bar) | Weighted pull-up 3×6–10 | Overhead press 3×6–8 |
| Bench 4×6–8 | Romanian deadlift 3×6–10 | |
| Incline DB press 3×8–12 | (Seated cable leg curl — once the low pulley is in) | Chin-up 3×6–10 |
| | One-arm DB row 3×8–12 | Close-grip bench 3×8–10 |
| Lateral raise + overhead cable triceps extension | Single-arm cable pulldown 3×10–12 | EZ curl + skull crusher |
| | Hanging leg raise + face pull | Lateral raise + incline dumbbell curl |
| | Hammer curl 3×10–12 | |

Home cardio, no leaving the house: **Intervals** — 10 × (40 s hard jump rope or high knees /
80 s easy), about 20 min; **Steady** — 8 × 3 min easy stations (jump rope or jacks, bench
step-ups, farmer or suitcase walks, squats and marching), about 26 min — optionally in a weight
vest (never for jumping: keep it on and march instead of jumping rope). Both run on the timer, which beeps at
every switch, names the next station, and counts rounds.

A day flows top to bottom on the Today tab: a warm-up checklist, then the lifts — ramp-up
warm-up sets with plates per side, each exercise's own sets, rep range and rest, and supersets
shown as pairs that rest after the pair. Each exercise has **How it looks** (a start/finish
drawing, where one exists) and **Watch a demo**.

**Hangboard session** (Climb tab, optional, ~16 min): a finger warm-up with guided hangs, then
7:3 repeaters on the Beastmaker's deep 4-finger pockets — open hand, half crimp joining in weeks
4–5, never full crimp. The timer logs each set; the lifting days link to it but don't include it.

- **Weights:** week 1 starts from the plan's numbers. After that, when every set reaches the top
  of the rep range the weight goes up next time; otherwise the same weight with one more rep
  per set to aim for. Barbell jumps follow your plates — 2.5 lb once 1.25s are checked in
  **Settings → Plates**. Squat stays at maintenance.
- **Weeks:** week 1 starts with your first logged session. Effort guidance changes by week;
  **week 6 is a built-in deload** (same weights, half the sets). A "take a deload week" works
  here too.
- **Switching:** StrongLifts A/B and Accessory Day are saved, just switched off.
  **Workouts → Switch back to StrongLifts** (and back again) is one tap; no history is lost.
- **Gear:** the seated cable leg curl appears once **Settings → Equipment → Low pulley** is
  checked.
- **Have extra time?** Each lifting day ranks 4 add-ons, most important first: **Push** — chest
  (cable or incline dumbbell flys), rear delts (face pulls or reverse flys), abs (cable crunches
  or barbell rollouts), calves; **Pull** — concentration curls, shrugs, hamstring curls, farmer
  carries; **Arms** — triceps (kickbacks or pushdowns), rear delts, abs, Bulgarian split squats.
  Cardio days get one short core finisher (planks, crunches or rollouts). Pull also offers back
  extensions (glutes and low back). Muscles with the fewest sets this week come first. **Add ~10 min** /
  **Add ~15 min** add the top ones that fit, in order; **Add all** adds the lot. Options rotate
  so the one done least recently comes up.

Exercise drawings are by Everkinetic (CC BY-SA 4.0) — see `NOTICE.md`.

**Exercise library** (Workouts → Library): about 1,300 exercises — search by name, muscle or
equipment, filter by body part, and by default only what the gym you're at has. Each opens to its
target and secondary muscles, step-by-step instructions, a demo link and **Add to today**. Text
only, from the MIT-licensed exercises-dataset (ExerciseDB); rebuild with
`python3 scripts/build-library.py path/to/exercises.json`.

## StrongLifts 5x5

The Workouts tab can run StrongLifts 5x5 as the actual program rather than just a routine
named after it. **Workouts -> Workout routines -> Set up StrongLifts 5x5 (A/B)** adds it and
makes it active (your other routines stay saved, they just stop coming up on lifting days).

There are **two** workouts, trained **three times a week**, alternating — A/B/A one week,
B/A/B the next, with a rest day between each. Three sessions, not three workouts:

| | Workout A | Workout B |
|---|---|---|
| | Squat 5x5 | Squat 5x5 |
| | Bench Press 5x5 | Overhead Press 5x5 |
| | Barbell Row 5x5 | Deadlift 3x5 |

What the app does for you once it's running:

- **Prescribes the weight.** Every session opens with the work sets already laid out at the
  weight you're due for — the only thing to enter is the reps you actually got.
- **Adds weight when you earn it.** Hit every rep and the next session goes up 5 lb (2.5 kg);
  deadlift goes up 10 lb (5 kg). Miss a rep and the weight repeats.
- **Deloads automatically.** Three sessions stalled at the same weight and it cuts 10%,
  rounded down to something the plates can actually make, so you climb back through it.
- **Times the rest.** 3 minutes after a clean set, 4 when you come up a rep short, 5 after a
  real miss — heavy 5-rep sets near your limit do best with 3–5 min. All editable in
  **Settings → Lifting**. Pull-ups and curls get 90 seconds.
- **Warms you up.** Two empty-bar sets then 5/3/2 ramping to the working weight, with plates
  per side. Check each one off to start a 1-minute warm-up rest; they aren't logged as sets —
  only work sets count toward progression.

Progression is re-derived from your logged sets every time, not stored as a counter, so
fixing a mistyped session (or restoring a backup) recomputes the right next weight instead
of drifting. Set the weight by hand any time and the app stops second-guessing that lift
until you start logging reps again.

- **Deload week on demand.** "Take a deload week" (StrongLifts card, or the deload reminder)
  puts every program lift at 90% for 7 days. Those sessions don't count as hits or misses, so
  afterward each lift picks up exactly where it left off. You can end it early.
- **Steps down when 5x5 runs out.** The first deload keeps 5x5; if the lift stalls out again
  the second deload switches it to 3x5, and the third to 3x3 — fewer sets, weight keeps climbing.
- **Picks A or B for you.** The next workout is the one after your last *logged* session, so a
  skipped day doesn't throw off the rotation. Tap Workout A / Workout B at the top of the day to
  override it. A program lift swapped onto the other day (bench on a B day) still runs as the
  program.
- **Short sessions** (on by default, toggle on the StrongLifts card): squat, bench or press,
  deadlift 3x5 on B days (starting at 135, +10 lb a clean session), then pull-ups and curls.
  Rows stay in the routine, just off the day — pull-ups cover them.
- **Accessories open pre-filled.** Pull-ups and curls come up at what you did last time, with
  a ✓ to log each set in one tap. B days also offer an optional light bench (2x8 at 80% of your
  bench) that doesn't count toward progression.
- **Loads the bar.** Every working weight and warm-up step shows the plates per side, using only
  the plates you own (**Settings → Plates**, counted in pairs). It warns when a weight can't be
  made exactly.

**Have extra time? Finish the session** at the bottom of a lifting day lists what to add,
most important first — stop whenever you run out of time. A days: triceps (skull crushers,
pushdowns and kickbacks in rotation), face pulls, core. B days: face pulls, core, hammer curls
for grip. Options you did most recently rotate out, only gear checked in **Settings →
Equipment** is used, and "Add all" adds the lot. Added ones open pre-filled from last time
with one-tap logging, and never affect the program's progression.

**Accessory Day** is an optional third day on top of A/B — pick **Accessory** at the top of
any lifting day. One-arm dumbbell rows, Bulgarian split squats, back extensions (in the rack:
heels under the safeties, pad just below the hip bones), lying dumbbell leg curls, farmer carries
(logged in seconds) and optional hanging leg raises, each with a how-to cue. Short on time: the
row, back extensions and carries. It never joins the A/B rotation or touches the program's
weights; sets and reps are editable in **Workout routines**. Best not the day before a B day.

Sets, reps and the jump per session are editable per lift in **Workout routines**, and any
extra exercise you add to an A or B day is treated as a normal accessory, outside the
program.

**Lifting only for now** (Settings → Weekly schedule) turns run and climbing days into open
days instead of sessions to log, without touching the schedule or history. The workout timer
also asks for the real length if it's been running over two hours.

## Tests

The program logic has a small dependency-free test suite. With Node installed:

```
node tests/run.js
```

## Updating later

Any time you want to change the meal defaults, exercises, or targets, edit `data.js` and push again — GitHub Pages redeploys automatically within a minute or two of a push to `main`.

## Data & backup

- All logs are stored locally on your phone only (`localStorage` + `IndexedDB`) — nothing is sent anywhere.
- Use **Settings (gear) → Export JSON** periodically to download a backup file, in case you ever reset Safari or switch phones. **Import JSON** on the same screen restores it.
- **Export JSON without photos** gives a much smaller file with all your logs but no progress photos — handy for sharing, but not a full backup. Importing it leaves the photos already on the phone alone.
