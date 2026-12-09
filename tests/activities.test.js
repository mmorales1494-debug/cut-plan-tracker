// Other activities: a workout outside the plan sits beside the day's session and never moves
// the rotation; it counts toward the week, calories and sets per muscle.
const ctx = require("./harness.js");
const vm = require("vm");
let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; } else { fail++; console.log(`FAIL ${label}\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`); }
}
const run = code => vm.runInContext(code, ctx);
const base = { meta: {}, targets: {}, days: {}, customItems: {}, checklistItems: [], weightUnit: "lb", slLayoutVersion: 5,
  routines: [ctx.strongLiftsRoutine("A"), { ...ctx.strongLiftsRoutine("B"), id: "routine_sl_b_x" }] };
ctx.localStorage.setItem("cutPlanState", JSON.stringify(base));
run("state = loadState()");
const S = run("state");
const blk = key => S.routines.find(r => r.blockKey === key);

const pt = ctx.cleanActivity({ name: " Work group PT ", minutes: "45", effort: "hard", run: { miles: "2", minutes: "18" },
  exercises: [{ name: "Push-Up", sets: "3", value: "20", unit: "reps" }, { name: "Plank", sets: "3", value: "60", unit: "sec" }, { name: "", sets: "", value: "", unit: "reps" }] });
eq(pt, { name: "Work group PT", minutes: 45, effort: "hard", run: { miles: 2, minutes: 18, seconds: "" },
  exercises: [{ name: "Push-Up", sets: 3, value: 20, unit: "reps" }, { name: "Plank", sets: 3, value: 60, unit: "sec" }] }, "form cleaned: trimmed, numbers, blank rows dropped");
eq(ctx.activitySummary(pt), "45 min · hard · 2 mi in 18:00 (9:00/mi)", "summary line");
const timed = ctx.cleanActivity({ name: "Run", minutes: "", effort: "hard", run: { miles: "1.5", minutes: "12", seconds: "34" }, exercises: [] });
eq([timed.run.seconds, ctx.formatRunTime(timed.run), ctx.formatPace(timed.run)], [34, "12:34", "8:23"], "seconds kept: 12:34 for 1.5 mi = 8:23/mi");
eq(Math.round(ctx.runTotalMinutes(timed.run) * 100) / 100, 12.57, "seconds count toward the run's minutes");
eq(ctx.cleanActivity({ name: "x", run: { miles: "", minutes: "", seconds: "75" }, exercises: [] }).run.seconds, 59, "seconds capped at 59");
eq(pt.exercises.map(ctx.activityExerciseText), ["Push-Up 3×20", "Plank 3×60s"], "exercise chips");

// a rest day with only the group PT
const today = ctx.formatDateKey(new Date());
const yesterday = run(`addDays("${today}", -1)`);
S.days = {};
S.days[yesterday] = { workout: { type: "resistance", routineId: blk("1").id, exercises: [{ name: "Squat", sets: [{ weight: 93, reps: 5 }] }] } };
const d = run(`getOrCreateDay("${today}")`);
d.workout.type = "rest";
d.activities = [pt];
eq(ctx.dayTrained(d), true, "counts as a trained day (week strip dot)");
eq(ctx.isTrainingDay(d), true, "training-day calories");
eq(ctx.nextRoutineFor(run(`addDays("${today}", 1)`)).blockKey, "c1", "rotation unchanged: after Push comes Intervals, the PT doesn't count");
const kcal = ctx.workoutCalorieBonus(d, 174);
eq(kcal > 400 && kcal < 800, true, `calories in a sensible range (${Math.round(kcal)})`);
eq(Math.round(ctx.activitiesCalories({ activities: [{ minutes: 30, effort: "easy", run: {} }] }, 79)), Math.round(3.5 * 3.5 * 79 / 200 * 30), "easy = MET 3.5 for its minutes");
const m = ctx.setsPerMuscle(ctx.weekStartKey(today), today);
eq([m.Chest, m.Abs], [3, 3], "push-ups and planks count toward chest and abs");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
