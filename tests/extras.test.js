// "Have extra time?": a fixed finisher plan per workout (A, B, other), in priority order,
// rotating options within a slot, owned gear only.
const ctx = require("./harness.js");
let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; } else { fail++; console.log(`FAIL ${label}\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`); }
}
const S = ctx.state;
S.weightUnit = "lb";
S.routines = [ctx.strongLiftsRoutine("A"), ctx.strongLiftsRoutine("B")];
S.routines[1].id = "routine_sl_b_x";
const [A, B] = S.routines;
S.equipment = { dumbbells: true, ezBar: true, cable: true, pullupBar: true, bands: false };
S.days = {};
const today = "2026-11-08";
const lb = w => ctx.toStorageWeight(w);
const dayOf = (routine, names = ["Squat"]) => ({ workout: { type: "resistance", routineId: routine.id, exercises: names.map(name => ({ name, sets: [] })) } });
const names = picks => picks.map(p => p.name);

// ---- the plan follows the workout, not history ----
eq(names(ctx.extraSuggestions(dayOf(A), today)), ["Skull Crusher (EZ Bar)", "Face Pull", "Pallof Press"], "A day: triceps, face pulls, core");
eq(names(ctx.extraSuggestions(dayOf(B), today)), ["Face Pull", "Cable Crunch", "Hammer Curl"], "B day: face pulls, core, grip");
eq(names(ctx.extraSuggestions({ workout: { type: "resistance", routineId: "routine_1", exercises: [] } }, today)),
   ["Face Pull", "Tricep Pushdown", "Pallof Press"], "other routines get the default finisher");
eq(ctx.extraSuggestions(dayOf(A), today).every(p => p.reason && p.label), true, "every pick explains itself");

// ---- options rotate: the least recently done one in a slot comes up ----
S.days["2026-11-04"] = { workout: { type: "resistance", routineId: A.id, exercises: [
  { name: "Skull Crusher (EZ Bar)", extra: true, sets: [{ weight: lb(50), reps: 10 }] },
] } };
const tri = () => ctx.extraSuggestions(dayOf(A), today).find(p => p.label === "Triceps").name;
eq(tri(), "Tricep Pushdown", "skull crushers last time -> pushdowns now");
S.days["2026-11-06"] = { workout: { type: "resistance", routineId: A.id, exercises: [
  { name: "Tricep Pushdown", extra: true, sets: [{ weight: lb(40), reps: 12 }] },
] } };
eq(tri(), "Tricep Kickback (Dumbbell)", "then kickbacks");
S.days["2026-11-07"] = { workout: { type: "resistance", routineId: A.id, exercises: [
  { name: "Tricep Kickback (Dumbbell)", extra: true, sets: [{ weight: lb(15), reps: 12 }] },
] } };
eq(tri(), "Skull Crusher (EZ Bar)", "and back around");
// triceps already got 3 sets this week from those, so the untouched muscles come first now
eq(ctx.extraSuggestions(dayOf(A), today)[0].label !== "Triceps", true, "muscles with fewer sets this week lead");

// ---- a slot already on the day shows as added, not a second pick ----
const withFacePull = dayOf(A, ["Squat", "Face Pull"]);
const picks = ctx.extraSuggestions(withFacePull, today);
eq(picks.map(p => [p.label, p.done]).sort(), [["Core", false], ["Shoulder health", true], ["Triceps", false]], "face pulls on the day -> slot done");
eq(picks[picks.length - 1].done, true, "a done slot drops to the end");

// ---- gear you don't own is skipped; a slot with nothing you own drops out ----
S.equipment.cable = false;
eq(names(ctx.extraSuggestions(dayOf(B), today)), ["Hammer Curl"], "no cable, no bands: only the grip slot is left on B");
eq(ctx.extraSuggestions(dayOf(A), today).find(p => p.label === "Triceps").name !== "Tricep Pushdown", true, "no cable -> no pushdowns");
S.equipment.bands = true;
eq(ctx.extraSuggestions(dayOf(B), today)[0].name, "Band External Rotation", "bands stand in for face pulls");
S.equipment = { dumbbells: true, ezBar: true, cable: true, pullupBar: true, bands: false };

// ---- added extras open pre-filled and resolve to their own config ----
S.days = { "2026-11-01": { workout: { type: "resistance", routineId: A.id, exercises: [
  { name: "Face Pull", extra: true, sets: [{ weight: lb(30), reps: 15 }, { weight: lb(30), reps: 12 }] },
] } } };
const rows = ctx.slAccessoryRows(ctx.extraConfig("Face Pull"), today);
eq(rows.map(r => [Math.round(ctx.toDisplayWeight(r.weight)), r.reps, r.target]), [[30, "", 15], [30, "", 12], [30, "", 12]], "prefilled from last time, topped up to 3 sets");
eq(ctx.accessoryConfigFor(A, { name: "Face Pull", extra: true }).extra, true, "extras resolve to their own config");
eq(ctx.accessoryConfigFor(A, { name: "Face Pull", quickAdd: true }), null, "one-time quick adds stay plain");

// ---- every planned option exists in the catalog ----
for (const plan of ["A", "B"]) {
  const r = plan === "A" ? A : B;
  S.equipment = { dumbbells: true, ezBar: true, cable: true, pullupBar: true, bands: true };
  for (const p of ctx.extraSuggestions(dayOf(r), today)) eq(!!ctx.extraConfig(p.name), true, `${p.name} is in the catalog`);
}
// ---- the home block: 3–4 ranked add-ons per lifting day, a core finisher on cardio days ----
S.days = {};
S.equipment = { dumbbells: true, ezBar: true, cable: true, pullupBar: true, bands: false, lowPulley: true };
const vmGet = name => require("vm").runInContext(name, ctx);
const blk = key => ctx.blockRoutine(vmGet("BLOCK_DAYS").find(d => d.key === key));
const blockDay = key => { const r = blk(key); r.id = "routine_block_" + key; S.routines.push(r); return dayOf(r, r.exercises.map(e => e.name)); };
const push = blockDay("1"), pull = blockDay("2"), arms = blockDay("3"), ints = blockDay("c1"), steady = blockDay("c2");
const labels = d => ctx.extraSuggestions(d, today).filter(p => !p.label.startsWith("Catch-up")).sort((a, b) => a.order - b.order).map(p => p.label);
eq(labels(push), ["Chest", "Rear delts", "Abs", "Calves"], "Push: chest, rear delts, abs, calves");
eq(labels(pull), ["Biceps", "Traps", "Hamstrings", "Grip", "Glutes & low back"], "Pull: biceps, traps, hamstrings, grip, back extensions");
eq(ctx.extraSuggestions(pull, today).find(p => p.label === "Glutes & low back").name, "Back Extension", "back extensions offered on Pull");
eq(labels(arms), ["Triceps", "Rear delts", "Abs", "Legs"], "Arms: triceps, rear delts, abs, legs");
eq(labels(ints), ["Core"], "Intervals: core finisher");
eq(labels(steady), ["Core"], "Steady: core finisher");
for (const d of [push, pull, arms, ints, steady]) {
  for (const p of ctx.extraSuggestions(d, today)) eq(!!ctx.extraConfig(p.name) && !!p.reason && (p.done || p.minutes > 0), true, `${p.name} is in the catalog, with a reason and a time`);
}
for (const slot of ["block1", "block2", "block3", "blockc1", "blockc2"].flatMap(k => vmGet("EXTRA_PLAN")[k])) {
  for (const n of slot.options) eq(!!vmGet("EXTRA_EXERCISES").find(x => x.name === n), true, `${n} (${slot.label}) is in the catalog`);
}
// the seated leg curl sits on the Pull day itself once there's a low pulley -> the hamstring slot shows as done
eq(ctx.extraSuggestions(pull, today).find(p => p.label === "Hamstrings").done, pull.workout.exercises.some(e => e.name === "Seated Cable Leg Curl"), "hamstring slot done when the day already has the leg curl");
S.equipment.lowPulley = false;
const pullNoLow = dayOf(blk("2"), ["Weighted Pull-Up"]);
pullNoLow.workout.routineId = "routine_block_2";
eq(ctx.extraSuggestions(pullNoLow, today).find(p => p.label === "Hamstrings").name, "Lying Dumbbell Leg Curl", "no low pulley -> lying dumbbell leg curls");
// gear-free add-ons (barbell rollouts, planks) need nothing checked
S.equipment = { dumbbells: false, ezBar: false, cable: false, pullupBar: true, bands: false, lowPulley: false };
eq(ctx.ownsEquipment(undefined), true, "no `needs` means always owned");
eq(names(ctx.extraSuggestions(ints, today)), ["Plank"], "no gear at all: planks still come up");
S.equipment = { dumbbells: true, ezBar: true, cable: true, pullupBar: true, bands: false, lowPulley: true };
// rotation inside a block slot
S.days["2026-11-05"] = { workout: { type: "resistance", routineId: "routine_block_1", exercises: [
  { name: "Cable Fly (High to Low)", extra: true, sets: [{ weight: lb(15), reps: 12 }] },
] } };
eq(ctx.extraSuggestions(push, today).find(p => p.label === "Chest").name, "Incline Dumbbell Fly", "cable flys last time -> incline dumbbell flys");
S.days = {};

// ---- aimed at what's behind this week ----
S.days = {};
const pullPicks = ctx.extraSuggestions(pull, today); // a Sunday, nothing logged this week
const cu = pullPicks.find(p => p.label.startsWith("Catch-up"));
eq(cu && cu.muscle, "Calves", "no calf slot on Pull and 0 calf sets by Sunday -> a calf catch-up");
eq(pullPicks.every(p => p.done || p.weekSets == null || typeof p.weekSets === "number"), true, "picks carry this week's sets");
eq(ctx.extraSuggestions(pull, "2026-11-02").some(p => p.label.startsWith("Catch-up")), false, "no catch-up on a Monday — the week can still cover it");
eq(ctx.extraSuggestions(ints, today).some(p => p.label.startsWith("Catch-up")), false, "no catch-up on cardio days");
const pushLaid = { workout: { ...push.workout, exercises: push.workout.exercises.map(e => ({ name: e.name, sets: [{}, {}, {}] })) } };
const pushPicks = ctx.extraSuggestions(pushLaid, today);
eq(pushPicks.map(p => p.weekSets), [...pushPicks.map(p => p.weekSets)].sort((a, b) => a - b), "Push: fewest sets this week first");
eq(pushPicks.slice(0, 2).map(p => p.label).sort(), ["Abs", "Calves"], "abs and calves (0 this week) ahead of chest, which today's bench and incline already cover");

// ---- "Add ~10 min" / "Add ~15 min": the top picks that fit, in order ----
const mins = (...m) => m.map((minutes, i) => ({ name: "x" + i, minutes }));
eq(ctx.extraTimeChoices(mins(5, 5, 4, 4)), [{ minutes: 10, count: 2 }, { minutes: 15, count: 3 }], "5+5 fits 10; 5+5+4 fits 15");
eq(ctx.extraTimeChoices(mins(6, 6, 6)), [{ minutes: 10, count: 1 }, { minutes: 15, count: 2 }], "stops at the first one that doesn't fit");
eq(ctx.extraTimeChoices(mins(4, 4)), [], "no time buttons when everything fits anyway");
eq(ctx.extraTimeChoices(mins(12, 3)), [], "nothing fits in 10 or 15 without skipping the top pick");
eq(ctx.extraTimeChoices(mins(5, 4, 7, 4)), [{ minutes: 10, count: 2 }], "15 would add the same two -> one button");
eq(ctx.extrasWithin(mins(5, 5, 4, 4), 10).map(x => x.name), ["x0", "x1"], "Add ~10 min adds the top two");
eq(ctx.extrasWithin(mins(5, 6, 4), 10).map(x => x.name), ["x0"], "never skips one to fit a later one");

ctx.localStorage.setItem("cutPlanState", JSON.stringify({ meta: {}, targets: {}, days: {}, customItems: {}, checklistItems: [], routines: [] }));
eq(ctx.loadState().equipment.cable, true, "equipment added on load");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
