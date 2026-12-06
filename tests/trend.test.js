// Weight trend: the 7-day average is 7 calendar days, so old readings across a gap don't leak in.
const ctx = require("./harness.js");
let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; } else { fail++; console.log(`FAIL ${label}\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`); }
}
const series = [
  { x: "2026-09-02", y: 164.4 }, { x: "2026-09-04", y: 163.6 }, { x: "2026-09-08", y: 166 }, { x: "2026-09-19", y: 163 },
  { x: "2026-11-30", y: 172.2 }, { x: "2026-12-01", y: 174.8 },
];
const avg = ctx.rollingAverageSeries(series, 7);
eq(avg[avg.length - 1].y, 173.5, "Dec 1: only Nov 30 + Dec 1, not September");
eq(Math.round(avg[2].y * 10) / 10, 164.7, "Sep 8: Sep 2, 4, 8");
eq(ctx.trendRatePerWeek(avg.slice(-2)), null, "no rate from one day");
eq(ctx.trendRatePerWeek(avg), null, "no rate across a two-month gap");
const steady = Array.from({ length: 15 }, (_, i) => ({ x: `2026-12-${String(i + 1).padStart(2, "0")}`, y: 174 + i * 0.1 }));
eq(Math.round(ctx.trendRatePerWeek(ctx.rollingAverageSeries(steady, 7)) * 10) / 10, 0.7, "steady 0.1/day gain reads as +0.7 lb/wk");
// ---- weekly sets per muscle and the strength list ----
const vm = require("vm");
const run = code => vm.runInContext(code, ctx);
const lb = w => ctx.toStorageWeight(w);
run(`state.weightUnit = "lb"`);
const S = run("state");
const today = ctx.formatDateKey(new Date());
const wk = ctx.weekStartKey(today);
S.days = {};
S.days[wk] = { workout: { type: "resistance", routineId: "x", exercises: [
  { name: "Bench Press", sets: [{ weight: lb(150), reps: 8 }, { weight: lb(150), reps: 8 }, { weight: lb(150), reps: "" }] },
  { name: "Lateral Raise", sets: [{ weight: lb(15), reps: 20 }] },
] } };
const m = ctx.setsPerMuscle(wk, today);
eq([m.Chest, m.Triceps, m.Shoulders], [2, 1, 2], "bench counts chest 1, triceps/shoulders half; unlogged row ignored");
S.days["2026-09-24"] = { workout: { type: "resistance", exercises: [{ name: "Incline Dumbbell Press", sets: [{ weight: lb(135), reps: 5 }] }] } };
S.days[wk].workout.exercises.push({ name: "Incline Dumbbell Press", sets: [{ weight: lb(50), reps: 12 }] });
const inc = ctx.keyLiftStats().find(l => l.name === "Incline Dumbbell Press");
eq(inc.change, null, "no change reported across a 2+ month gap");
eq(ctx.weekStreak() >= 1, true, "this week's session starts a streak");

// ---- maintenance targets ----
const cut = { meta: {}, days: {}, customItems: {}, checklistItems: [], weightUnit: "lb", slLayoutVersion: 12,
  targets: { calRest: 1900, calTrain: 2100, protein: 170, fat: 62, carbs: 190, fiber: 30, waterBottlesMin: 2, waterBottlesMax: 2 } };
ctx.localStorage.setItem("cutPlanState", JSON.stringify(cut));
const t = ctx.loadState().targets;
eq([t.calRest, t.calTrain, t.protein, t.fat, t.fiber], [2500, 2800, 170, 75, 30], "cut targets move to maintenance");
ctx.localStorage.setItem("cutPlanState", JSON.stringify({ ...cut, targets: { ...cut.targets, calRest: 2300, calTrain: 2600 } }));
eq(ctx.loadState().targets.calRest, 2300, "targets set by hand are left alone");
run(`state.goal = null; state.targets = { ...DEFAULT_TARGETS }`);
eq([ctx.macroTargetsFor({}, 2500).carbs, ctx.macroTargetsFor({}, 2800).carbs], [286, 361], "carbs fill the rest: 286 g rest day, 361 g training day");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
