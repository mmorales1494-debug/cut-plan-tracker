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
eq(blocks.map(r => r.name), ["Push + Squat", "Cardio · Intervals", "Pull + Hinge + Core", "Cardio · Steady", "Shoulders + Arms"], "five block sessions created, in rotation order");
eq(blocks.every(r => r.active), true, "block switched on");
eq(S.routines.filter(r => r.program === "stronglifts").map(r => [r.name, r.active, r.exercises.length]),
   [["StrongLifts A", false, a.exercises.length], ["StrongLifts B", false, b.exercises.length]], "StrongLifts kept intact, switched off");
eq(S.routines.find(r => r.accessoryDay).active, false, "Accessory Day kept, switched off");
eq(S.days["2026-10-27"].workout.exercises, oldDays["2026-10-27"].workout.exercises, "logged history untouched");
eq(S.days["2026-10-27"].workout.routineId, a.id, "and still filed under StrongLifts A");
eq(S.block.createdAt, today, "block start recorded");
ctx.localStorage.setItem("cutPlanState", JSON.stringify(S));
eq(ctx.loadState().routines.filter(r => r.program === "homeblock").length, 5, "not created twice");
const [D1, C1, D2, C2, D3] = blocks;

// ---- rotation 1 -> 2 -> 3 by logged session ----
eq(ctx.routinePool().map(r => r.short), ["Push", "Intervals", "Pull", "Steady", "Arms"], "rotation pool is the block");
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
eq(sets("Overhead Cable Triceps Extension")[0].weight, "", "cable weights are found in week 1");
eq(d1.workout.exercises.some(e => e.name === "Tricep Pushdown"), false, "overhead extensions replaced pushdowns");
eq(d1.workout.exercises.some(e => e.name === "Hangboard Repeaters"), false, "lifting days are pure lifting — no hangboard");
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
eq([wpu.sets, wpu.reps], [3, [6, 10]], "pull-ups: 3 × 6–10 for the lats");
eq(show(ctx.blockPrescription(wpu, k(1)).weightKg), 0, "weighted pull-ups start at bodyweight");
S.days[k(1)].workout.exercises.push({ name: "Weighted Pull-Up", sets: [0, 0, 0].map(w => ({ weight: w, reps: 8 })) });
eq([ctx.blockPrescription(wpu, k(2)).status, ctx.blockPrescription(wpu, k(2)).targets], ["repeat", [9, 9, 9]], "8s at bodyweight -> aim for 9s");
S.days[k(1)].workout.exercises.find(e => e.name === "Weighted Pull-Up").sets.forEach(st => { st.reps = 10; });
eq(show(ctx.blockPrescription(wpu, k(2)).weightKg), 2.5, "every set at 10 -> clip on 2.5");
eq(D3.exercises.some(e => e.name === "Reverse Wrist Curl"), false, "reverse wrist curls gone");
eq(D3.exercises.find(e => e.name === "Incline Dumbbell Curl").superset, "B", "incline curls pair with lateral raises");
const chin = D3.exercises.find(e => e.name === "Chin-Up");
S.days[k(1)].workout.exercises.push({ name: "Chin-Up", sets: [0, 0, 0].map(() => ({ weight: "", reps: 10 })) });
eq(ctx.blockPrescription(chin, k(2)).status, "top", "chin-ups at 10s -> time to add weight");
delete S.days[k(1)];

// ---- supersets rest after the pair ----
const lat = d1.workout.exercises.findIndex(e => e.name === "Lateral Raise");
const push = d1.workout.exercises.findIndex(e => e.name === "Overhead Cable Triceps Extension");
d1.workout.exercises[lat].sets.forEach(st => { st.reps = ""; });
d1.workout.exercises[push].sets.forEach(st => { st.reps = ""; });
const latCfg = D1.exercises.find(e => e.name === "Lateral Raise");
d1.workout.exercises[lat].sets[0].reps = 15;
eq(ctx.blockRestAfter(d1, lat, latCfg), 0, "after the lateral raise: straight to pushdowns");
d1.workout.exercises[push].sets[0].reps = 12;
eq(ctx.blockRestAfter(d1, push, D1.exercises.find(e => e.name === "Overhead Cable Triceps Extension")), 90, "after the pair: 90 s");
eq(ctx.blockRestAfter(d1, d1.workout.exercises.findIndex(e => e.name === "Bench Press"), bench), 180, "bench rests 3 min");
const html = ctx.groupSupersets(D1, d1.workout.exercises, d1.workout.exercises.map(e => `<x>${e.name}</x>`));
eq((html.match(/class="superset"/g) || []).length, 1, "one superset box on Day 1");
eq(/<div class="superset">[^]*Lateral Raise[^]*Overhead Cable Triceps Extension[^]*<\/div>/.test(html), true, "it holds the pair");

// ---- weeks and the built-in deload ----
eq(ctx.blockStartKey(), today, "week 1 starts at the first logged block session");
eq([ctx.blockWeek(today), ctx.blockWeek(k(6)), ctx.blockWeek(k(7)), ctx.blockWeek(k(35))], [1, 1, 2, 6], "week numbers");
p = ctx.blockPrescription(bench, k(35));
eq([p.deload, p.sets], [true, 2], "week 6: half the sets");
eq([ctx.hangSessionSetCount(today), ctx.hangSessionSetCount(k(35))], [4, 2], "hangboard session: 4 sets, 2 in week 6");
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

// ---- the hangboard session (Climb tab) logs on the day, apart from the workout ----
S.days = {};
run(`currentTab = "settings"`); // keep the test from rendering a whole page around a bare day
const hb = layOut(today, D1);
const hs = ctx.hangSession(hb);
hs.sets = ["", "", "", ""];
run(`timerConfig = { sets: 4, reps: 6, work: 7, rest: 3, restBetweenSets: 150 }; timerContext = { kind: "sessionRepeaters", dateKey: "${today}" };`);
ctx.hangSetCompleted(); ctx.hangSetCompleted();
eq(hb.hangboard.sets, [6, 6, "", ""], "two finished repeater sets logged on the day");
eq(ctx.dayHasLoggedSets(hb), false, "and they don't count as a lifting session");
run(`timerIntervalId = null; timerContext = { kind: "sessionFinger", dateKey: "${today}", stepIdx: 2 };`);
ctx.finishTimer();
eq(hb.hangboard.fingerDone[2], true, "finished warm-up hang ticks its step");
eq(run("timerContext"), null, "context cleared");
eq((hb.hangboardSessions || 0) >= 1 || (S.days[today].hangboardSessions || 0) >= 1, true, "counts as finger load for the day");

// ---- switching back and forth ----
ctx.activateProgram("stronglifts");
eq(ctx.routinePool().map(r => r.name), ["StrongLifts A", "StrongLifts B"], "back on StrongLifts");
eq(S.routines.find(r => r.accessoryDay).active, true, "Accessory Day back too");
eq(ctx.blockIsActive(), false, "block off");
ctx.activateProgram("block");
eq(ctx.routinePool().map(r => r.short), ["Push", "Intervals", "Pull", "Steady", "Arms"], "and back to the block");

// ---- cardio sessions: one row of rounds, counted by the timer ----
S.days = {};
run(`currentTab = "settings"`);
const cd = layOut(today, C1);
eq(cd.workout.exercises.map(e => [e.name, e.sets.length, e.sets[0].target]), [["Jump Rope Intervals", 1, 10]], "intervals: one row, 10 rounds");
run(`timerConfig = { sets: 1, reps: 10, work: 40, rest: 80, restBetweenSets: 0 }; timerContext = { kind: "cardio", dateKey: "${today}", exIdx: 0, offset: 0 };`);
ctx.timerWorkDone(); ctx.timerWorkDone(); ctx.timerWorkDone();
eq(cd.workout.exercises[0].sets[0].reps, 3, "three finished work intervals = 3 rounds");
run(`timerIntervalId = null;`); ctx.finishTimer();
eq(cd.workout.durationMinutes, Math.round((10 * 40 + 9 * 80) / 60), "session length recorded for calories");
eq(ctx.blockRestAfter(cd, 0, C1.exercises[0]), 0, "no rest timer after cardio");
eq(ctx.extraPlanFor(cd).map(s => s.label), ["Core"], "cardio days: just a short core finisher");
const steady = layOut(k(1), C2);
eq(steady.workout.exercises[0].sets[0].target, 8, "steady circuit: 8 × 3 min");
// the rotation is the three lifting days; cardio is optional and never moves it
S.days = {};
S.nextRoutineIndex = 0;
eq(ctx.rotationPool().map(r => r.short), ["Push", "Pull", "Arms"], "rotation: Push, Pull, Arms");
const p1 = layOut(k(0), D1); logAll(k(0));
eq(layOut(k(1)).workout.routineId, D2.id, "after Push: Pull");
S.days[k(1)] = undefined; delete S.days[k(1)];
layOut(k(1), C1); logAll(k(1)); // an optional Intervals day in between
eq(layOut(k(2)).workout.routineId, D2.id, "a cardio day in between doesn't move it: still Pull");
logAll(k(2));
eq(layOut(k(3)).workout.routineId, D3.id, "after Pull: Arms");
logAll(k(3));
eq(layOut(k(4)).workout.routineId, D1.id, "after Arms: back to Push");

// ---- Skip: jumps to the next phase as if the current one ran out ----
S.days = {};
const sk = layOut(today, C1);
run(`timerIntervalId = null; timerConfig = { sets: 1, reps: 3, work: 40, rest: 80, restBetweenSets: 0 };
  timerContext = { kind: "cardio", dateKey: "${today}", exIdx: 0, offset: 0 };
  timerPhase = "prep"; timerPrepReturn = { phase: "work", remaining: 40 }; timerRemaining = 3; timerCurrentRep = 1; timerCurrentSet = 1;
  timerPhaseEndAt = Date.now() + 3000;`);
ctx.skipTimerPhase();
eq(run("[timerPhase, timerRemaining]"), ["work", 40], "skip prep -> straight into work");
eq(Math.abs(run("timerPhaseEndAt") - (Date.now() + 40000)) < 1000, true, "the new phase counts from now");
ctx.skipTimerPhase();
eq([run("timerPhase"), sk.workout.exercises[0].sets[0].reps], ["rest", 1], "skip a work interval -> it counts, now resting");
ctx.skipTimerPhase();
eq([run("timerPhase"), run("timerCurrentRep")], ["work", 2], "skip the rest -> next round");
ctx.skipTimerPhase(); ctx.skipTimerPhase(); ctx.skipTimerPhase(); ctx.skipTimerPhase();
eq([run("timerPhase"), sk.workout.exercises[0].sets[0].reps], ["done", 3], "skipping through the end finishes and logs every round");
ctx.skipTimerPhase();
eq(run("timerPhase"), "done", "skip does nothing once finished");

// ---- v7: a v6 block (3 days, pushdowns) becomes the 5-session rotation, edits kept ----
const v6 = JSON.parse(JSON.stringify(S));
v6.slLayoutVersion = 6;
v6.routines = v6.routines.filter(r => r.program !== "homeblock" || ["1", "2", "3"].includes(r.blockKey));
const v6d1 = v6.routines.find(r => r.blockKey === "1");
v6d1.name = "Day 1 · Push + Squat";
v6d1.exercises = v6d1.exercises.map(e => e.name === "Overhead Cable Triceps Extension"
  ? { name: "Tricep Pushdown", kind: "cable", sets: 3, reps: [10, 15], rest: 90, start: null, increment: 5, superset: "A", barbell: false } : e);
v6d1.exercises.find(e => e.name === "Bench Press").sets = 5; // an edit that should survive
ctx.localStorage.setItem("cutPlanState", JSON.stringify(v6));
const v7 = ctx.loadState();
const v7block = v7.routines.filter(r => r.program === "homeblock");
eq(v7block.map(r => r.short), ["Push", "Intervals", "Pull", "Steady", "Arms"], "v7: five sessions, plan order");
eq(v7block[0].id, v6d1.id, "the existing Push day kept (same id, so its history still points at it)");
eq(v7block[0].exercises.some(e => e.name === "Tricep Pushdown"), false, "v7: pushdowns swapped out");
eq(v7block[0].exercises.find(e => e.name === "Overhead Cable Triceps Extension").superset, "A", "overhead extension keeps the superset");
eq(v7block[0].exercises.find(e => e.name === "Bench Press").sets, 5, "v7: other edits kept");
eq(v7block.every(r => r.active), true, "new cardio sessions match the block being on");

// ---- v8: shadowboxing station -> farmer / suitcase walks, other stations untouched ----
const v7s = JSON.parse(JSON.stringify(ctx.state));
v7s.slLayoutVersion = 7;
const circ = v7s.routines.find(r => r.blockKey === "c2").exercises[0];
circ.stations = ["Easy jump rope (or easy jumping jacks)", "Step-ups on the bench, alternating legs", "Shadowboxing", "Bodyweight squats, then march in place"];
ctx.localStorage.setItem("cutPlanState", JSON.stringify(v7s));
const v8stations = ctx.loadState().routines.find(r => r.blockKey === "c2").exercises[0].stations;
eq(v8stations[2], "Farmer or suitcase walks, light dumbbells (switch hands each lap)", "v8: carries replace shadowboxing");
eq(v8stations.filter((_, i) => i !== 2), [circ.stations[0], circ.stations[1], circ.stations[3]], "v8: the other stations stay");

// ---- v9: hangboard leaves the lifting days; logged history stays ----
const v8s = JSON.parse(JSON.stringify(ctx.state));
v8s.slLayoutVersion = 8;
v8s.routines.find(r => r.blockKey === "1").exercises.unshift({ name: "Hangboard Repeaters", kind: "hangboard", sets: 4, barbell: false });
v8s.routines.find(r => r.blockKey === "3").exercises.unshift({ name: "Hangboard Repeaters", kind: "hangboard", sets: 4, barbell: false });
v8s.days["2026-11-20"] = { workout: { type: "resistance", routineId: v8s.routines.find(r => r.blockKey === "1").id, exercises: [{ name: "Hangboard Repeaters", sets: [{ weight: "", reps: 6 }] }] } };
ctx.localStorage.setItem("cutPlanState", JSON.stringify(v8s));
const v9 = ctx.loadState();
eq(v9.routines.filter(r => r.program === "homeblock").some(r => r.exercises.some(e => e.kind === "hangboard")), false, "v9: no hangboard in any block day");
eq(v9.days["2026-11-20"].workout.exercises[0].sets[0].reps, 6, "v9: hangboard sets already logged stay in history");

// ---- v10: pull-up range and the curl swap, on an existing block ----
const v9s = JSON.parse(JSON.stringify(ctx.state));
v9s.slLayoutVersion = 9;
const v9pull = v9s.routines.find(r => r.blockKey === "2").exercises.find(e => e.name === "Weighted Pull-Up");
Object.assign(v9pull, { sets: 4, reps: [4, 6], rest: 180, start: 10 });
const v9arms = v9s.routines.find(r => r.blockKey === "3");
v9arms.exercises = v9arms.exercises.map(e => e.name === "Incline Dumbbell Curl"
  ? { name: "Reverse Wrist Curl", kind: "dumbbell", sets: 2, reps: [15, 20], rest: 60, start: 10, increment: 5, superset: "B", barbell: false } : e);
ctx.localStorage.setItem("cutPlanState", JSON.stringify(v9s));
let v10 = ctx.loadState();
let p10 = v10.routines.find(r => r.blockKey === "2").exercises.find(e => e.name === "Weighted Pull-Up");
eq([p10.sets, p10.reps, p10.start], [3, [6, 10], 0], "v10: pull-ups move to 3 × 6–10 from bodyweight");
const a10 = v10.routines.find(r => r.blockKey === "3").exercises;
eq([a10.some(e => e.name === "Reverse Wrist Curl"), a10.find(e => e.name === "Incline Dumbbell Curl").superset], [false, "B"], "v10: incline curls in the wrist curl's slot");
Object.assign(v9pull, { sets: 5, reps: [3, 5] }); // tuned by hand -> left alone
ctx.localStorage.setItem("cutPlanState", JSON.stringify(v9s));
p10 = ctx.loadState().routines.find(r => r.blockKey === "2").exercises.find(e => e.name === "Weighted Pull-Up");
eq([p10.sets, p10.reps], [5, [3, 5]], "v10: a pull-up scheme you changed yourself stays");

// ---- v11: squats lead the Push day; a day already under way keeps its order ----
const v10s = JSON.parse(JSON.stringify(ctx.state));
v10s.slLayoutVersion = 10;
const v10push = v10s.routines.find(r => r.blockKey === "1");
const sq = v10push.exercises.findIndex(e => e.name === "Squat");
v10push.exercises.splice(2, 0, ...v10push.exercises.splice(sq, 1)); // the old order: bench, incline, squat
v10push.exercises[0].start = 155; // an edit elsewhere survives
const started = "2026-12-05";
v10s.days[started] = { workout: { type: "resistance", routineId: v10push.id, exercises: v10push.exercises.map((e, i) => ({ name: e.name, sets: i === 0 ? [{ weight: lb(150), reps: 8 }] : [] })) } };
ctx.localStorage.setItem("cutPlanState", JSON.stringify(v10s));
const v11 = ctx.loadState();
eq(v11.routines.find(r => r.blockKey === "1").exercises.map(e => e.name).slice(0, 3), ["Squat", "Bench Press", "Incline Dumbbell Press"], "v11: squat, then bench, then incline");
eq(v11.routines.find(r => r.blockKey === "1").exercises[1].start, 155, "v11: other edits kept");
eq(v11.days[started].workout.exercises.map(e => e.name).slice(0, 3), ["Bench Press", "Incline Dumbbell Press", "Squat"], "v11: a day already started isn't reordered");
eq(run("BLOCK_DAYS")[0].exercises[0].name, "Squat", "fresh blocks start with squat too");

// ---- v12: the Steady circuit gets the weight-vest note; nothing else on it changes ----
const v11s = JSON.parse(JSON.stringify(v11));
v11s.slLayoutVersion = 11;
const v11circ = v11s.routines.find(r => r.blockKey === "c2").exercises[0];
delete v11circ.gearNote;
v11circ.rounds = 6; // an edit survives
ctx.localStorage.setItem("cutPlanState", JSON.stringify(v11s));
const c12 = ctx.loadState().routines.find(r => r.blockKey === "c2").exercises[0];
eq([/vest/.test(c12.gearNote || ""), c12.rounds], [true, 6], "v12: vest note added, edits kept");
eq(ctx.loadState().routines.find(r => r.blockKey === "c1").exercises[0].gearNote, undefined, "v12: not on the jump-rope intervals");

// ---- a weight typed once on set 1, the rest ticked with it blank, counts for every set ----
eq(ctx.carryWeightsForward([{ weight: lb(35), reps: 15 }, { weight: "", reps: 15 }, { weight: "", reps: 15 }]).map(st => show(st.weight)), [35, 35, 35], "blank weights after a typed one carry it");
eq(ctx.carryWeightsForward([{ weight: "", reps: 8 }, { weight: lb(10), reps: 7 }]).map(st => show(st.weight)), ["", 10], "nothing to carry before the first typed weight");
eq(ctx.carryWeightsForward([{ weight: lb(10), reps: 8 }, { weight: 0, reps: 7 }]).map(st => show(st.weight)), [10, 0], "a typed 0 stays 0");
{
  const st11 = JSON.parse(JSON.stringify(v11));
  const pushR = st11.routines.find(r => r.blockKey === "1");
  st11.block = { createdAt: "2026-12-01" };
  st11.days = { "2026-12-05": { workout: { type: "resistance", routineId: pushR.id, routinePinned: true, exercises: [
    { name: "Overhead Cable Triceps Extension", sets: [{ weight: lb(35), reps: 15, target: 15 }, { weight: "", reps: 15, target: 15 }, { weight: "", reps: 15, target: 15 }] },
  ] } } };
  ctx.localStorage.setItem("cutPlanState", JSON.stringify(st11));
  run("state = loadState()");
  const tri = run("BLOCK_DAYS")[0].exercises.find(e => e.name === "Overhead Cable Triceps Extension");
  const pr = ctx.blockPrescription(tri, "2026-12-10");
  eq([pr.status, show(pr.weightKg), pr.targets], ["up", 40, [10, 10, 10]], "15/15/15 at 35 (typed once) -> 40 next time");
  const ex = { sets: [{ weight: lb(35), reps: "" }, { weight: "", reps: "" }, { weight: "", reps: 12 }, { weight: lb(30), reps: "" }, { weight: lb(40), reps: "", prescribed: true }] };
  eq(ctx.fillWeightDown(ex, 0), [1, 4], "typing set 1's weight fills down");
  eq(ex.sets.map(st => show(st.weight)), [35, 35, "", 30, 35], "blank or still-prescribed, unlogged sets get it; typed or logged ones don't");
}

// ---- dumbbells stop at the heaviest pair you own (NÜOBELL: 80 lb) ----
{
  const st = JSON.parse(JSON.stringify(v11));
  const pushR = st.routines.find(r => r.blockKey === "1");
  st.block = { createdAt: "2026-12-01" };
  st.dumbbells = { min: 5, max: 80, step: 5 };
  const inc = (w, reps) => ({ name: "Incline Dumbbell Press", sets: reps.map(r => ({ weight: lb(w), reps: r })) });
  st.days = { "2026-12-05": { workout: { type: "resistance", routineId: pushR.id, routinePinned: true, exercises: [inc(80, [12, 12, 12])] } } };
  ctx.localStorage.setItem("cutPlanState", JSON.stringify(st));
  run("state = loadState()");
  const cfg = run("BLOCK_DAYS")[0].exercises.find(e => e.name === "Incline Dumbbell Press");
  let pr = ctx.blockPrescription(cfg, "2026-12-10");
  eq([pr.status, show(pr.weightKg), pr.targets], ["maxed", 80, [12, 12, 12]], "12s at 80 lb: stays at 80, no 85");
  eq(/heaviest dumbbell/.test(ctx.blockNote(pr, cfg)), true, "and says how to make it harder");
  run(`state.days["2026-12-05"].workout.exercises[0].sets.forEach(s => s.weight = toStorageWeight(75))`);
  pr = ctx.blockPrescription(cfg, "2026-12-10");
  eq([pr.status, show(pr.weightKg)], ["up", 80], "75 -> 80 still goes up");
  run(`state.dumbbells = { min: 5, max: 47.5, step: 2.5 }; state.days["2026-12-05"].workout.exercises[0].sets.forEach(s => s.weight = toStorageWeight(45))`);
  pr = ctx.blockPrescription(cfg, "2026-12-10");
  eq(show(pr.weightKg), 47.5, "a lighter set caps lower (45 + 5 -> 47.5)");
  eq(run("loadState().dumbbells"), { min: 5, max: 80, step: 5 }, "saved rack survives a reload");
}

// ---- each set shows last time and the aim ----
{
  const strip = h => h.replace(/<[^>]+>/g, "");
  const last = { weight: lb(150), reps: 8 };
  eq(strip(ctx.setCompareLine(last, { weight: lb(150), reps: "" }, 9, "barbell")), "Last 150 × 8 → aim 9", "same weight: last and aim");
  eq(strip(ctx.setCompareLine(last, { weight: lb(155), reps: "" }, 6, "barbell")), "Last 150 × 8 → now 155, aim 6", "weight went up: says so");
  eq(strip(ctx.setCompareLine(last, { weight: lb(150), reps: 9 }, 9, "barbell")), "Last 150 × 8 · +1 vs last", "logged: compared with last time");
  eq(strip(ctx.setCompareLine(last, { weight: lb(150), reps: 7 }, 9, "barbell")), "Last 150 × 8 · -1 vs last", "fell short");
  eq(strip(ctx.setCompareLine(null, { weight: lb(150), reps: "" }, 8, "barbell")), "Aim 8", "first time: just the aim");
  eq(strip(ctx.setCompareLine({ weight: 0, reps: 10 }, { weight: 0, reps: "" }, 10, "weighted")), "Last BW × 10 → aim 10", "pull-ups at bodyweight");
  eq(strip(ctx.setCompareLine({ weight: "", reps: 60 }, { weight: "", reps: "" }, 60, "bodyweight", "sec")), "Last BW × 60s → aim 60s", "timed holds in seconds");
}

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
