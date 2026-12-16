// Static plan data: meal items, exercises, weekly schedule, targets.
// No personal identifiers here by design — this file is served publicly.

// Anchor date for the "Day N" counter — an ongoing lifestyle app, no fixed end date.
const PLAN_START = "2026-07-17";

// Maintenance at ~174 lb with 5 sessions a week (3 lifting, 2 cardio): about 15 kcal/lb on
// average — a little under on rest days, a little over on training days. Carbs fill whatever
// protein and fat leave, so they rise on training days.
const DEFAULT_TARGETS = {
  calRest: 2500,
  calTrain: 2800,
  protein: 170,
  fat: 75,
  carbs: 290,
  fiber: 30,
  waterBottlesMin: 2,
  waterBottlesMax: 2,
};

const BOTTLE_OZ = 32;

// Daily stretching pool — bigger than the number shown per day, so the daily set can
// rotate by picking whichever haven't been done most recently (same pattern already
// used for exercise-swap suggestions and the climbing phase balance), covering more
// ground across a week instead of the same 10 every day.
const STRETCH_LIBRARY = [
  { id: "wrist_flexor", label: "Wrist flexor stretch", cue: "Arm out, palm up — gently pull fingers back with the other hand." },
  { id: "wrist_extensor", label: "Wrist extensor stretch", cue: "Arm out, palm down — gently press the back of the hand down." },
  { id: "shoulder_cross_body", label: "Cross-body shoulder stretch", cue: "Pull one arm across your chest with the other arm." },
  { id: "chest_doorway", label: "Doorway chest stretch", cue: "Forearm on a door frame, step forward until you feel it in the chest." },
  { id: "shoulder_ext_rotation", label: "Shoulder external rotation stretch", cue: "Elbow at 90°, gently rotate the forearm outward with light assistance." },
  { id: "overhead_triceps_lat", label: "Overhead triceps/lat stretch", cue: "Reach one arm overhead, bend the elbow, gently pull it behind your head." },
  { id: "thoracic_opener", label: "Thoracic spine opener", cue: "Arms out or overhead, gently arch and open through the upper back." },
  { id: "neck_traps", label: "Neck/upper trap stretch", cue: "Tilt your head to one side with light hand pressure — feel it in the opposite neck/trap." },
  { id: "hip_flexor_lunge", label: "Hip flexor stretch", cue: "Half-kneeling lunge position, push the hips forward gently." },
  { id: "figure_four_glute", label: "Figure-4 glute stretch", cue: "Ankle on opposite knee, sit back until you feel it in the glute." },
  { id: "hip_external_rotation", label: "Hip external rotation stretch", cue: "Seated or lying, gently rotate the hip outward, pigeon-style." },
  { id: "hamstring", label: "Hamstring stretch", cue: "Leg extended, hinge forward from the hips, keep the back flat." },
  { id: "quad", label: "Quad stretch", cue: "Standing, pull one heel toward the glute, keep knees together." },
  { id: "calf_gastroc", label: "Calf stretch (straight knee)", cue: "Hands on wall, back leg straight, heel down, lean forward." },
  { id: "calf_soleus", label: "Calf stretch (bent knee)", cue: "Same position, back knee slightly bent — feel it lower in the calf." },
  { id: "lat_side_reach", label: "Lat/side body stretch", cue: "Reach one arm overhead and lean sideways at the hip." },
  { id: "spinal_twist", label: "Seated spinal twist", cue: "Seated, rotate the torso toward one side, hold the knee for leverage." },
  { id: "cat_cow", label: "Cat-cow", cue: "On hands and knees, alternate arching and rounding the spine slowly." },
];
const DAILY_STRETCH_COUNT = 10;
const STRETCH_HOLD_SECONDS = 60;

// How much history the weight/waist trend charts show at once — a rolling 30-day block reads
// clearer than the full all-time history, which flattens out recent movement as it grows.
const TREND_CHART_WINDOW_DAYS = 30;

// Goal-based calorie targeting (Mifflin-St Jeor BMR + a sedentary base activity multiplier;
// workouts and steps add their own bonus on top so more active days earn more calories,
// similar in spirit to MyFitnessPal's adaptive daily goal).
const KCAL_PER_LB = 3500; // standard approximation for 1 lb of body fat
const GOAL_ACTIVITY_MULTIPLIER = 1.2; // sedentary baseline — exercise/steps bonuses cover the rest

// MET (Metabolic Equivalent of Task) values — the standard exercise-science unit for
// activity energy cost (kcal/min = MET x 3.5 x bodyweight-kg / 200), same approach used
// under the hood by Apple Watch/Fitbit/MyFitnessPal. Values are 2011 Compendium of
// Physical Activities ballparks for "vigorous effort," not literal weight-moved.
const RESISTANCE_MET = 6.0; // resistance training, vigorous effort
const BOULDER_MET = 6.5; // bouldering session-average MET — high per-attempt intensity
// tempered by the rest between attempts (unlike sustained roped climbing)
const WALK_MET = 3.0; // casual walking pace, for the steps bonus
const STEPS_PER_MINUTE_WALKING = 100; // average cadence, to convert steps to minutes for the MET formula
const MINUTES_PER_SET_ESTIMATE = 3; // typical work+rest time per logged resistance set

// Quick-log grade buttons for the bouldering climb log — V7+ catches anything harder.
const CLIMBING_GRADES = ["V0", "V1", "V2", "V3", "V4", "V5", "V6", "V7+"];

// Minimum days since the last finger-intensive session (bouldering or hangboard) before
// suggesting extra pulling work on a resistance/run day — avoids stacking finger load.
// e.g. climb Monday: Tuesday (1 day since) stays quiet, Wednesday (2 days since) shows it.
const FINGER_RECOVERY_DAYS = 2;
// When a goal is set, protein/fat scale with bodyweight (standard cut guidance) and
// carbs fill whatever calories are left, instead of staying at fixed manual grams.
const PROTEIN_PER_LB_GOAL = 0.8;
const FAT_PER_LB_GOAL = 0.35;

// Bump suggested water target on bouldering days (long, high-sweat sessions).
function waterTargetFor(activity) {
  if (activity === "boulder") return { min: 3, max: 3 };
  return { min: DEFAULT_TARGETS.waterBottlesMin, max: DEFAULT_TARGETS.waterBottlesMax };
}

// Resistance training rep/set targets (progressive overload lever each week).
const REP_TARGET = { min: 8, max: 12 };
const SET_TARGET = { min: 3, max: 4 };
const WEIGHT_STEP_KG = 2.5;
const DEFAULT_REST_SECONDS = 120;
const CORE_REST_SECONDS = 45;
const KG_TO_LB = 2.20462;
const ML_PER_OZ = 29.5735;

// Standard barbell + plate assumptions for the plate-loading calculator.
const BAR_WEIGHT = { kg: 20, lb: 45 };
const PLATE_DENOMS = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 15, 10, 5, 2.5, 1.25],
};

// Plates on hand, as a count of PAIRS per size (one plate for each side of the bar). Editable
// in Settings — the default is one pair of every standard size.
const DEFAULT_PLATE_PAIRS = {
  lb: { 45: 1, 35: 1, 25: 1, 15: 1, 10: 1, 5: 1, 2.5: 1, 1.25: 0 },
  kg: { 25: 0, 20: 1, 15: 1, 10: 1, 5: 1, 2.5: 1, 1.25: 1 },
};

// Fewest-plates way to load one side of the bar from the pairs on hand. Returns null if the
// target is no heavier than an empty bar (nothing to load), or { plates, bar, short } where
// short > 0 means the inventory can't make the weight exactly and `plates` is the closest load
// under it. Greedy isn't enough once counts are limited (60/side from one 45 and one 35 needs
// 45+15, not 35+25), so this searches every combination — at most a few hundred for a home set.
function plateBreakdown(totalWeight, unit, pairs) {
  const bar = BAR_WEIGHT[unit];
  const perSide = Math.round(((totalWeight - bar) / 2) * 100) / 100;
  if (perSide <= 0) return null;
  const inventory = pairs || Object.fromEntries(PLATE_DENOMS[unit].map(d => [d, 99]));
  const sizes = Object.keys(inventory).map(Number).filter(d => inventory[d] > 0).sort((a, b) => b - a);
  let best = null;
  const pick = [];
  (function search(i, remaining) {
    if (Math.abs(remaining) < 0.01) {
      if (!best || best.short > 0 || pick.length < best.plates.length) best = { plates: pick.slice(), short: 0 };
      return;
    }
    if (!best || (best.short > 0 && remaining < best.short)) best = { plates: pick.slice(), short: Math.round(remaining * 100) / 100 };
    if (i >= sizes.length) return;
    const size = sizes[i];
    const max = Math.min(inventory[size], Math.floor((remaining + 0.01) / size));
    for (let n = max; n >= 0; n--) {
      for (let k = 0; k < n; k++) pick.push(size);
      search(i + 1, remaining - n * size);
      pick.length -= n;
    }
  })(0, perSide);
  return { plates: best.plates, bar, short: best.short };
}

// ---------- StrongLifts 5x5 ----------

// A routine tagged with this program runs the real linear-progression protocol instead of
// the app's default "pick a rep range and autoregulate" behavior: fixed sets x reps per
// lift, a working weight the app prescribes from the logged history, and an automatic
// deload once a lift stalls three sessions in a row.
const STRONGLIFTS_PROGRAM = "stronglifts";

// There are only TWO workout templates — A and B — trained THREE times a week, alternating:
// A/B/A one week, B/A/B the next. Three sessions, not three workouts.
const STRONGLIFTS_SESSIONS_PER_WEEK = 3;
const STRONGLIFTS_SCHEDULE_DAYS = [1, 3, 5]; // Mon/Wed/Fri — the canonical split

// Smallest jump a standard plate set can make (a pair of the smallest plates), so every
// weight the program prescribes is one you can actually load.
const STRONGLIFTS_ROUND_STEP = { lb: 5, kg: 2.5 };

const STRONGLIFTS_FAILS_BEFORE_DELOAD = 3;

// Past this, a running workout timer was almost certainly left on — ending it asks for the
// real length instead of logging a 3-hour session (which would also inflate workout calories).
const WORKOUT_TIMER_SANITY_MINUTES = 120;

// "Mark this week as a deload": for the next 7 days every program lift is prescribed at 90%
// of what it would have been. Sessions logged inside the week don't count as hits or misses,
// so afterward each lift picks up exactly where it left off.
const DELOAD_WEEK_DAYS = 7;
const DELOAD_WEEK_FACTOR = 0.9;
const STRONGLIFTS_DELOAD_FACTOR = 0.9; // cut 10% and climb back with better form/bar speed

// Default rest between work sets, scaled by how the last set went — reps short of target is
// the only signal the app has for "that one was hard." The StrongLifts app's 90s-when-easy
// rule only fits the light early weeks; heavy 5-rep compound sets near your limit get more
// reps and more strength from 3-5 min (Schoenfeld et al. 2016 and similar). All three, plus
// the warm-up rest, are editable in Settings -> Lifting.
const STRONGLIFTS_REST = { clean: 180, grind: 240, missed: 300 };
const WARMUP_REST_SECONDS = 60;
// Pull-ups, curls, the light bench — not near-max work, so a short rest is plenty.
const ACCESSORY_REST_SECONDS = 90;

// When a rest timer runs out: a loud three-note alarm that repeats every couple of seconds until
// dismissed (giving up after REST_ALARM_MAX_SECONDS so a phone left on the bench goes quiet),
// plus a full-screen flash. A single soft beep REST_WARNING_SECONDS before the end says "get set."
const REST_ALARM_REPEAT_MS = 2000;
const REST_ALARM_MAX_SECONDS = 30;
const REST_WARNING_SECONDS = 10;

// Warm-up ramp: two empty-bar sets, then 5/3/2 reps climbing toward the working weight.
// Warm-ups are deliberately NOT logged as sets — only work sets drive progression.
const STRONGLIFTS_WARMUP_RAMP = [
  { pct: 0, reps: 5 },
  { pct: 0, reps: 5 },
  { pct: 0.5, reps: 5 },
  { pct: 0.7, reps: 3 },
  { pct: 0.9, reps: 2 },
];

// scheme = work sets x reps. Deadlift is 3x5: more practice than the classic 1x5 while
// coming back to the lift, still well short of 5x5, which wrecks recovery for the next squats.
// increment = weight added after a session where every work set hit its reps; deadlift
// climbs twice as fast since it starts heavier and recovers faster.
// start = where to begin a lift with no history yet. Deadlift starts at 135 — a 45 on each
// side is what puts the bar at proper pulling height off the floor.
// fromFloor skips the empty-bar warm-up sets — a loaded bar on the floor is already at
// pulling height, an empty one isn't.
//
// Entries with `accessory` instead of `scheme` sit outside the program: they open pre-filled
// from the last time you did them (or these defaults), and never drive progression.
// `backoff` makes an accessory a lighter version of a program lift — its weight is pct of
// that lift's current prescription. `optional` ones are labeled skippable.
const STRONGLIFTS_TEMPLATE = {
  A: [
    { name: "Squat", barbell: true, scheme: { sets: 5, reps: 5 }, increment: { lb: 5, kg: 2.5 }, start: { lb: 45, kg: 20 } },
    { name: "Bench Press", barbell: true, scheme: { sets: 5, reps: 5 }, increment: { lb: 5, kg: 2.5 }, start: { lb: 45, kg: 20 } },
    { name: "Barbell Row", barbell: true, scheme: { sets: 5, reps: 5 }, increment: { lb: 5, kg: 2.5 }, start: { lb: 65, kg: 30 } },
    { name: "Pull-Up", barbell: false, accessory: { sets: 3, reps: 8, bodyweight: true } },
    { name: "Bicep Curl (Dumbbell)", barbell: false, accessory: { sets: 3, reps: 10 } },
  ],
  B: [
    { name: "Squat", barbell: true, scheme: { sets: 5, reps: 5 }, increment: { lb: 5, kg: 2.5 }, start: { lb: 45, kg: 20 } },
    { name: "Overhead Press", barbell: true, scheme: { sets: 5, reps: 5 }, increment: { lb: 5, kg: 2.5 }, start: { lb: 45, kg: 20 } },
    { name: "Deadlift", barbell: true, scheme: { sets: 3, reps: 5 }, increment: { lb: 10, kg: 5 }, start: { lb: 135, kg: 60 }, fromFloor: true },
    { name: "Bench Press (light)", barbell: true, optional: true, accessory: { sets: 2, reps: 8 }, backoff: { of: "Bench Press", pct: 0.8 } },
    { name: "Pull-Up", barbell: false, accessory: { sets: 3, reps: 8, bodyweight: true } },
    { name: "Bicep Curl (Dumbbell)", barbell: false, accessory: { sets: 3, reps: 10 } },
  ],
};

// ---------- "Have extra time?" ----------

// What you own, so suggestions only pick things you can actually do. Editable in Settings.
const EQUIPMENT_OPTIONS = [
  { id: "barbell", label: "Barbell + plates" },
  { id: "rack", label: "Squat rack" },
  { id: "bench", label: "Bench" },
  { id: "inclineBench", label: "Bench tilts (incline)" },
  { id: "dumbbells", label: "Dumbbells" },
  { id: "ezBar", label: "EZ curl bar" },
  { id: "cable", label: "Cable / pulley" },
  { id: "lowPulley", label: "Low pulley + ankle strap (seated cable leg curls)" },
  { id: "pullupBar", label: "Pull-up bar" },
  { id: "dipBars", label: "Dip bars" },
  { id: "machines", label: "Weight machines (leg press, leg curl, pulldown, chest press…)" },
  { id: "bands", label: "Resistance bands" },
];
// Adjustable dumbbells (NÜOBELL): 5–80 lb in 5 lb steps, per hand. Progression never asks for
// a weight outside this.
const DEFAULT_DUMBBELLS = { min: 5, max: 80, step: 5 };
const DEFAULT_EQUIPMENT = { barbell: true, rack: true, bench: true, inclineBench: true, dumbbells: true, ezBar: true, cable: true, pullupBar: true, dipBars: false, machines: false, bands: false, lowPulley: false };

// Where you train. Home's gear is state.equipment / state.dumbbells (what it's always been);
// the others carry their own. The guesses here are editable in Settings -> Where you train.
const DEFAULT_GYMS = [
  { id: "home", name: "Home" },
  { id: "work", name: "Work",
    equipment: { barbell: true, rack: true, bench: true, inclineBench: true, dumbbells: true, ezBar: true, cable: true, lowPulley: true, pullupBar: true, dipBars: true, machines: true, bands: true },
    dumbbells: { min: 5, max: 120, step: 5 } },
  { id: "mesarim", name: "Mesa Rim",
    equipment: { barbell: true, rack: true, bench: true, inclineBench: true, dumbbells: true, ezBar: true, cable: true, lowPulley: true, pullupBar: true, dipBars: false, machines: false, bands: true },
    dumbbells: { min: 5, max: 80, step: 5 } },
];

// What each block exercise needs, and what it can turn into when that isn't there (or when you
// just want a change). A swap keeps the slot — sets, reps, rest, superset — and progresses on its
// own history. Listed closest first; the gear check picks the first one the gym has.
const BLOCK_GEAR = {
  "Squat": ["barbell", "rack"],
  "Bench Press": ["barbell", "rack", "bench"],
  "Incline Dumbbell Press": ["dumbbells", "inclineBench"],
  "Lateral Raise": ["dumbbells"],
  "Overhead Cable Triceps Extension": ["cable"],
  "Weighted Pull-Up": ["pullupBar"],
  "Romanian Deadlift": ["barbell"],
  "Seated Cable Leg Curl": ["lowPulley"],
  "One-Arm Dumbbell Row": ["dumbbells", "bench"],
  "Single-Arm Cable Pulldown": ["cable"],
  "Hanging Leg Raise": ["pullupBar"],
  "Face Pull": ["cable"],
  "Hammer Curl": ["dumbbells"],
  "Overhead Press": ["barbell", "rack"],
  "Chin-Up": ["pullupBar"],
  "Close-Grip Bench Press": ["barbell", "rack", "bench"],
  "EZ-Bar Curl": ["ezBar"],
  "Skull Crusher (EZ Bar)": ["ezBar", "bench"],
  "Incline Dumbbell Curl": ["dumbbells", "inclineBench"],
};
const BLOCK_SWAPS = {
  "Squat": [
    { name: "Goblet Squat", kind: "dumbbell", gear: ["dumbbells"], cue: "Heaviest dumbbell held at your chest, elbows inside your knees; sit straight down between your heels." },
    { name: "Bulgarian Split Squat", kind: "dumbbell", gear: ["dumbbells", "bench"], perSide: true, cue: "Back foot on the bench, dumbbells at your sides; drop the back knee straight down." },
    { name: "Leg Press", kind: "machine", gear: ["machines"], cue: "Feet shoulder-width mid-plate; lower until your hips just start to tuck, press through the whole foot." },
    { name: "Front Squat", kind: "barbell", gear: ["barbell", "rack"], cue: "Bar on the front of your shoulders, elbows high; stays easy on the shoulders that reach back for a back squat." },
  ],
  "Bench Press": [
    { name: "Dumbbell Bench Press", kind: "dumbbell", gear: ["dumbbells", "bench"], cue: "Flat bench, dumbbells over your chest; lower to the sides of your chest, press back up and slightly in." },
    { name: "Machine Chest Press", kind: "machine", gear: ["machines"], cue: "Handles at mid-chest height; press out, slow on the way back." },
    { name: "Weighted Push-Up", kind: "weighted", gear: [], cue: "Plate on your upper back (or the vest); body in one line, chest to the floor." },
  ],
  "Incline Dumbbell Press": [
    { name: "Incline Barbell Press", kind: "barbell", gear: ["barbell", "rack", "inclineBench"], cue: "Bench about 30°, bar to the upper chest." },
    { name: "Incline Machine Press", kind: "machine", gear: ["machines"], cue: "Seat so the handles start at upper-chest height." },
    { name: "Low-to-High Cable Fly", kind: "cable", gear: ["cable"], cue: "Pulleys low, sweep your hands up and together to chin height — upper chest." },
  ],
  "Lateral Raise": [
    { name: "Cable Lateral Raise", kind: "cable", gear: ["cable"], cue: "Low pulley, handle in the far hand; raise out to shoulder height — tension the whole way." },
    { name: "Machine Lateral Raise", kind: "machine", gear: ["machines"], cue: "Pads on the outside of your elbows; lift to shoulder height." },
  ],
  "Overhead Cable Triceps Extension": [
    { name: "Overhead Dumbbell Triceps Extension", kind: "dumbbell", gear: ["dumbbells"], cue: "One dumbbell in both hands behind your head, elbows by your ears; straighten your arms." },
    { name: "Skull Crusher (EZ Bar)", kind: "ezbar", gear: ["ezBar", "bench"], cue: "Lower the bar behind the top of your head, elbows pointing up." },
    { name: "Tricep Pushdown", kind: "cable", gear: ["cable"], cue: "Elbows pinned at your sides; push down until your arms are straight." },
  ],
  "Weighted Pull-Up": [
    { name: "Lat Pulldown", kind: "machine", gear: ["machines"], cue: "Grip just outside shoulders; pull the bar to your upper chest, chest up." },
    { name: "Kneeling Cable Pulldown", kind: "cable", gear: ["cable"], cue: "Kneel under the high pulley with a bar; pull to your upper chest." },
  ],
  "Romanian Deadlift": [
    { name: "Dumbbell Romanian Deadlift", kind: "dumbbell", gear: ["dumbbells"], cue: "Dumbbells along your thighs, soft knees; push your hips back until you feel the hamstrings, then stand." },
    { name: "Back Extension", kind: "bodyweight", gear: ["rack"], cue: "In the rack: heels under the safeties, pad just below the hip bones; hinge, don't round." },
  ],
  "Seated Cable Leg Curl": [
    { name: "Machine Leg Curl", kind: "machine", gear: ["machines"], cue: "Pad just above your heels; curl, pause, lower over about 3 seconds." },
    { name: "Lying Dumbbell Leg Curl", kind: "dumbbell", gear: ["dumbbells", "bench"], cue: "Face down, knees just off the bench, a dumbbell between your feet; curl it up, lower slowly." },
  ],
  "One-Arm Dumbbell Row": [
    { name: "Seated Cable Row", kind: "cable", gear: ["cable"], cue: "Sit tall, pull the handle to your belly, squeeze your shoulder blades." },
    { name: "Chest-Supported Machine Row", kind: "machine", gear: ["machines"], cue: "Chest on the pad; row your elbows back past your ribs." },
    { name: "Barbell Row", kind: "barbell", gear: ["barbell"], cue: "Hinge to about 45°, pull the bar to your lower ribs." },
  ],
  "Single-Arm Cable Pulldown": [
    { name: "Lat Pulldown", kind: "machine", gear: ["machines"], cue: "Grip just outside shoulders; pull the bar to your upper chest." },
    { name: "Straight-Arm Pulldown", kind: "cable", gear: ["cable"], cue: "Arms straight, sweep the bar from overhead down to your thighs." },
  ],
  "Hanging Leg Raise": [
    { name: "Lying Leg Raise", kind: "bodyweight", gear: [], cue: "On your back, hands under your hips; raise straight legs, lower slowly without arching." },
    { name: "Cable Crunch", kind: "cable", gear: ["cable"], cue: "Kneel, rope behind your head; crunch your ribs toward your hips." },
  ],
  "Face Pull": [
    { name: "Reverse Dumbbell Fly", kind: "dumbbell", gear: ["dumbbells"], cue: "Chest on the incline bench, light dumbbells; lift out to the sides leading with the elbows." },
    { name: "Reverse Pec Deck", kind: "machine", gear: ["machines"], cue: "Face the pad, arms straight; sweep the handles back." },
  ],
  "Hammer Curl": [
    { name: "Cable Rope Hammer Curl", kind: "cable", gear: ["cable"], cue: "Rope on the low pulley, thumbs up; curl without swinging." },
  ],
  "Overhead Press": [
    { name: "Seated Dumbbell Shoulder Press", kind: "dumbbell", gear: ["dumbbells", "inclineBench"], cue: "Bench upright; press the dumbbells from your shoulders to overhead." },
    { name: "Machine Shoulder Press", kind: "machine", gear: ["machines"], cue: "Handles at shoulder height; press up, slow down." },
  ],
  "Chin-Up": [
    { name: "Underhand Lat Pulldown", kind: "machine", gear: ["machines"], cue: "Palms facing you, shoulder-width; pull to your upper chest." },
    { name: "Kneeling Cable Pulldown", kind: "cable", gear: ["cable"], cue: "Underhand grip on a bar from the high pulley; pull to your upper chest." },
  ],
  "Close-Grip Bench Press": [
    { name: "Weighted Dip", kind: "weighted", gear: ["dipBars"], cue: "Upright torso for triceps; lower until your upper arms are level, press up." },
    { name: "Close-Grip Dumbbell Press", kind: "dumbbell", gear: ["dumbbells", "bench"], cue: "Dumbbells pressed together over your chest, elbows tucked." },
  ],
  "EZ-Bar Curl": [
    { name: "Dumbbell Curl", kind: "dumbbell", gear: ["dumbbells"], cue: "Palms up, elbows still; curl both together." },
    { name: "Cable Curl", kind: "cable", gear: ["cable"], cue: "Bar on the low pulley; curl without leaning back." },
  ],
  "Skull Crusher (EZ Bar)": [
    { name: "Overhead Dumbbell Triceps Extension", kind: "dumbbell", gear: ["dumbbells"], cue: "One dumbbell in both hands behind your head; straighten your arms." },
    { name: "Tricep Pushdown", kind: "cable", gear: ["cable"], cue: "Elbows pinned at your sides; push down until straight." },
  ],
  "Incline Dumbbell Curl": [
    { name: "Bayesian Cable Curl", kind: "cable", gear: ["cable"], cue: "Face away from the low pulley, arm behind you; curl forward — biceps in the stretch." },
    { name: "Dumbbell Curl", kind: "dumbbell", gear: ["dumbbells"], cue: "Palms up, elbows still." },
  ],
};


// The add-ons. sets x reps are where to start with no history; after that they open at
// whatever you did last time. perSide shows "each side" on the reps; unit "sec" logs seconds;
// no `needs` means nothing beyond the barbell, bench and plates every setup has.
const EXTRA_EXERCISES = [
  { name: "Face Pull", needs: "cable", sets: 3, reps: 15, minutes: 5 },
  { name: "Skull Crusher (EZ Bar)", needs: "ezBar", sets: 3, reps: 10, minutes: 6 },
  { name: "Tricep Pushdown", needs: "cable", sets: 3, reps: 12, minutes: 5 },
  { name: "Tricep Kickback (Dumbbell)", needs: "dumbbells", sets: 3, reps: 12, minutes: 5, perSide: true },
  { name: "Pallof Press", needs: "cable", sets: 3, reps: 10, minutes: 5, perSide: true },
  { name: "Cable Crunch", needs: "cable", sets: 3, reps: 15, minutes: 4,
    cue: "Kneel facing the rack, rope from the top pulley behind your head; crunch your ribs toward your hips — hips stay still." },
  { name: "Seated Cable Row", needs: "cable", sets: 3, reps: 10, minutes: 6 },
  { name: "Hammer Curl", needs: "dumbbells", sets: 3, reps: 10, minutes: 5 },
  { name: "Lateral Raise", needs: "dumbbells", sets: 3, reps: 12, minutes: 5 },
  { name: "Band External Rotation", needs: "bands", sets: 2, reps: 15, minutes: 3, perSide: true },
  { name: "Cable Fly (High to Low)", needs: "cable", sets: 2, reps: 12, minutes: 5, perSide: true },
  { name: "Farmer Carry", needs: "dumbbells", sets: 3, reps: 40, minutes: 5, unit: "sec" },
  { name: "Bulgarian Split Squat", needs: "dumbbells", sets: 2, reps: 8, minutes: 6, perSide: true },
  { name: "Incline Dumbbell Fly", needs: "dumbbells", sets: 2, reps: 12, minutes: 5,
    cue: "Bench at about 30°, a slight bend in the elbows; lower until you feel a deep stretch across your chest." },
  { name: "Reverse Dumbbell Fly", needs: "dumbbells", sets: 3, reps: 15, minutes: 5,
    cue: "Forehead or chest on the incline bench, light dumbbells; lift out to the sides leading with your elbows." },
  { name: "Dumbbell Shrug", needs: "dumbbells", sets: 3, reps: 12, minutes: 4,
    cue: "Heavy dumbbells at your sides; shrug straight up toward your ears, pause, lower slowly — no rolling." },
  { name: "Concentration Curl", needs: "dumbbells", sets: 2, reps: 12, minutes: 4, perSide: true,
    cue: "Seated, elbow braced against the inside of your thigh; curl and squeeze at the top." },
  { name: "Standing Calf Raise (Dumbbell)", needs: "dumbbells", sets: 3, reps: 15, minutes: 4,
    cue: "Balls of your feet on a 45 lb plate, dumbbell in one hand, other hand on the rack. Full stretch at the bottom, pause at the top." },
  { name: "Lying Dumbbell Leg Curl", needs: "dumbbells", sets: 3, reps: 10, minutes: 5,
    cue: "Face down on the bench, knees just off the end, a dumbbell squeezed between your feet. Curl it up, lower over about 3 seconds." },
  { name: "Seated Cable Leg Curl", needs: "lowPulley", sets: 3, reps: 12, minutes: 6, perSide: true,
    cue: "Face the rack, ankle strap on, leg out straight; pull your heel back under the bench. Hold that thigh down." },
  { name: "Barbell Rollout (Knees)", sets: 3, reps: 8, minutes: 4, bodyweight: true,
    cue: "Bar loaded with 45s so it rolls. Kneel, roll out only as far as your lower back stays flat, pull back with your abs." },
  { name: "Back Extension", needs: "rack", sets: 3, reps: 12, minutes: 5, bodyweight: true,
    cue: "In the rack: heels under the safeties, pad (or a folded mat) just below the hip bones. Hinge down with a flat back, squeeze your glutes to come up level — not past. Hold a plate to your chest once 15 is easy." },
  { name: "Plank", sets: 3, reps: 45, minutes: 4, unit: "sec", bodyweight: true,
    cue: "Forearms down, squeeze glutes and abs, straight line from head to heels." },
];

// What to add to finish each workout, in order — if there's time for one thing, it's the
// first. Each slot lists interchangeable options; the app suggests the one you did least
// recently (so triceps rotate skull crushers -> pushdowns -> kickbacks) from gear you own.
const EXTRA_PLAN = {
  A: [
    { label: "Triceps", options: ["Skull Crusher (EZ Bar)", "Tricep Pushdown", "Tricep Kickback (Dumbbell)"],
      reason: "It's bench day — triceps finish the lockout, the most carryover to a 225 bench." },
    { label: "Shoulder health", options: ["Face Pull", "Band External Rotation"],
      reason: "Balances the benching — rear delts and rotator cuff keep your shoulders healthy." },
    { label: "Core", options: ["Pallof Press", "Cable Crunch"],
      reason: "Stronger bracing for heavier squats." },
  ],
  B: [
    { label: "Shoulder health", options: ["Face Pull", "Band External Rotation"],
      reason: "You pressed overhead today — balance it with rear delts and rotator cuff." },
    { label: "Core", options: ["Cable Crunch", "Pallof Press"],
      reason: "Bracing for squats and deadlifts as they get heavier." },
    { label: "Grip", options: ["Hammer Curl"],
      reason: "Grip for heavier deadlifts — can stand in for your regular curls today." },
  ],
  // The 6-week home block, aimed at size: what each day leaves out, most important first.
  block1: [
    { label: "Chest", options: ["Cable Fly (High to Low)", "Incline Dumbbell Fly"],
      reason: "More chest volume — the stretch at the bottom is what grows it." },
    { label: "Rear delts", options: ["Face Pull", "Reverse Dumbbell Fly"],
      reason: "Pressing builds the front of your shoulders; the back makes them look round from every angle." },
    { label: "Abs", options: ["Cable Crunch", "Barbell Rollout (Knees)"],
      reason: "Visible abs need muscle there, not just leanness." },
    { label: "Calves", options: ["Standing Calf Raise (Dumbbell)"],
      reason: "Nothing else in the plan trains them." },
  ],
  block2: [
    { label: "Biceps", options: ["Concentration Curl"],
      reason: "Extra biceps while they're warm from pulling." },
    { label: "Traps", options: ["Dumbbell Shrug"],
      reason: "Upper traps fill out the line from neck to shoulder." },
    { label: "Hamstrings", options: ["Seated Cable Leg Curl", "Lying Dumbbell Leg Curl"],
      reason: "Knee-bend hamstring work the Romanian deadlifts don't cover." },
    { label: "Grip", options: ["Farmer Carry"],
      reason: "Grip and core — heaviest dumbbells you can hold the whole time." },
    { label: "Glutes & low back", options: ["Back Extension"],
      reason: "Glutes, hamstrings and the lower back, without more load on the spine than the RDLs already put there." },
  ],
  block3: [
    { label: "Triceps", options: ["Tricep Kickback (Dumbbell)", "Tricep Pushdown"],
      reason: "Triceps are two-thirds of your upper arm — one more angle." },
    { label: "Rear delts", options: ["Reverse Dumbbell Fly", "Face Pull"],
      reason: "Balances the pressing for rounder shoulders." },
    { label: "Abs", options: ["Barbell Rollout (Knees)", "Cable Crunch", "Plank"],
      reason: "Direct ab work — they grow like any other muscle." },
    { label: "Legs", options: ["Bulgarian Split Squat"],
      reason: "Single-leg strength and balance, without adding much leg size." },
  ],
  // Cardio days: a short core finisher.
  blockc1: [{ label: "Core", options: ["Plank", "Cable Crunch", "Barbell Rollout (Knees)"], reason: "A short core finisher while you're already warm." }],
  blockc2: [{ label: "Core", options: ["Barbell Rollout (Knees)", "Plank", "Cable Crunch"], reason: "A short core finisher while you're already warm." }],
  // Any other lifting day (a freeform routine).
  default: [
    { label: "Shoulder health", options: ["Face Pull", "Band External Rotation"],
      reason: "Rear delts and rotator cuff — the cheapest insurance for pressing." },
    { label: "Triceps", options: ["Tricep Pushdown", "Skull Crusher (EZ Bar)", "Tricep Kickback (Dumbbell)"],
      reason: "Triceps carry your bench and press lockout." },
    { label: "Core", options: ["Pallof Press", "Cable Crunch"],
      reason: "Bracing for everything else." },
  ],
};

// ---------- Home block: 6 weeks, aesthetics + climbing prep ----------

// Five rotating sessions, by session like A/B: Push, Intervals, Pull, Steady, Arms — three
// lifting days with home cardio between them (no leaving the house). Each has its own warm-up;
// lifts have per-exercise sets, rep range and rest. The hangboard is its own optional session on
// the Climb tab (finger warm-up + repeaters), so the lifting days stay pure lifting. Weights
// go up by double progression: when every set reaches the top of the range, add weight next
// time. Week 6 is a built-in deload (same weights, half the sets). StrongLifts and Accessory Day
// stay saved, switched off, while it runs.
const BLOCK_PROGRAM = "homeblock";
const BLOCK_WEEKS = 6;
const BLOCK_DELOAD_WEEK = 6;
const BLOCK_EFFORT = {
  1: "Week 1: about 3 reps left in the tank on every set — this week is for finding your weights.",
  2: "Week 2: about 2 reps left in the tank.",
  3: "Week 3: about 2 reps left in the tank.",
  4: "Week 4: about 1 rep left in the tank. Laterals and curls can go to failure.",
  5: "Week 5: about 1 rep left in the tank. Laterals and curls can go to failure.",
  6: "Week 6 — deload: same weights, half the sets, 3+ reps left in the tank. Let it all recover.",
};

// Finger warm-up before any hangboard set. "hang" steps run on the hangboard timer.
const FINGER_WARMUP_STEPS = [
  { label: "Open and close your fists ×20, then wrist circles ×10 each way" },
  { label: "Jugs, feet on the chair", hang: { reps: 2, work: 10, rest: 45 } },
  { label: "Deep 4-finger pockets, open hand, about half your weight on your feet", hang: { reps: 2, work: 7, rest: 45 } },
  { label: "Deep 4-finger pockets, open hand, most of your weight on your hands", hang: { reps: 2, work: 7, rest: 45 } },
];
// The hangboard session (Climb tab): 7:3 repeaters, 6 hangs a set, 4 sets (2 in a deload week).
const HANGBOARD_SESSION_SETS = 4;
// Beastmaker 1000: the deep 4-finger pockets
// (one hand on each of the pair), all four fingers. Open hand to start; half crimp joins in weeks
// 4-5. Never full crimp on the board — it's the grip that loads the finger pulleys hardest.
const BLOCK_REPEATERS = { reps: 6, work: 7, rest: 3, restBetweenSets: 150 };
const BLOCK_HANGBOARD_NOTES = {
  early: "Deep 4-finger pockets (one hand on each), all four fingers, open hand — no crimping. Feet on the chair taking some weight. Finish feeling like you could do 2 more sets.",
  late: "Same deep 4-finger pockets: half crimp (thumb off, never wrapped) on sets 1 and 3, open hand on 2 and 4. Last week easy? Less weight on the chair first, then feet off. Sharp pain at a finger base = stop.",
  deload: "Deload: 2 easy sets.",
};

// kind decides how weight works: barbell (plates + ramp), dumbbell, ezbar, cable (pin
// plates), weighted (added weight on the harness), bodyweight, hangboard. start is the week-1
// weight in lb (null = find it), increment the jump in lb once every set tops the range.
// superset groups exercises done back to back, with the rest after the pair. needs is the
// equipment an exercise depends on; hold keeps a lift at maintenance (no automatic jumps).
const STEADY_VEST_NOTE = "Weight vest (optional): fine for the step-ups, walks and squats + marching — never for jumping. Simplest: keep it on the whole time and swap the jump rope for brisk high-knee marching, so there's no changing in the 15 s breaks. Keep it light enough that you can still talk.";

const BLOCK_DAYS = [
  {
    key: "1", name: "Push + Squat", short: "Push",
    warmup: ["2 min jumping jacks or jog in place", "Arm circles and cross-body arm swings ×10 each", "Push-ups ×10", "Bodyweight squats ×10", "Scap pull-ups ×8 — hang, pull your shoulder blades down"],
    exercises: [
      // Squat first: after bench and incline, tight chest and front delts make reaching back for
      // the bar painful. Fresh shoulders get under it fine, and pressing after squats doesn't suffer.
      { name: "Squat", kind: "barbell", sets: 3, reps: [5, 5], rest: 180, start: 205, increment: 5, warmup: "ramp", hold: true },
      { name: "Bench Press", kind: "barbell", sets: 4, reps: [6, 8], rest: 180, start: 150, increment: 5, warmup: "ramp" },
      { name: "Incline Dumbbell Press", kind: "dumbbell", sets: 3, reps: [8, 12], rest: 120, start: 50, increment: 5,
        cue: "Bench back up about 30° — upper chest. Weight is per dumbbell." },
      { name: "Lateral Raise", kind: "dumbbell", sets: 3, reps: [12, 20], rest: 90, start: 15, increment: 5, superset: "A",
        cue: "Slight lean forward, lead with the elbows, stop at shoulder height." },
      // Overhead rather than pushdowns: one study (Maeo et al. 2023) found ~40% more triceps
      // growth, mostly the long head, from training it in the stretched, arms-overhead position.
      { name: "Overhead Cable Triceps Extension", kind: "cable", sets: 3, reps: [10, 15], rest: 90, start: null, increment: 5, superset: "A",
        cue: "Two-handle rope from the top pulley; face away, staggered stance, elbows by your ears. Let your hands sink deep behind your head, then straighten your arms — the deep stretch is the point." },
    ],
  },
  {
    key: "c1", name: "Cardio · Intervals", short: "Intervals", cardio: true,
    warmup: ["3 min easy: march in place, arm circles, easy jumping jacks", "Bodyweight squats ×10 and leg swings ×10 each side"],
    exercises: [
      { name: "Jump Rope Intervals", kind: "intervals", rounds: 10, work: 40, rest: 80, workLabel: "Hard", restLabel: "Easy",
        cue: "40 s hard — fast jump rope, or high knees / fast jumping jacks without a rope — then 80 s easy marching in place. Hard is about 8 out of 10: breathing heavy, but you could do another round. Walk it off for 2–3 min after." },
    ],
  },
  {
    key: "2", name: "Pull + Hinge + Core", short: "Pull",
    warmup: ["2 min jumping jacks or jog in place", "Arm swings ×10", "Scap pull-ups ×8", "Bodyweight good mornings ×10, hands on your head", "Dead hang 2 × 15 s"],
    exercises: [
      { name: "Weighted Pull-Up", kind: "weighted", sets: 3, reps: [6, 10], rest: 150, start: 0, increment: 2.5, warmup: "bodyweight",
        cue: "Start at bodyweight. Once every set hits 10, clip 2.5–5 lb to the harness belay loop with a locking carabiner. Full hang at the bottom, chest to the bar." },
      { name: "Romanian Deadlift", kind: "barbell", sets: 3, reps: [6, 10], rest: 120, start: 135, increment: 5, warmup: "ramp",
        cue: "Soft knees, push your hips back, bar close to your legs; stop when your hamstrings are stretched, back flat." },
      { name: "Seated Cable Leg Curl", kind: "cable", sets: 3, reps: [10, 12], rest: 90, start: null, increment: 5, perSide: true, needs: "lowPulley",
        cue: "Face the rack, ankle strap on, leg out straight; pull your heel back under the bench. Hold that thigh down." },
      { name: "One-Arm Dumbbell Row", kind: "dumbbell", sets: 3, reps: [8, 12], rest: 90, start: 50, increment: 5, perSide: true,
        cue: "Hand and knee on the bench, flat back — pull the dumbbell to your hip." },
      { name: "Single-Arm Cable Pulldown", kind: "cable", sets: 3, reps: [10, 12], rest: 75, start: null, increment: 5, perSide: true,
        cue: "Single rope from the top pulley, kneeling or seated; drive your elbow down to your ribs." },
      { name: "Hanging Leg Raise", kind: "bodyweight", sets: 3, reps: [8, 12], rest: 60, superset: "A",
        cue: "Knees bent or legs straight — no swinging. Curl your pelvis up at the top." },
      { name: "Face Pull", kind: "cable", sets: 3, reps: [12, 15], rest: 60, start: null, increment: 5, superset: "A",
        cue: "Two-handle rope; pull toward your forehead, elbows high, finish with your hands by your ears." },
      { name: "Hammer Curl", kind: "dumbbell", sets: 3, reps: [10, 12], rest: 60, start: 25, increment: 5 },
    ],
  },
  {
    key: "c2", name: "Cardio · Steady", short: "Steady", cardio: true,
    warmup: ["2 min march in place and arm circles"],
    exercises: [
      { name: "Steady Cardio Circuit", kind: "circuit", rounds: 8, work: 180, rest: 15,
        stations: ["Easy jump rope (or easy jumping jacks)", "Step-ups on the bench, alternating legs", "Farmer or suitcase walks, light dumbbells (switch hands each lap)", "Bodyweight squats, then march in place"],
        cue: "About 25 minutes at a pace where you could still talk in short sentences — that easy pace builds the aerobic base the PFA needs. New station every 3 min, twice through.",
        gearNote: STEADY_VEST_NOTE },
    ],
  },
  {
    key: "3", name: "Shoulders + Arms", short: "Arms",
    warmup: ["2 min jumping jacks or jog in place", "Arm circles ×10 each way", "Scap pull-ups ×8", "Push-ups ×10", "Wrist circles and a gentle forearm stretch"],
    exercises: [
      { name: "Overhead Press", kind: "barbell", sets: 3, reps: [6, 8], rest: 150, start: 75, increment: 2.5, warmup: "ramp",
        cue: "Standing, squeeze your glutes, bar travels straight up past your face." },
      { name: "Chin-Up", kind: "bodyweight", sets: 3, reps: [6, 10], rest: 120,
        cue: "Underhand, shoulder width. Once every set hits 10, clip on 5 lb." },
      { name: "Close-Grip Bench Press", kind: "barbell", sets: 3, reps: [8, 10], rest: 120, start: 135, increment: 5, warmup: "ramp",
        cue: "Hands just inside shoulder width, elbows tucked — this is the dips replacement." },
      { name: "EZ-Bar Curl", kind: "ezbar", sets: 3, reps: [8, 12], rest: 90, start: 50, increment: 5, superset: "A",
        cue: "Weight includes the bar. Elbows still, no swinging." },
      { name: "Skull Crusher (EZ Bar)", kind: "ezbar", sets: 3, reps: [8, 12], rest: 90, start: 40, increment: 5, superset: "A",
        cue: "Lower to your forehead or just behind it; elbows point at the ceiling." },
      { name: "Lateral Raise", kind: "dumbbell", sets: 3, reps: [12, 20], rest: 60, start: 15, increment: 5, superset: "B",
        cue: "Slight lean forward, lead with the elbows, stop at shoulder height." },
      { name: "Incline Dumbbell Curl", kind: "dumbbell", sets: 3, reps: [8, 12], rest: 60, start: 20, increment: 5, superset: "B",
        cue: "Bench back at about 45°, arms hanging straight down behind you. Curl without letting your elbows drift forward — the stretch at the bottom is the point." },
    ],
  },
];

// "How it looks": Everkinetic drawing ids (media/exercises/<id>-relaxation.png = start,
// -tension.png = finish; CC BY-SA 4.0, see NOTICE.md). Anything not listed gets a demo link only.
const EXERCISE_MEDIA = {
  "Bench Press": "0042",
  "Bench Press (light)": "0042",
  "Close-Grip Bench Press": "0049",
  "Incline Dumbbell Press": "0080",
  "Squat": "0122",
  "Lateral Raise": "0018",
  "Tricep Pushdown": "0206",
  "Weighted Pull-Up": "0087",
  "Pull-Up": "0087",
  "Romanian Deadlift": "0118",
  "Deadlift": "0099",
  "Hammer Curl": "0227",
  "EZ-Bar Curl": "0226",
  "Skull Crusher (EZ Bar)": "0183",
  "Bicep Curl (Dumbbell)": "0224",
  "Seated Cable Row": "0025",
  "Back Extension": "0103",
  "Tricep Kickback (Dumbbell)": "0196",
  "Incline Dumbbell Curl": "0214",
  "Incline Dumbbell Fly": "0062",
  "Reverse Dumbbell Fly": "0032",
  "Dumbbell Shrug": "0005",
  "Concentration Curl": "0220",
  "Barbell Rollout (Knees)": "0286",
};

// ---------- Accessory Day ----------

// An optional day on top of A/B: rows, the posterior chain, single-leg work and carries — what
// the main lifts leave out. It never joins the A/B rotation (pick it on the day) and never
// touches the program's weights. Each exercise opens at what you did last time; sets x reps
// here are only the starting point. perSide shows "each side"; unit "sec" logs seconds instead
// of reps (carries); cue is the one-line how-to shown on the exercise.
const ACCESSORY_DAY_NAME = "Accessory Day";
const ACCESSORY_DAY_TEMPLATE = [
  { name: "One-Arm Dumbbell Row", barbell: false, perSide: true, accessory: { sets: 3, reps: 10 },
    cue: "Hand and knee on the bench, flat back — pull the dumbbell to your hip." },
  { name: "Bulgarian Split Squat", barbell: false, perSide: true, accessory: { sets: 3, reps: 8 },
    cue: "Back foot on the bench, dumbbells at your sides; front knee tracks over your toes." },
  { name: "Back Extension", barbell: false, accessory: { sets: 3, reps: 12, bodyweight: true },
    cue: "Heels locked under the safeties, pad just below your hip bones. Stop at a straight line — no arching past it. Hold a plate once 15 is easy." },
  { name: "Lying Dumbbell Leg Curl", barbell: false, accessory: { sets: 3, reps: 10 },
    cue: "Face down on the bench, knees just off the end, a dumbbell squeezed between your feet. Curl it up, lower slowly over about 3 seconds." },
  { name: "Farmer Carry", barbell: false, accessory: { sets: 3, reps: 40, unit: "sec" },
    cue: "Heaviest dumbbells you can hold the whole time — tall, short steps. Weight is per hand." },
  { name: "Hanging Leg Raise", barbell: false, optional: true, accessory: { sets: 3, reps: 10, bodyweight: true },
    cue: "Knees bent or legs straight — no swinging." },
];

// "Short sessions" leaves these out of A/B days — squat, one press, deadlift on B, then
// pull-ups and curls. Rows are covered by the pull-ups. They stay in the routine, one toggle away.
const STRONGLIFTS_SHORT_SKIP = ["Barbell Row", "Band External Rotation"];

// What happens after repeated deloads on the same lift: the first deload just cuts 10% and
// stays 5x5; the second drops to 3x5; the third and later to 3x3. Fewer, heavier-feeling
// sets keep the weight climbing after 5x5 runs out — the usual StrongLifts path.
const STRONGLIFTS_STAGES = [
  { afterDeloads: 2, sets: 3 },
  { afterDeloads: 3, sets: 3, reps: 3 },
];

// Core work targets — spec just says "10-15 min, progressive," so these are reasonable
// bodyweight/ab-work defaults: higher rep range than resistance work, same set count.
const CORE_REP_TARGET = { min: 12, max: 20 };
const CORE_DURATION_TARGET = { min: 30, max: 60 }; // seconds, for planks

// Daily checklist seed items. recurring:true resets fresh every day (meds/supplements);
// one-time items (added in-app) carry over unfinished and vanish for good once checked off.
const SUPPLEMENTS = [
  { id: "creatine", label: "Creatine (5g)", recurring: true },
  { id: "zyrtec", label: "Zyrtec", recurring: true },
];

// Daily step target — not in the original spec, added as general NEAT support for a cut.
// 8-10k/day is the standard range for boosting non-exercise activity without adding the
// recovery cost of more structured cardio, on top of the existing run/boulder/resistance days.
const STEP_TARGET = { min: 8000, max: 10000 };

// Status colors for the Nutrition macro rings on the Today tab — green/amber/red
// based on progress toward target rather than a fixed per-macro hue.
const MACRO_STATUS_COLORS = { good: "#3ecf8e", warn: "#e0a940", over: "#e0605a" };

// Item catalog: per-unit calories/protein/fat/carbs/fiber. Meal totals recompute live from qty * unit values.
const ITEM_CATALOG = {
  egg:               { label: "Egg (hard-cooked)",      cal: 70,  protein: 6,  fat: 5,   carbs: 0.5, fiber: 0 },
  rice_scoop:        { label: "Rice (scoop)",            cal: 220, protein: 4,  fat: 0,   carbs: 45,  fiber: 0.6 },
  watermelon_juice:  { label: "Watermelon juice",        cal: 120, protein: 1,  fat: 0,   carbs: 30,  fiber: 0 },
  fruit:             { label: "Fruit (piece)",           cal: 90,  protein: 1,  fat: 0,   carbs: 23,  fiber: 3 },
  espresso:          { label: "Espresso",                cal: 5,   protein: 1,  fat: 0,   carbs: 1,   fiber: 0 },
  whey_scoop:        { label: "Whey protein (scoop)",    cal: 120, protein: 24, fat: 2,   carbs: 3,   fiber: 0 },
  pb2_scoop:         { label: "PB2 powder (scoop)",      cal: 60,  protein: 6,  fat: 1.5, carbs: 5,   fiber: 2 },
  redbull_sf:        { label: "Sugar-free energy drink", cal: 10,  protein: 0,  fat: 0,   carbs: 2,   fiber: 0 },
  greens:            { label: "Greens",                  cal: 20,  protein: 2,  fat: 0,   carbs: 3,   fiber: 1 },
  tuna_spicy_scoop:  { label: "Spicy tuna (scoop)",       cal: 60,  protein: 5,  fat: 4,   carbs: 1,   fiber: 0 },
  tuna_raw_scoop:    { label: "Raw tuna (scoop)",         cal: 40,  protein: 10, fat: 0.5, carbs: 0,   fiber: 0 },
  boiled_egg:        { label: "Boiled egg (store)",       cal: 70,  protein: 6,  fat: 5,   carbs: 0.5, fiber: 0 },
  tofu_pack:         { label: "Tofu pack (store)",        cal: 80,  protein: 8,  fat: 4,   carbs: 2,   fiber: 1 },
  added_fat:         { label: "Added oil/sauce/dressing", cal: 90,  protein: 0,  fat: 10,  carbs: 2,   fiber: 0 },
  chicken_breast:    { label: "Chicken breast (cooked)",  cal: 165, protein: 31, fat: 3.6, carbs: 0,   fiber: 0 },
  greek_yogurt:      { label: "Greek yogurt (nonfat cup)", cal: 100, protein: 18, fat: 0,  carbs: 6,   fiber: 0 },
  oatmeal:           { label: "Oatmeal (1/2 cup dry)",    cal: 150, protein: 5,  fat: 3,   carbs: 27,  fiber: 4 },
  banana:            { label: "Banana",                   cal: 105, protein: 1.3, fat: 0.4, carbs: 27, fiber: 3 },
  almonds:           { label: "Almonds (1oz)",             cal: 164, protein: 6,  fat: 14,  carbs: 6,   fiber: 3.5 },
  peanut_butter:     { label: "Peanut butter (1 tbsp)",    cal: 95,  protein: 4,  fat: 8,   carbs: 3,   fiber: 1 },
  milk_2pct:         { label: "Milk, 2% (1 cup)",          cal: 122, protein: 8,  fat: 5,   carbs: 12,  fiber: 0 },
  white_bread:       { label: "White bread (1 slice)",     cal: 75,  protein: 2.5, fat: 1,  carbs: 13,  fiber: 0.6 },
  sweet_potato:      { label: "Sweet potato (medium)",     cal: 100, protein: 2,  fat: 0,   carbs: 24,  fiber: 4 },
  avocado_half:      { label: "Avocado (half)",            cal: 120, protein: 1.5, fat: 11, carbs: 6,   fiber: 5 },

  // --- Meats, poultry, fish ---
  chicken_thigh:     { label: "Chicken thigh (cooked)",       cal: 209, protein: 26,  fat: 11,  carbs: 0,    fiber: 0 },
  turkey_breast:     { label: "Turkey breast (cooked)",       cal: 135, protein: 30,  fat: 1,   carbs: 0,    fiber: 0 },
  ground_beef_80:    { label: "Ground beef 80/20 (cooked)",   cal: 254, protein: 25,  fat: 17,  carbs: 0,    fiber: 0 },
  ground_beef_93:    { label: "Ground beef 93/7 (cooked)",    cal: 173, protein: 25,  fat: 7,   carbs: 0,    fiber: 0 },
  pork_chop:         { label: "Pork chop (cooked)",           cal: 231, protein: 25,  fat: 14,  carbs: 0,    fiber: 0 },
  bacon_slice:       { label: "Bacon (1 slice)",              cal: 43,  protein: 3,   fat: 3.3, carbs: 0.1,  fiber: 0 },
  bacon_turkey:      { label: "Turkey bacon (1 slice)",       cal: 30,  protein: 2.5, fat: 2.3, carbs: 0.1,  fiber: 0 },
  salmon:            { label: "Salmon (cooked)",              cal: 208, protein: 22,  fat: 13,  carbs: 0,    fiber: 0 },
  shrimp:            { label: "Shrimp (cooked)",              cal: 99,  protein: 24,  fat: 0.3, carbs: 0.2,  fiber: 0 },
  tilapia:           { label: "Tilapia (cooked)",             cal: 128, protein: 26,  fat: 2.7, carbs: 0,    fiber: 0 },
  cod:               { label: "Cod (cooked)",                 cal: 105, protein: 23,  fat: 0.9, carbs: 0,    fiber: 0 },
  canned_tuna_water: { label: "Canned tuna in water (drained)", cal: 99, protein: 22, fat: 0.7, carbs: 0,    fiber: 0 },
  clams:             { label: "Clams, cooked (3 oz)",         cal: 126, protein: 22,  fat: 1.7, carbs: 4.4,  fiber: 0 },
  crab:              { label: "Crab meat, cooked (3 oz)",     cal: 87,  protein: 17,  fat: 1.5, carbs: 0,    fiber: 0 },
  lobster:           { label: "Lobster, cooked (3 oz)",       cal: 76,  protein: 16,  fat: 0.8, carbs: 0,    fiber: 0 },
  scallops:          { label: "Scallops, cooked (3 oz)",      cal: 94,  protein: 17.4,fat: 0.8, carbs: 4.5,  fiber: 0 },
  duck_breast:       { label: "Duck breast, cooked (3 oz)",   cal: 171, protein: 19,  fat: 9.5, carbs: 0,    fiber: 0 },
  lamb_chop:         { label: "Lamb chop, cooked (3 oz)",     cal: 250, protein: 21,  fat: 18,  carbs: 0,    fiber: 0 },
  venison:           { label: "Venison, cooked (3 oz)",       cal: 134, protein: 26,  fat: 2.7, carbs: 0,    fiber: 0 },
  beef_jerky:        { label: "Beef jerky (1 oz)",            cal: 116, protein: 9.4, fat: 7.3, carbs: 3.1,  fiber: 0.5 },
  deli_turkey:       { label: "Deli turkey (2 oz)",           cal: 60,  protein: 10,  fat: 1,   carbs: 2,    fiber: 0 },
  deli_ham:          { label: "Deli ham (2 oz)",              cal: 60,  protein: 10,  fat: 2,   carbs: 1,    fiber: 0 },
  deli_roast_beef:   { label: "Deli roast beef (2 oz)",       cal: 70,  protein: 12,  fat: 2,   carbs: 1,    fiber: 0 },
  bologna:           { label: "Bologna (1 slice)",            cal: 87,  protein: 3.3, fat: 8,   carbs: 0.6,  fiber: 0 },
  salami:            { label: "Salami (1 oz)",                cal: 100, protein: 6,   fat: 8.5, carbs: 0.5,  fiber: 0 },
  hot_dog:           { label: "Hot dog (beef)",               cal: 150, protein: 5,   fat: 13,  carbs: 2,    fiber: 0 },
  sausage_link:      { label: "Sausage link (pork)",          cal: 92,  protein: 5,   fat: 8,   carbs: 0.6,  fiber: 0 },
  sausage_patty:     { label: "Sausage patty (breakfast)",    cal: 100, protein: 5,   fat: 8.5, carbs: 0.6,  fiber: 0 },

  // --- Plant proteins ---
  tofu_firm:         { label: "Tofu, firm (1/2 cup)",         cal: 94,  protein: 10,  fat: 6,   carbs: 2,    fiber: 1 },
  tempeh:            { label: "Tempeh (1/2 cup)",             cal: 160, protein: 15,  fat: 9,   carbs: 8,    fiber: 5 },
  edamame:           { label: "Edamame (1/2 cup)",            cal: 95,  protein: 8,   fat: 4,   carbs: 8,    fiber: 4 },
  black_beans:       { label: "Black beans (1/2 cup)",        cal: 114, protein: 7.6, fat: 0.5, carbs: 20,   fiber: 7.5 },
  chickpeas:         { label: "Chickpeas (1/2 cup)",          cal: 134, protein: 7.3, fat: 2.1, carbs: 22.5, fiber: 6.2 },
  lentils:           { label: "Lentils (1/2 cup cooked)",     cal: 115, protein: 9,   fat: 0.4, carbs: 20,   fiber: 8 },
  kidney_beans:      { label: "Kidney beans (1/2 cup)",       cal: 112, protein: 7.7, fat: 0.4, carbs: 20,   fiber: 6.8 },
  bean_burrito:      { label: "Bean burrito",                 cal: 380, protein: 14,  fat: 10,  carbs: 58,   fiber: 10 },
  hummus:            { label: "Hummus (2 tbsp)",              cal: 70,  protein: 2,   fat: 5,   carbs: 6,    fiber: 2 },

  // --- Dairy & eggs ---
  milk_whole:        { label: "Milk, whole (1 cup)",          cal: 149, protein: 8,   fat: 8,   carbs: 12,   fiber: 0 },
  milk_skim:         { label: "Milk, skim (1 cup)",           cal: 83,  protein: 8,   fat: 0.2, carbs: 12,   fiber: 0 },
  almond_milk:       { label: "Almond milk, unsweetened (1 cup)", cal: 30, protein: 1, fat: 2.5, carbs: 1,   fiber: 0.5 },
  oat_milk:          { label: "Oat milk (1 cup)",             cal: 120, protein: 3,   fat: 5,   carbs: 16,   fiber: 2 },
  cheddar_cheese:    { label: "Cheddar cheese (1 oz)",        cal: 113, protein: 7,   fat: 9,   carbs: 0.4,  fiber: 0 },
  mozzarella:        { label: "Mozzarella (1 oz)",            cal: 85,  protein: 6,   fat: 6,   carbs: 1,    fiber: 0 },
  parmesan:          { label: "Parmesan (1 tbsp grated)",     cal: 22,  protein: 2,   fat: 1.5, carbs: 0.2,  fiber: 0 },
  string_cheese:     { label: "String cheese (1 stick)",      cal: 80,  protein: 7,   fat: 6,   carbs: 1,    fiber: 0 },
  cream_cheese:      { label: "Cream cheese (1 tbsp)",        cal: 51,  protein: 1,   fat: 5,   carbs: 0.8,  fiber: 0 },
  cottage_cheese:    { label: "Cottage cheese (1/2 cup)",     cal: 90,  protein: 12,  fat: 2.5, carbs: 5,    fiber: 0 },
  sour_cream:        { label: "Sour cream (2 tbsp)",          cal: 60,  protein: 1,   fat: 5,   carbs: 1,    fiber: 0 },
  butter:            { label: "Butter (1 tbsp)",              cal: 102, protein: 0.1, fat: 11.5,carbs: 0,    fiber: 0 },
  egg_white:         { label: "Egg white (1 large)",          cal: 17,  protein: 3.6, fat: 0.1, carbs: 0.2,  fiber: 0 },
  scrambled_eggs_2:  { label: "Scrambled eggs (2, w/ butter)",cal: 180, protein: 12,  fat: 14,  carbs: 2,    fiber: 0 },
  yogurt_flavored:   { label: "Yogurt, flavored (1 cup)",     cal: 232, protein: 10,  fat: 2.6, carbs: 43,   fiber: 0 },

  // --- Grains & starches ---
  brown_rice:        { label: "Brown rice (cooked, 1 cup)",   cal: 216, protein: 5,   fat: 1.8, carbs: 45,   fiber: 3.5 },
  quinoa:            { label: "Quinoa (cooked, 1 cup)",       cal: 222, protein: 8,   fat: 3.6, carbs: 39,   fiber: 5 },
  pasta:             { label: "Pasta (cooked, 1 cup)",        cal: 220, protein: 8,   fat: 1.3, carbs: 43,   fiber: 2.5 },
  couscous:          { label: "Couscous, cooked (1 cup)",     cal: 176, protein: 6,   fat: 0.3, carbs: 36.5, fiber: 2.2 },
  barley:            { label: "Barley, cooked (1 cup)",       cal: 193, protein: 3.5, fat: 0.7, carbs: 44,   fiber: 6 },
  whole_wheat_bread: { label: "Whole wheat bread (1 slice)",  cal: 80,  protein: 4,   fat: 1,   carbs: 14,   fiber: 2 },
  rye_bread:         { label: "Rye bread (1 slice)",          cal: 83,  protein: 2.7, fat: 1.1, carbs: 15.5, fiber: 1.9 },
  bagel:             { label: "Bagel, plain (1 medium)",      cal: 245, protein: 10,  fat: 1.5, carbs: 48,   fiber: 2 },
  tortilla_flour:    { label: "Flour tortilla (1 medium)",    cal: 140, protein: 4,   fat: 3.5, carbs: 24,   fiber: 1 },
  tortilla_corn:     { label: "Corn tortilla (1 small)",      cal: 52,  protein: 1.4, fat: 0.7, carbs: 10.7, fiber: 1.5 },
  pita_bread:        { label: "Pita bread (1 medium)",        cal: 165, protein: 5.5, fat: 0.7, carbs: 33,   fiber: 1.3 },
  naan:              { label: "Naan bread (1 piece)",         cal: 260, protein: 9,   fat: 5,   carbs: 45,   fiber: 2 },
  croissant:         { label: "Croissant (1 medium)",         cal: 231, protein: 5,   fat: 12,  carbs: 26,   fiber: 1.5 },
  english_muffin:    { label: "English muffin",               cal: 134, protein: 5,   fat: 1,   carbs: 26,   fiber: 1.5 },
  cereal_generic:    { label: "Cereal, generic (1 cup)",      cal: 120, protein: 2,   fat: 1,   carbs: 26,   fiber: 2 },
  bran_flakes:       { label: "Bran flakes (1 cup)",          cal: 127, protein: 4,   fat: 0.8, carbs: 31,   fiber: 5.5 },
  granola:           { label: "Granola (1/2 cup)",            cal: 300, protein: 7,   fat: 12,  carbs: 40,   fiber: 4 },
  oatmeal_packet:    { label: "Oatmeal, instant (1 packet)",  cal: 100, protein: 2.5, fat: 1.5, carbs: 19,   fiber: 3 },
  cream_of_wheat:    { label: "Cream of wheat, cooked (1 cup)", cal: 133, protein: 3.8, fat: 0.5, carbs: 28, fiber: 1.4 },
  pancake:           { label: "Pancake (1, 6in)",             cal: 90,  protein: 2.5, fat: 3,   carbs: 13,   fiber: 0.5 },
  waffle:            { label: "Waffle (1, frozen)",           cal: 100, protein: 2.5, fat: 3,   carbs: 16,   fiber: 0.7 },
  potato_baked:      { label: "Potato, baked (medium)",       cal: 161, protein: 4.3, fat: 0.2, carbs: 37,   fiber: 3.8 },
  mashed_potato:     { label: "Mashed potatoes (1 cup)",      cal: 237, protein: 4,   fat: 9,   carbs: 35,   fiber: 3 },
  french_fries:      { label: "French fries (medium, fast food)", cal: 365, protein: 4, fat: 17, carbs: 48, fiber: 4 },
  corn_kernels:      { label: "Corn (1/2 cup)",               cal: 66,  protein: 2.5, fat: 0.8, carbs: 15,   fiber: 1.8 },
  sweet_corn_ear:    { label: "Corn on the cob (1 ear)",      cal: 99,  protein: 3.5, fat: 1.5, carbs: 22,   fiber: 2.4 },
  crackers:          { label: "Crackers (5 saltines)",        cal: 65,  protein: 1.4, fat: 1.7, carbs: 11,   fiber: 0.5 },

  // --- Fruits ---
  apple:             { label: "Apple (medium)",               cal: 95,  protein: 0.5, fat: 0.3, carbs: 25,   fiber: 4.4 },
  orange:            { label: "Orange (medium)",              cal: 62,  protein: 1.2, fat: 0.2, carbs: 15.4, fiber: 3.1 },
  grapes:            { label: "Grapes (1 cup)",               cal: 104, protein: 1.1, fat: 0.2, carbs: 27,   fiber: 1.4 },
  strawberries:      { label: "Strawberries (1 cup)",         cal: 49,  protein: 1,   fat: 0.5, carbs: 11.7, fiber: 3 },
  blueberries:       { label: "Blueberries (1 cup)",          cal: 84,  protein: 1.1, fat: 0.5, carbs: 21,   fiber: 3.6 },
  blackberries:      { label: "Blackberries (1 cup)",         cal: 62,  protein: 2,   fat: 0.7, carbs: 14,   fiber: 7.6 },
  raspberries:       { label: "Raspberries (1 cup)",          cal: 64,  protein: 1.5, fat: 0.8, carbs: 14.7, fiber: 8 },
  mango:             { label: "Mango (1 cup)",                cal: 99,  protein: 1.4, fat: 0.6, carbs: 25,   fiber: 2.6 },
  pineapple:         { label: "Pineapple (1 cup)",            cal: 82,  protein: 0.9, fat: 0.2, carbs: 21.6, fiber: 2.3 },
  watermelon_cup:    { label: "Watermelon (1 cup diced)",     cal: 46,  protein: 0.9, fat: 0.2, carbs: 11.5, fiber: 0.6 },
  cantaloupe:        { label: "Cantaloupe (1 cup)",           cal: 54,  protein: 1.3, fat: 0.3, carbs: 13,   fiber: 1.4 },
  papaya:            { label: "Papaya (1 cup)",               cal: 62,  protein: 0.7, fat: 0.4, carbs: 16,   fiber: 2.5 },
  peach:             { label: "Peach (medium)",               cal: 58,  protein: 1.4, fat: 0.4, carbs: 14,   fiber: 2.2 },
  pear:              { label: "Pear (medium)",                cal: 101, protein: 0.6, fat: 0.2, carbs: 27,   fiber: 5.5 },
  plum:              { label: "Plum (medium)",                cal: 30,  protein: 0.5, fat: 0.2, carbs: 7.5,  fiber: 0.9 },
  kiwi:              { label: "Kiwi (1 medium)",              cal: 42,  protein: 0.8, fat: 0.4, carbs: 10,   fiber: 2.1 },
  guava:             { label: "Guava (1 medium)",             cal: 37,  protein: 1.4, fat: 0.5, carbs: 7.9,  fiber: 3 },
  passion_fruit:     { label: "Passion fruit (1 piece)",      cal: 18,  protein: 0.4, fat: 0.1, carbs: 4.2,  fiber: 1.9 },
  cherries:          { label: "Cherries (1 cup)",             cal: 87,  protein: 1.5, fat: 0.3, carbs: 22,   fiber: 2.9 },
  grapefruit:        { label: "Grapefruit (half)",            cal: 52,  protein: 1,   fat: 0.2, carbs: 13,   fiber: 2 },
  raisins:           { label: "Raisins (1/4 cup)",            cal: 123, protein: 1.3, fat: 0.2, carbs: 33,   fiber: 1.6 },
  dates:             { label: "Dates, medjool (2)",           cal: 133, protein: 0.9, fat: 0.1, carbs: 36,   fiber: 3.2 },

  // --- Vegetables ---
  broccoli:          { label: "Broccoli (1 cup cooked)",      cal: 55,  protein: 3.7, fat: 0.6, carbs: 11,   fiber: 5.1 },
  spinach_raw:       { label: "Spinach, raw (2 cups)",        cal: 14,  protein: 1.7, fat: 0.2, carbs: 2.2,  fiber: 1.3 },
  spinach_cooked:    { label: "Spinach, cooked (1 cup)",      cal: 41,  protein: 5.3, fat: 0.5, carbs: 6.8,  fiber: 4.3 },
  kale:              { label: "Kale, raw (1 cup)",            cal: 33,  protein: 2.9, fat: 0.6, carbs: 6,    fiber: 1.3 },
  carrots:           { label: "Carrots (1 cup)",              cal: 52,  protein: 1.2, fat: 0.3, carbs: 12,   fiber: 3.6 },
  tomato:            { label: "Tomato (medium)",              cal: 22,  protein: 1.1, fat: 0.2, carbs: 4.8,  fiber: 1.5 },
  cucumber:          { label: "Cucumber (1 cup sliced)",      cal: 16,  protein: 0.7, fat: 0.1, carbs: 3.8,  fiber: 0.5 },
  bell_pepper:       { label: "Bell pepper (1 cup)",          cal: 30,  protein: 1,   fat: 0.3, carbs: 7,    fiber: 2.5 },
  onion:             { label: "Onion (1/2 cup chopped)",      cal: 32,  protein: 0.9, fat: 0.1, carbs: 7.5,  fiber: 1.4 },
  green_beans:       { label: "Green beans (1 cup)",          cal: 31,  protein: 1.8, fat: 0.1, carbs: 7,    fiber: 3.4 },
  asparagus:         { label: "Asparagus (1 cup)",            cal: 27,  protein: 3,   fat: 0.2, carbs: 5.2,  fiber: 2.8 },
  zucchini:          { label: "Zucchini (1 cup)",             cal: 20,  protein: 1.5, fat: 0.4, carbs: 4,    fiber: 1.3 },
  mushrooms:         { label: "Mushrooms (1 cup)",            cal: 15,  protein: 2.2, fat: 0.2, carbs: 2.3,  fiber: 0.7 },
  cauliflower:       { label: "Cauliflower (1 cup)",          cal: 27,  protein: 2,   fat: 0.3, carbs: 5.3,  fiber: 2.5 },
  brussels_sprouts:  { label: "Brussels sprouts (1 cup)",     cal: 38,  protein: 3,   fat: 0.3, carbs: 8,    fiber: 3.3 },
  lettuce:           { label: "Lettuce (2 cups)",             cal: 10,  protein: 0.9, fat: 0.1, carbs: 1.9,  fiber: 1 },
  celery:            { label: "Celery (1 cup)",               cal: 16,  protein: 0.7, fat: 0.2, carbs: 3,    fiber: 1.6 },
  beets:             { label: "Beets, cooked (1 cup)",        cal: 58,  protein: 2.2, fat: 0.2, carbs: 13,   fiber: 3.8 },
  squash_butternut:  { label: "Butternut squash (1 cup)",     cal: 82,  protein: 1.8, fat: 0.2, carbs: 22,   fiber: 6.6 },
  eggplant:          { label: "Eggplant, cooked (1 cup)",     cal: 35,  protein: 0.8, fat: 0.2, carbs: 8.6,  fiber: 2.5 },

  // --- Nuts & seeds ---
  walnuts:           { label: "Walnuts (1 oz)",               cal: 185, protein: 4.3, fat: 18.5, carbs: 3.9, fiber: 1.9 },
  cashews:           { label: "Cashews (1 oz)",               cal: 157, protein: 5.2, fat: 12.4, carbs: 8.6, fiber: 0.9 },
  pistachios:        { label: "Pistachios (1 oz)",            cal: 159, protein: 5.7, fat: 12.9, carbs: 7.7, fiber: 2.9 },
  peanuts:           { label: "Peanuts (1 oz)",               cal: 161, protein: 7.3, fat: 14,  carbs: 4.6,  fiber: 2.4 },
  chia_seeds:        { label: "Chia seeds (1 tbsp)",          cal: 58,  protein: 2,   fat: 3.7, carbs: 5,    fiber: 4.1 },
  flax_seeds:        { label: "Flax seeds, ground (1 tbsp)",  cal: 37,  protein: 1.3, fat: 3,   carbs: 2,    fiber: 1.9 },
  trail_mix:         { label: "Trail mix (1/4 cup)",          cal: 173, protein: 5,   fat: 11,  carbs: 17,   fiber: 2.5 },

  // --- Snacks ---
  protein_bar:       { label: "Protein bar (generic)",        cal: 200, protein: 20,  fat: 7,   carbs: 22,   fiber: 3 },
  granola_bar:       { label: "Granola bar (1 bar)",          cal: 120, protein: 2,   fat: 4,   carbs: 20,   fiber: 1.5 },
  potato_chips:      { label: "Potato chips (1 oz)",          cal: 152, protein: 2,   fat: 10,  carbs: 15,   fiber: 1 },
  tortilla_chips:    { label: "Tortilla chips (1 oz)",        cal: 140, protein: 2,   fat: 7,   carbs: 18,   fiber: 1.5 },
  popcorn:           { label: "Popcorn, air-popped (3 cups)", cal: 93,  protein: 3,   fat: 1,   carbs: 19,   fiber: 3.5 },
  pretzels:          { label: "Pretzels (1 oz)",              cal: 108, protein: 2.6, fat: 0.8, carbs: 23,   fiber: 0.9 },
  rice_cake:         { label: "Rice cake (1)",                cal: 35,  protein: 0.7, fat: 0.3, carbs: 7.3,  fiber: 0.4 },
  casein_scoop:      { label: "Casein protein (scoop)",       cal: 120, protein: 24,  fat: 1,   carbs: 3,    fiber: 0 },
  protein_shake_rtd: { label: "Protein shake, ready-to-drink (bottle)", cal: 160, protein: 30, fat: 2.5, carbs: 5, fiber: 1 },

  // --- Desserts & baked goods ---
  chocolate_chip_cookie: { label: "Chocolate chip cookie (1 medium)", cal: 160, protein: 1.6, fat: 8, carbs: 20, fiber: 0.6 },
  brownie:           { label: "Brownie (1 square)",           cal: 240, protein: 3,   fat: 10,  carbs: 36,   fiber: 1.5 },
  donut_glazed:      { label: "Donut, glazed",                cal: 260, protein: 3,   fat: 14,  carbs: 31,   fiber: 0.7 },
  muffin_blueberry:  { label: "Blueberry muffin",             cal: 340, protein: 5,   fat: 13,  carbs: 51,   fiber: 1.5 },
  ice_cream_scoop:   { label: "Ice cream, vanilla (1/2 cup)", cal: 137, protein: 2.3, fat: 7.3, carbs: 16,   fiber: 0.5 },
  dark_chocolate:    { label: "Dark chocolate (1 oz)",        cal: 170, protein: 2.2, fat: 12,  carbs: 13,   fiber: 3.1 },
  milk_chocolate:    { label: "Milk chocolate (1 oz)",        cal: 152, protein: 2.1, fat: 8.5, carbs: 17,   fiber: 0.9 },

  // --- Beverages ---
  orange_juice:      { label: "Orange juice (1 cup)",         cal: 112, protein: 1.7, fat: 0.5, carbs: 26,   fiber: 0.5 },
  apple_juice:       { label: "Apple juice (1 cup)",          cal: 114, protein: 0.2, fat: 0.3, carbs: 28,   fiber: 0.2 },
  soda_regular:      { label: "Soda, regular (12 oz can)",    cal: 140, protein: 0,   fat: 0,   carbs: 39,   fiber: 0 },
  beer:              { label: "Beer, regular (12 oz)",        cal: 153, protein: 1.6, fat: 0,   carbs: 13,   fiber: 0 },
  wine_glass:        { label: "Wine, red or white (5 oz)",    cal: 125, protein: 0.1, fat: 0,   carbs: 4,    fiber: 0 },
  latte:             { label: "Latte, whole milk (12 oz)",    cal: 150, protein: 8,   fat: 8,   carbs: 12,   fiber: 0 },
  cappuccino:        { label: "Cappuccino, whole milk (12 oz)", cal: 110, protein: 6, fat: 6,   carbs: 9,    fiber: 0 },
  sports_drink:      { label: "Sports drink (20 oz)",         cal: 130, protein: 0,   fat: 0,   carbs: 34,   fiber: 0 },

  // --- Condiments & sauces ---
  ketchup:           { label: "Ketchup (1 tbsp)",             cal: 19,  protein: 0.2, fat: 0,   carbs: 4.7,  fiber: 0.1 },
  mayo:              { label: "Mayonnaise (1 tbsp)",          cal: 94,  protein: 0.1, fat: 10.3,carbs: 0.1,  fiber: 0 },
  mustard:           { label: "Mustard (1 tbsp)",             cal: 9,   protein: 0.6, fat: 0.5, carbs: 0.9,  fiber: 0.3 },
  soy_sauce:         { label: "Soy sauce (1 tbsp)",           cal: 8,   protein: 1.3, fat: 0,   carbs: 0.8,  fiber: 0.1 },
  honey:             { label: "Honey (1 tbsp)",               cal: 64,  protein: 0.1, fat: 0,   carbs: 17,   fiber: 0 },
  maple_syrup:       { label: "Maple syrup (1 tbsp)",         cal: 52,  protein: 0,   fat: 0,   carbs: 13,   fiber: 0 },
  olive_oil:         { label: "Olive oil (1 tbsp)",           cal: 119, protein: 0,   fat: 13.5,carbs: 0,    fiber: 0 },
  ranch_dressing:    { label: "Ranch dressing (2 tbsp)",      cal: 146, protein: 0.3, fat: 16,  carbs: 1.5,  fiber: 0 },
  salsa:             { label: "Salsa (2 tbsp)",               cal: 10,  protein: 0.4, fat: 0.1, carbs: 2.1,  fiber: 0.5 },
  bbq_sauce:         { label: "BBQ sauce (2 tbsp)",           cal: 60,  protein: 0.3, fat: 0.2, carbs: 15,   fiber: 0.2 },
  teriyaki_sauce:    { label: "Teriyaki sauce (2 tbsp)",      cal: 30,  protein: 1,   fat: 0,   carbs: 6,    fiber: 0 },
  hot_sauce:         { label: "Hot sauce (1 tsp)",            cal: 1,   protein: 0.1, fat: 0,   carbs: 0.2,  fiber: 0 },
  balsamic_vinegar:  { label: "Balsamic vinegar (1 tbsp)",    cal: 14,  protein: 0.1, fat: 0,   carbs: 2.7,  fiber: 0 },

  // --- Fast food & prepared meals ---
  cheeseburger:      { label: "Cheeseburger, fast food",      cal: 300, protein: 15,  fat: 14,  carbs: 30,   fiber: 1.5 },
  pizza_slice:       { label: "Pizza, cheese (1 slice)",      cal: 285, protein: 12,  fat: 10,  carbs: 36,   fiber: 2.5 },
  chicken_nuggets_6: { label: "Chicken nuggets (6 pc)",       cal: 280, protein: 14,  fat: 18,  carbs: 16,   fiber: 1 },
  burrito_chicken:   { label: "Chicken burrito (fast casual)", cal: 550, protein: 30, fat: 20,  carbs: 65,   fiber: 8 },
  taco:              { label: "Taco, beef (hard shell)",      cal: 170, protein: 8,   fat: 10,  carbs: 13,   fiber: 2 },
  sushi_roll_california: { label: "California roll (8 pc)",  cal: 255, protein: 9,   fat: 7,   carbs: 38,   fiber: 3 },
  fried_rice:        { label: "Fried rice (1 cup)",           cal: 333, protein: 8,   fat: 12,  carbs: 48,   fiber: 2 },
  pad_thai:          { label: "Pad Thai (1 cup)",             cal: 350, protein: 15,  fat: 14,  carbs: 42,   fiber: 2 },
  ramen_bowl:        { label: "Ramen (1 bowl)",               cal: 450, protein: 18,  fat: 15,  carbs: 60,   fiber: 3 },
  caesar_salad:      { label: "Caesar salad (with dressing, no chicken)", cal: 180, protein: 4, fat: 15, carbs: 8, fiber: 2 },
  grilled_chicken_salad: { label: "Grilled chicken salad (no dressing)", cal: 220, protein: 30, fat: 6, carbs: 10, fiber: 3 },
  chicken_caesar_wrap: { label: "Chicken caesar wrap",        cal: 500, protein: 30,  fat: 24,  carbs: 40,   fiber: 3 },
  turkey_sandwich:   { label: "Turkey sandwich (deli, wheat bread)", cal: 320, protein: 22, fat: 6, carbs: 42, fiber: 4 },
  pb_sandwich:       { label: "Peanut butter sandwich",       cal: 350, protein: 12,  fat: 16,  carbs: 42,   fiber: 3 },
};

// Planned quantities per meal (item id -> planned qty). Days start with these items at 0
// (nothing pre-logged) — the planned qty is shown as a target and can be applied in one tap
// via "Log as planned", or built up manually with the steppers.
const MEAL_TEMPLATES = {
  breakfast: { egg: 3, rice_scoop: 1, watermelon_juice: 1, fruit: 1, espresso: 2 },
  lunch: { whey_scoop: 3, pb2_scoop: 1, fruit: 1, redbull_sf: 1 },
  dinner: { egg: 2, rice_scoop: 1, greens: 1, tuna_spicy_scoop: 2, tuna_raw_scoop: 2 },
  extra: {},
};

// Weekly training split. JS Date.getDay(): 0=Sun..6=Sat.
const WEEKLY_SCHEDULE = {
  0: null,          // Sunday — make-up / manual day
  1: "resistance",  // Monday
  2: "run",         // Tuesday (+ core)
  3: "boulder",     // Wednesday
  4: "resistance",  // Thursday
  5: "run",         // Friday (+ core)
  6: "boulder",     // Saturday
};

// Movement-pattern category per exercise — used to suggest a same-category alternative
// when swapping an exercise out of a day's workout (e.g. no cable machine today).
const EXERCISE_CATEGORIES = {
  "Goblet Squat": "squat",
  "Front Squat": "squat",
  "Bulgarian Split Squat": "squat",
  "Leg Press": "squat",
  "Hack Squat": "squat",
  "Romanian Deadlift (Dumbbell)": "hinge",
  "Conventional Deadlift": "hinge",
  "Kettlebell Swing": "hinge",
  "Good Morning": "hinge",
  "Hip Thrust": "hinge",
  "Dumbbell Bench / Floor Press": "push",
  "Push-Up": "push",
  "Overhead Press (Dumbbell)": "push",
  "Incline Dumbbell Press": "push",
  "Dip": "push",
  "Cable Chest Fly": "push",
  "Dumbbell Row": "pull",
  "Pull-Up": "pull",
  "Chin-Up": "pull",
  "Lat Pulldown": "pull",
  "Seated Cable Row": "pull",
  "Face Pull": "pull",
  "Inverted Row": "pull",
  "Walking Lunge": "lunge",
  "Reverse Lunge": "lunge",
  "Step-Up": "lunge",
  "Band External Rotation": "shoulder",
  "Lateral Raise": "shoulder",
  "Cable Y-Raise": "shoulder",
  "Bicep Curl (Dumbbell)": "arms",
  "Hammer Curl": "arms",
  "Tricep Pushdown": "arms",
  "Overhead Tricep Extension": "arms",
  "Calf Raise": "legs",
};

const RESISTANCE_EXERCISES = Object.keys(EXERCISE_CATEGORIES);

// Outcome tag for each logged climb (Volume/Mileage's grade-tally log) — tap a logged
// entry to cycle through these in order.
const CLIMB_OUTCOMES = ["Send", "Flash", "Attempt"];

// Boulder session modes — matches the standard power/limit vs volume vs power-endurance
// training split so session type is tracked alongside minutes and the climb log.
const BOULDER_SESSION_TYPES = ["Power/Limit", "Volume/Mileage", "Power-Endurance"];

// Periodization cycle keyed to actual climbing SESSION COUNT rather than calendar weeks —
// deliberately, since climbing days can't be scheduled far in advance for everyone. The
// phase advances only when a session is actually logged, so an irregular week (or month)
// just doesn't move the cycle forward instead of falling "behind" or needing to be reset.
// sessionType null (Deload) has no forced type — the least-done-in-4-weeks balancer takes
// over as a tiebreaker for what to climb that day.
const CLIMBING_PHASE_PLAN = [
  { phase: "Base", sessions: 4, sessionType: "Volume/Mileage",
    note: "Volume and movement — lots of moderate climbs, build the base back up." },
  { phase: "Strength", sessions: 3, sessionType: "Power/Limit",
    note: "Fewer, harder attempts — full rest between tries, quality over quantity." },
  { phase: "Power-Endurance", sessions: 2, sessionType: "Power-Endurance",
    note: "Strings of hard moves back to back — sustaining power, not just raw strength." },
  { phase: "Deload", sessions: 1, sessionType: null,
    note: "Lighter session — easy volume, enjoy the movement, let the tank refill." },
];
const CLIMBING_CYCLE_LENGTH = CLIMBING_PHASE_PLAN.reduce((sum, p) => sum + p.sessions, 0);

// Grid trackers for the two structured session types (Volume/Mileage just uses the plain
// climb log already built). restTrigger "cell" = rest after every marked box (Power/Limit —
// full recovery needed between every near-limit attempt); "row" = rest only once a whole row
// is filled (Power-Endurance/4x4s — minimal rest within a round, real rest between rounds).
const BOULDER_GRID_CONFIG = {
  "Power/Limit": { rows: 8, cols: 5, restSeconds: 240, restTrigger: "cell", rowLabel: "Problem" },
  "Power-Endurance": { rows: 3, cols: 4, restSeconds: 240, restTrigger: "row", rowLabel: "Round" },
};

// Standard progressive climbing warm-up: general mobility, then a "4 up 4 down" style
// easy-to-moderate pyramid. restAfter is the rest (seconds) to take once that step is
// checked off, before starting the next one — 0 means move straight on (or that's the last step).
const CLIMBING_WARMUP_STEPS = [
  { label: "Light cardio — jog in place, jumping jacks, easy bike (~5 min)", restAfter: 0 },
  { label: "Dynamic mobility — arm circles, shoulder rolls, wrist circles, hip openers/lunges (~3 min)", restAfter: 0 },
  { label: "Easy hangs — 3-4× 10s hangs on a jug/big edge to wake up fingers", restAfter: 60 },
  { label: "3-4 easy problems (VB-V0)", restAfter: 120 },
  { label: "2 problems (V1)", restAfter: 120 },
  { label: "2 problems (V2)", restAfter: 150 },
  { label: "1 problem (V3, or one grade below today's target)", restAfter: 0 },
];

// Written for a full 1.5-2hr session, not just the core protocol — warm-up plus enough
// rounds/volume to actually fill that time (the long rests in Power/Limit and Power-Endurance
// do most of that work; Volume/Mileage fills it with total problem count instead).
const BOULDER_SESSION_GUIDANCE = {
  "Power/Limit": "Warm up 15-20 min, then work 6-8 problems at or just below your limit — 3-5 attempts each, full rest (3-5 min) between attempts and between problems. The long rests are what fill the 1.5-2hr session; quality over quantity, not pump.",
  "Volume/Mileage": "Warm up 10-15 min, then climb continuously well below your limit for the rest of the session — aim for 30-50+ problems total, resting only long enough to catch your breath (~1 min) between climbs. This is about total mileage and movement quality, not max effort.",
  "Power-Endurance": "Warm up 15-20 min, then run 2-3 full 4x4 circuits: 4 problems ~3 grades below your limit, each climbed 4x back-to-back with minimal rest, then ~4 min rest before the next round. Use a different set of 4 problems per circuit, with ~8-10 min rest between circuits. Favor steep, pumpy problems — avoid rest jugs.",
};

// Core work, paired with run days. Each has its own input type since they're logged differently:
// reps = bodyweight sets x reps, duration = timed hold (seconds), weighted-reps = weight + reps.
const CORE_EXERCISES = [
  { name: "Leg Raise (hanging or lying)", type: "reps" },
  { name: "Plank (timed)", type: "duration" },
  { name: "Weighted Dumbbell Twist", type: "weighted-reps" },
];

// Named hangboard protocols — load their config into the shared timer, all fields
// stay adjustable afterward. sets/reps/work/rest/restBetweenSets are all in seconds
// except sets/reps (counts).
const HANGBOARD_PRESETS = [
  { name: "Max Hangs", description: "Heavy near-max hangs, long rest — builds max finger strength.", sets: 4, reps: 1, work: 10, rest: 5, restBetweenSets: 180 },
  { name: "Repeaters (7:3)", description: "Classic 7s on / 3s off endurance protocol.", sets: 4, reps: 6, work: 7, rest: 3, restBetweenSets: 180 },
  { name: "Density Hangs", description: "Longer submaximal hangs for aerobic capacity.", sets: 3, reps: 6, work: 20, rest: 10, restBetweenSets: 120 },
];

// Which muscles an exercise trains, for "sets per muscle this week": 1 = the main target,
// 0.5 = a solid secondary. Names cover the block, its swaps, the add-ons and StrongLifts.
const MUSCLE_GROUPS = ["Chest", "Back", "Shoulders", "Biceps", "Triceps", "Quads", "Hamstrings", "Glutes", "Calves", "Abs"];
const EXERCISE_MUSCLES = (() => {
  const m = {};
  const set = (names, muscles) => names.forEach(n => { m[n] = muscles; });
  set(["Squat", "Front Squat", "Goblet Squat", "Leg Press", "Bulgarian Split Squat"], { Quads: 1, Glutes: 1 });
  set(["Bench Press", "Dumbbell Bench Press", "Machine Chest Press", "Weighted Push-Up", "Bench Press (light)"], { Chest: 1, Triceps: 0.5, Shoulders: 0.5 });
  set(["Incline Dumbbell Press", "Incline Barbell Press", "Incline Machine Press"], { Chest: 1, Shoulders: 0.5, Triceps: 0.5 });
  set(["Low-to-High Cable Fly", "Cable Fly (High to Low)", "Incline Dumbbell Fly"], { Chest: 1 });
  set(["Lateral Raise", "Cable Lateral Raise", "Machine Lateral Raise", "Face Pull", "Reverse Dumbbell Fly", "Reverse Pec Deck", "Band External Rotation"], { Shoulders: 1 });
  set(["Overhead Press", "Seated Dumbbell Shoulder Press", "Machine Shoulder Press"], { Shoulders: 1, Triceps: 0.5 });
  set(["Overhead Cable Triceps Extension", "Overhead Dumbbell Triceps Extension", "Skull Crusher (EZ Bar)", "Tricep Pushdown", "Tricep Kickback (Dumbbell)"], { Triceps: 1 });
  set(["Close-Grip Bench Press", "Weighted Dip", "Close-Grip Dumbbell Press"], { Triceps: 1, Chest: 0.5 });
  set(["Weighted Pull-Up", "Pull-Up", "Chin-Up", "Lat Pulldown", "Underhand Lat Pulldown", "Kneeling Cable Pulldown", "Single-Arm Cable Pulldown", "One-Arm Dumbbell Row", "Seated Cable Row", "Chest-Supported Machine Row", "Barbell Row"], { Back: 1, Biceps: 0.5 });
  set(["Straight-Arm Pulldown", "Dumbbell Shrug"], { Back: 1 });
  set(["EZ-Bar Curl", "Dumbbell Curl", "Cable Curl", "Hammer Curl", "Cable Rope Hammer Curl", "Incline Dumbbell Curl", "Bayesian Cable Curl", "Concentration Curl", "Bicep Curl (Dumbbell)"], { Biceps: 1 });
  set(["Romanian Deadlift", "Dumbbell Romanian Deadlift"], { Hamstrings: 1, Glutes: 1 });
  set(["Deadlift"], { Hamstrings: 0.5, Glutes: 1, Back: 0.5 });
  set(["Seated Cable Leg Curl", "Machine Leg Curl", "Lying Dumbbell Leg Curl"], { Hamstrings: 1 });
  set(["Back Extension"], { Glutes: 1, Hamstrings: 0.5 });
  set(["Standing Calf Raise (Dumbbell)"], { Calves: 1 });
  set(["Hanging Leg Raise", "Lying Leg Raise", "Cable Crunch", "Plank", "Barbell Rollout (Knees)", "Pallof Press"], { Abs: 1 });
  return m;
})();

// "Log other activity" — a workout outside the plan (a work group session, a hike, a pickup game).
// Effort sets the calorie estimate (MET) for its minutes; a run inside it uses its own pace.
const ACTIVITY_MET = { easy: 3.5, moderate: 5, hard: 8 };
const ACTIVITY_EXERCISE_SUGGESTIONS = ["Push-Up", "Plank", "Sit-Up", "Crunch", "Air Squat", "Lunge", "Burpee", "Pull-Up", "Dip", "Mountain Climber", "Flutter Kicks", "Jumping Jack", "Bear Crawl", "Wall Sit"];
Object.assign(EXERCISE_MUSCLES, {
  "Push-Up": { Chest: 1, Triceps: 0.5, Shoulders: 0.5 },
  "Dip": { Triceps: 1, Chest: 0.5 },
  "Sit-Up": { Abs: 1 }, "Crunch": { Abs: 1 }, "Flutter Kicks": { Abs: 1 }, "Mountain Climber": { Abs: 1 },
  "Air Squat": { Quads: 1, Glutes: 1 }, "Lunge": { Quads: 1, Glutes: 1 }, "Wall Sit": { Quads: 1 },
});
