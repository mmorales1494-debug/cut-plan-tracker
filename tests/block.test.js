// The 6-week home block: switch-over, rotation, double progression, deload, supersets, hangboard.
const ctx = require("./harness.js");
const vm = require("vm");
const fs = require("fs");
const path = require("path");
let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; } else { fail++; console.log(`FAIL ${label}\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`); }
}
const run = code => vm.runInContext(code, ctx);
const lb = w => ctx.toStorageWeight(w);
const show = kg => (kg === "" ? "" : Math.round(ctx.toDisplayWeight(kg) * 100) / 100);
const today = ctx.formatDateKey(new Date());
const day = k => ctx.state.days[k];

// ---- switch-over from StrongLifts: nothing lost ----
const a = { ...ctx.strongLiftsRoutine("A"), id: "routine_sl_a_x" };
const b = { ...ctx.strongLiftsRoutine("B"), id: "routine_sl_b_x" };
const oldDays = {
  "2026-10-27": { workout: { type: "resistance", routineId: a.id, exercises: [{ name: "Bench Press", sets: [170, 170, 170, 170, 170].map(w => ({ weight: lb(w), reps: 5 })) }] } },
};
ctx.localStorage.setItem("cutPlanState", JSON.stringify({
  meta: {}, targets: {}, customItems: {}, checklistItems: [], weightUnit: "lb", slLayoutVersion: 5,
  routines: [a, b, ctx.accessoryDayRoutine()], days: JSON.parse(JSON.stringify(oldDays)),
}));
ctx.state = ctx.loadState();
const S = ctx.state;
const blocks = S.routines.filter(r => r.program === "homeblock");
eq(blocks.map(r => r.name), ["Day 1 · Push + Squat", "Day 2 · Pull + Hinge + Core", "Day 3 · Shoulders + Arms"], "three block days created");
eq(blocks.every(r => r.active), true, "block switched on");
eq(S.routines.filter(r => r.program === "stronglifts").map(r => [r.name, r.active, r.exercises.length]),
   [["StrongLifts A", false, a.exercises.length], ["StrongLifts B", false, b.exercises.length]], "StrongLifts kept intact, switched off");
eq(S.routines.find(r => r.accessoryDay).active, false, "Accessory Day kept, switched off");
eq(S.days["2026-10-27"].workout.exercises, oldDays["2026-10-27"].workout.exercises, "logged history untouched");
eq(S.days["2026-10-27"].workout.routineId, a.id, "and still filed under StrongLifts A");
eq(S.block.createdAt, today, "block start recorded");
ctx.localStorage.setItem("cutPlanState", JSON.stringify(S));
eq(ctx.loadState().routines.filter(r => r.program === "homeblock").length, 3, "not created twice");
const [D1, D2, D3] = blocks;

// ---- rotation 1 -> 2 -> 3 by logged session ----
eq(ctx.routinePool().map(r => r.short), ["Day 1", "Day 2", "Day 3"], "rotation pool is the block");
const k = n => ctx.addDays(today, n);
function layOut(key, routine) {
  S.days[key] = { workout: { type: "resistance", exercises: [], routineId: null, core: [], run: {}, boulder: {} } };
  if (routine) ctx.setDayRoutine(S.days[key], routine, key); else ctx.populateResistanceExercises(S.days[key], key);
  return S.days[key];
}
function logAll(key) {
  for (const ex of day(key).workout.exercises) for (const st of ex.sets) st.reps = st.target;
}
eq(layOut(k(1)).workout.routineId, D1.id, "first session is Day 1");
delete S.days[k(1)];

// ---- Day 2 waits for the low pulley ----
eq(layOut(k(1), D2).workout.exercises.some(e => e.name === "Seated Cable Leg Curl"), false, "no leg curl without the low pulley");
S.equipment.lowPulley = true;
eq(layOut(k(1), D2).workout.exercises.some(e => e.name === "Seated Cable Leg Curl"), true, "leg curl once it's checked");
S.equipment.lowPulley = false;
delete S.days[k(1)];

// ---- week-1 weights come from the plan, not the StrongLifts history ----
const d1 = layOut(today, D1);
const sets = name => d1.workout.exercises.find(e => e.name === name).sets;
eq(sets("Bench Press").map(st => [show(st.weight), st.target]), [[150, 8], [150, 8], [150, 8], [150, 8]], "bench starts 4 × 150, aiming for 8 (not 170 from StrongLifts)");
eq(show(sets("Squat")[0].weight), 205, "squat starts at 205");
eq(show(sets("Incline Dumbbell Press")[0].weight), 50, "incline dumbbells 50");
eq(sets("Tricep Pushdown")[0].weight, "", "cable weights are found in week 1");
eq(sets("Hangboard Repeaters").map(st => st.target), [6, 6, 6, 6], "4 repeater sets of 6 hangs");
eq(d1.workout.block, { warmupDone: [], fingerDone: [] }, "warm-up checklists start empty");

// ---- double progression ----
logAll(today); // every set at the top of its range
const bench = D1.exercises.find(e => e.name === "Bench Press");
let p = ctx.blockPrescription(bench, k(2));
eq([p.status, show(p.weightKg), p.targets], ["up", 155, [6, 6, 6, 6]], "all sets hit 8 -> +5, aim for 6");
day(today).workout.exercises.find(e => e.name === "Bench Press").sets.forEach((st, i) => { st.reps = [8, 7, 6, 6][i]; });
p = ctx.blockPrescription(bench, k(2));
eq([p.status, show(p.weightKg), p.targets], ["repeat", 150, [8, 8, 7, 7]], "missed the top -> same weight, one more rep each");
const squat = D1.exercises.find(e => e.name === "Squat");
eq(ctx.blockPrescription(squat, k(2)).status, "hold", "squat is maintenance: no automatic jump");

// overhead press: +2.5 only once 1.25 lb plates are owned
const ohp = D3.exercises.find(e => e.name === "Overhead Press");
S.days[k(1)] = { workout: { type: "resistance", routineId: D3.id, exercises: [{ name: "Overhead Press", sets: [80, 80, 80].map(w => ({ weight: lb(w), reps: 8 })) }] } };
eq(show(ctx.blockPrescription(ohp, k(2)).weightKg), 85, "OHP +5 with only 2.5s");
S.platePairs.lb["1.25"] = 1;
eq(show(ctx.blockPrescription(ohp, k(2)).weightKg), 82.5, "OHP +2.5 with 1.25s");
S.platePairs.lb["1.25"] = 0;

// weighted pull-ups and bodyweight chin-ups
const wpu = D2.exercises.find(e => e.name === "Weighted Pull-Up");
eq(show(ctx.blockPrescription(wpu, k(1)).weightKg), 10, "weighted pull-ups start at +10");
S.days[k(1)].workout.exercises.push({ name: "Weighted Pull-Up", sets: [10, 10, 10, 10].map(w => ({ weight: lb(w), reps: 6 })) });
eq(show(ctx.blockPrescription(wpu, k(2)).weightKg), 12.5, "then +2.5");
const chin = D3.exercises.find(e => e.name === "Chin-Up");
S.days[k(1)].workout.exercises.push({ name: "Chin-Up", sets: [0, 0, 0].map(() => ({ weight: "", reps: 10 })) });
eq(ctx.blockPrescription(chin, k(2)).status, "top", "chin-ups at 10s -> time to add weight");
delete S.days[k(1)];

// ---- supersets rest after the pair ----
const lat = d1.workout.exercises.findIndex(e => e.name === "Lateral Raise");
const push = d1.workout.exercises.findIndex(e => e.name === "Tricep Pushdown");
d1.workout.exercises[lat].sets.forEach(st => { st.reps = ""; });
d1.workout.exercises[push].sets.forEach(st => { st.reps = ""; });
const latCfg = D1.exercises.find(e => e.name === "Lateral Raise");
d1.workout.exercises[lat].sets[0].reps = 15;
eq(ctx.blockRestAfter(d1, lat, latCfg), 0, "after the lateral raise: straight to pushdowns");
d1.workout.exercises[push].sets[0].reps = 12;
eq(ctx.blockRestAfter(d1, push, D1.exercises.find(e => e.name === "Tricep Pushdown")), 90, "after the pair: 90 s");
eq(ctx.blockRestAfter(d1, d1.workout.exercises.findIndex(e => e.name === "Bench Press"), bench), 180, "bench rests 3 min");
const html = ctx.groupSupersets(D1, d1.workout.exercises, d1.workout.exercises.map(e => `<x>${e.name}</x>`));
eq((html.match(/class="superset"/g) || []).length, 1, "one superset box on Day 1");
eq(/<div class="superset">[^]*Lateral Raise[^]*Tricep Pushdown[^]*<\/div>/.test(html), true, "it holds the pair");

// ---- weeks and the built-in deload ----
eq(ctx.blockStartKey(), today, "week 1 starts at the first logged block session");
eq([ctx.blockWeek(today), ctx.blockWeek(k(6)), ctx.blockWeek(k(7)), ctx.blockWeek(k(35))], [1, 1, 2, 6], "week numbers");
p = ctx.blockPrescription(bench, k(35));
eq([p.deload, p.sets], [true, 2], "week 6: half the sets");
eq(ctx.blockPrescription(D1.exercises[0], k(35)).sets, 2, "week 6: 2 hangboard sets");
S.days[k(36)] = { workout: { type: "resistance", routineId: D1.id, exercises: [{ name: "Bench Press", sets: [{ weight: lb(100), reps: 3 }] }] } };
eq(ctx.blockSessions("Bench Press", k(43)).some(s => s.dateKey === k(36)), false, "deload-week sessions don't count");
delete S.days[k(36)];

// a manual deload week on top: 90%
S.deloadWeeks = [{ start: k(2), end: k(8) }];
p = ctx.blockPrescription(bench, k(3));
eq([p.status, show(p.weightKg)], ["deloadWeek", 135], "manual deload: 90% of 150, floored to 135");
S.deloadWeeks = [];

// ---- a day laid out as StrongLifts before the switch follows the rotation ----
const fresh = k(0);
S.days = {};
S.nextRoutineIndex = 0; // nothing logged -> the stored index decides; earlier layouts moved it
S.days[fresh] = { workout: { type: "resistance", routineId: a.id, exercises: a.exercises.map(e => ({ name: e.name, sets: [] })) } };
eq(ctx.slResyncDayRoutine(S.days[fresh], fresh), true, "untouched StrongLifts day re-laid");
eq(S.days[fresh].workout.routineId, D1.id, "as Day 1");

// ---- hangboard timer logs sets; finger steps tick off ----
S.days = {};
run(`currentTab = "settings"`); // keep the test from rendering a whole page around a bare day
const hb = layOut(today, D1);
const hbIdx = hb.workout.exercises.findIndex(e => e.name === "Hangboard Repeaters");
run(`timerConfig = { sets: 4, reps: 6, work: 7, rest: 3, restBetweenSets: 150 }; timerContext = { kind: "repeaters", dateKey: "${today}", exIdx: ${hbIdx} };`);
ctx.hangSetCompleted(); ctx.hangSetCompleted();
eq(hb.workout.exercises[hbIdx].sets.map(st => st.reps), [6, 6, "", ""], "two finished sets logged");
run(`timerIntervalId = null; timerContext = { kind: "fingerStep", dateKey: "${today}", stepIdx: 2 };`);
ctx.finishTimer();
eq(hb.workout.block.fingerDone[2], true, "finished warm-up hang ticks its step");
eq(run("timerContext"), null, "context cleared");

// ---- switching back and forth ----
ctx.activateProgram("stronglifts");
eq(ctx.routinePool().map(r => r.name), ["StrongLifts A", "StrongLifts B"], "back on StrongLifts");
eq(S.routines.find(r => r.accessoryDay).active, true, "Accessory Day back too");
eq(ctx.blockIsActive(), false, "block off");
ctx.activateProgram("block");
eq(ctx.routinePool().map(r => r.short), ["Day 1", "Day 2", "Day 3"], "and back to the block");

// ---- every drawing the app points at exists ----
const missing = [];
const media = run("EXERCISE_MEDIA");
for (const [name, id] of Object.entries(media)) {
  for (const pose of ["relaxation", "tension"]) {
    if (!fs.existsSync(path.join(__dirname, "..", "media", "exercises", `${id}-${pose}.png`))) missing.push(`${name} ${pose}`);
  }
}
eq(missing, [], "all mapped drawings are in media/exercises");
const sw = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
eq(fs.readdirSync(path.join(__dirname, "..", "media", "exercises")).every(f => sw.includes(f)), true, "and precached by the service worker");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
