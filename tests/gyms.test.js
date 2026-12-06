// Where you train: per-gym gear and dumbbells, automatic swaps, the swap picker, and swapped
// exercises progressing on their own history.
const ctx = require("./harness.js");
const vm = require("vm");
let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; } else { fail++; console.log(`FAIL ${label}\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`); }
}
const run = code => vm.runInContext(code, ctx);
const lb = w => ctx.toStorageWeight(w);
const show = kg => (kg === "" ? "" : Math.round(ctx.toDisplayWeight(kg) * 100) / 100);

const base = { meta: {}, targets: {}, days: {}, customItems: {}, checklistItems: [], weightUnit: "lb", slLayoutVersion: 5,
  routines: [ctx.strongLiftsRoutine("A"), { ...ctx.strongLiftsRoutine("B"), id: "routine_sl_b_x" }],
  equipment: { dumbbells: true, ezBar: true, cable: true, pullupBar: true, bands: false, lowPulley: false } };
ctx.localStorage.setItem("cutPlanState", JSON.stringify(base));
run("state = loadState()");
const S = run("state");
const blk = key => S.routines.find(r => r.blockKey === key);
const names = r => ctx.routineExercisesForDay(r).map(e => e.name);

// ---- migration: three places, Home active, Home's old gear kept and filled out ----
eq(S.gyms.map(g => g.name), ["Home", "Work", "Mesa Rim"], "three places");
eq(S.activeGymId, "home", "home to start");
eq([S.equipment.barbell, S.equipment.rack, S.equipment.lowPulley], [true, true, false], "home gear filled in, low pulley still off");

// ---- the plan at each place ----
eq(names(blk("2")).includes("Seated Cable Leg Curl"), false, "home, no low pulley: no seated leg curl");
run(`state.activeGymId = "work"`);
eq(names(blk("2")).includes("Seated Cable Leg Curl"), true, "work has the low pulley: seated leg curl is on");
eq(ctx.dumbbellRack().max, 120, "work's dumbbells go to 120");
run(`state.activeGymId = "home"`);
eq(ctx.dumbbellRack().max, 80, "home's stop at 80");

// no barbell -> closest thing the place has, in the same slot
run(`state.equipment = { ...state.equipment, barbell: false }`);
const push = names(blk("1"));
eq(push.slice(0, 3), ["Goblet Squat", "Dumbbell Bench Press", "Incline Dumbbell Press"], "no barbell: goblet squat, DB bench");
const gs = ctx.blockConfig(blk("1"), "Goblet Squat");
eq([gs.kind, gs.swapFor, gs.hold, gs.sets, gs.start], ["dumbbell", "Squat", true, 3, null], "swap keeps the slot and the maintenance hold, finds its own weight");
const ohTri = ctx.blockConfig(blk("1"), "Overhead Dumbbell Triceps Extension");
eq([ohTri.superset, ohTri.kind], ["A", "dumbbell"], "superset membership carries over");
run(`state.equipment = { ...state.equipment, barbell: true }`);

// ---- picking a swap by hand ----
const today = ctx.formatDateKey(new Date());
S.days = {};
S.block = { createdAt: "2026-12-01" };
const day = run(`getOrCreateDay("${today}")`);
day.workout.type = "resistance";
ctx.setDayRoutine(day, blk("1"), today);
const latIdx = day.workout.exercises.findIndex(e => e.name === "Lateral Raise");
eq(ctx.availableSwaps("Lateral Raise").map(a => a.name), ["Cable Lateral Raise"], "home: cable laterals yes, machine no");
run(`state.activeGymId = "work"`);
eq(ctx.availableSwaps("Lateral Raise").map(a => a.name), ["Cable Lateral Raise", "Machine Lateral Raise"], "work: both");
run(`state.activeGymId = "home"`);
const cfg = ctx.blockConfig(blk("1"), "Cable Lateral Raise");
day.workout.exercises[latIdx] = { name: cfg.name, barbell: false, sets: ctx.blockRows(ctx.blockPrescription(cfg, today)) };
eq(day.workout.exercises[latIdx].sets.length, 3, "swapped in with the slot's 3 sets");
day.workout.exercises[latIdx].sets.forEach(st => { st.weight = lb(15); st.reps = 20; });
const next = ctx.blockPrescription(cfg, run(`addDays("${today}", 2)`));
eq([next.status, show(next.weightKg)], ["up", 17.5], "cable laterals progress on their own history (cable step 2.5)");
const sheet = ctx.renderBlockSwapSheet(day.workout.exercises[latIdx], latIdx, cfg, blk("1"));
eq([sheet.includes("Lateral Raise"), sheet.includes("Machine Lateral Raise"), sheet.includes("not at Home")], [true, true, true], "sheet offers the original back and flags what Home lacks");

// ---- moving gyms re-lays a day with nothing logged, leaves a started one alone ----
S.days = {};
const d2 = run(`getOrCreateDay("${today}")`);
d2.workout.type = "resistance";
ctx.setDayRoutine(d2, blk("2"), today);
run(`state.activeGymId = "work"`);
ctx.relayDayForGym(d2);
eq(d2.workout.exercises.some(e => e.name === "Seated Cable Leg Curl"), true, "at work before starting: leg curl added");
d2.workout.exercises[0].sets[0].reps = 8;
run(`state.activeGymId = "home"`);
ctx.relayDayForGym(d2);
eq(d2.workout.exercises.some(e => e.name === "Seated Cable Leg Curl"), true, "once logging's started, the day stays as it is");

// ---- a load that fails keeps a copy instead of losing it ----
const written = [];
const realSet = ctx.localStorage.setItem;
ctx.localStorage.setItem("cutPlanState", "{not json");
ctx.localStorage.setItem = (k, v) => { written.push(k); realSet(k, v); };
const origError = console.error; console.error = () => {};
ctx.loadState();
console.error = origError;
ctx.localStorage.setItem = realSet;
eq(written.some(k => k.startsWith("cutPlanState_recovery_")), true, "bad saved data is copied aside");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
