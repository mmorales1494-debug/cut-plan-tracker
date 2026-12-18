// Ledge — all app logic. Vanilla JS, no build step.
// STORAGE_KEY/PHOTO_DB are intentionally left as their original "cutPlan..." values (the
// app's earlier name) rather than renamed to match — changing them would orphan all
// existing localStorage/IndexedDB data for anyone who already has the app installed.
const STORAGE_KEY = "cutPlanState";
const PHOTO_DB = "cutPlanPhotos";
const PHOTO_STORE = "photos";

let state = loadState();
let currentTab = "today";
let tabBeforeSettings = "today"; // quick tab to return to when leaving Settings
let viewDate = formatDateKey(new Date());
document.documentElement.setAttribute("data-theme", state.theme);

// ---------- persistence ----------

function defaultRoutine() {
  return {
    id: "routine_1",
    name: "Full Body",
    active: true,
    exercises: RESISTANCE_EXERCISES.map(name => ({ name, barbell: false })),
    setTarget: { ...SET_TARGET },
    repTarget: { ...REP_TARGET },
    weightStepKg: WEIGHT_STEP_KG,
    restSeconds: DEFAULT_REST_SECONDS,
  };
}

// A routine that runs the real StrongLifts protocol. setTarget/repTarget/weightStepKg are
// still filled in so anything that reads a routine generically (tonnage, or the normal
// rep-range renderer for an accessory lift added to an A/B day) has sane values — the
// program's actual targets live per-exercise in scheme/increment.
function strongLiftsRoutine(letter) {
  return {
    id: "routine_sl_" + letter.toLowerCase() + "_" + Date.now(),
    name: "StrongLifts " + letter,
    program: STRONGLIFTS_PROGRAM,
    slLetter: letter,
    active: true,
    exercises: JSON.parse(JSON.stringify(STRONGLIFTS_TEMPLATE[letter])),
    setTarget: { min: 5, max: 5 },
    repTarget: { min: 5, max: 5 },
    weightStepKg: 2.5,
    restSeconds: STRONGLIFTS_REST.clean,
  };
}

function accessoryDayRoutine() {
  return {
    id: "routine_accessory_" + Date.now(),
    name: ACCESSORY_DAY_NAME,
    accessoryDay: true,
    active: true,
    exercises: JSON.parse(JSON.stringify(ACCESSORY_DAY_TEMPLATE)),
    setTarget: { min: 3, max: 3 },
    repTarget: { min: 8, max: 12 },
    weightStepKg: WEIGHT_STEP_KG,
    restSeconds: ACCESSORY_REST_SECONDS,
  };
}

function isAccessoryDay(routine) {
  return !!routine && !!routine.accessoryDay;
}

function blockRoutine(dayDef) {
  return {
    id: "routine_block_" + dayDef.key + "_" + Date.now(),
    name: dayDef.name,
    short: dayDef.short,
    program: BLOCK_PROGRAM,
    blockKey: dayDef.key,
    cardio: !!dayDef.cardio,
    active: true,
    warmup: dayDef.warmup.slice(),
    exercises: JSON.parse(JSON.stringify(dayDef.exercises)).map(e => ({ ...e, barbell: e.kind === "barbell" })),
    setTarget: { min: 3, max: 4 },
    repTarget: { min: 8, max: 12 },
    weightStepKg: WEIGHT_STEP_KG,
    restSeconds: ACCESSORY_REST_SECONDS,
  };
}

function isBlock(routine) {
  return !!routine && routine.program === BLOCK_PROGRAM;
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (!parsed.customItems) parsed.customItems = {};
      if (!parsed.weeklySchedule) parsed.weeklySchedule = { ...WEEKLY_SCHEDULE };
      if (!parsed.mealTemplates) parsed.mealTemplates = JSON.parse(JSON.stringify(MEAL_TEMPLATES));
      if (!parsed.weightUnit) parsed.weightUnit = "kg";
      if (!parsed.routines || !parsed.routines.length) parsed.routines = [defaultRoutine()];
      parsed.routines.forEach(r => { if (r.active === undefined) r.active = true; });
      // backward compat: routine exercises used to be plain name strings, now {name, barbell}
      parsed.routines.forEach(r => {
        r.exercises = r.exercises.map(ex => typeof ex === "string" ? { name: ex, barbell: false } : ex);
      });
      if (!parsed.routines.some(r => r.active)) parsed.routines[0].active = true;
      parsed.routines.forEach(r => { if (r.restSeconds === undefined) r.restSeconds = DEFAULT_REST_SECONDS; });
      // The first StrongLifts preset was only a naming convention — a routine called
      // "StrongLifts A"/"B" with a 5-5 rep range, no linear progression, no deload, and a
      // 5x5 deadlift. Upgrade those in place to the real program. Lift names are unchanged,
      // and progression is derived from the logged sets, so existing history carries over.
      parsed.routines.forEach(r => {
        const letter = r.name === "StrongLifts A" ? "A" : r.name === "StrongLifts B" ? "B" : null;
        if (!letter || r.program) return;
        const template = JSON.parse(JSON.stringify(STRONGLIFTS_TEMPLATE[letter]));
        const extras = r.exercises.filter(e => !template.some(t => t.name === e.name));
        r.program = STRONGLIFTS_PROGRAM;
        r.slLetter = letter;
        r.restSeconds = STRONGLIFTS_REST.clean;
        r.exercises = template.concat(extras);
      });
      // Layout v2 added pull-ups, curls and an optional light bench to the A/B templates.
      // Rebuild each program routine in template order, keeping any lift you already had
      // (and its edited sets/reps/increment) and anything extra you added at the end.
      if ((parsed.slLayoutVersion || 1) < 2) {
        parsed.routines.forEach(r => {
          if (r.program !== STRONGLIFTS_PROGRAM) return;
          const letter = r.slLetter || (r.exercises.some(e => e.name === "Overhead Press" || e.name === "Deadlift") ? "B" : "A");
          r.slLetter = letter;
          const template = JSON.parse(JSON.stringify(STRONGLIFTS_TEMPLATE[letter]));
          const kept = template.map(t => {
            const mine = r.exercises.find(e => e.name === t.name);
            return mine ? Object.assign(t, mine) : t;
          });
          const extras = r.exercises.filter(e => !template.some(t => t.name === e.name));
          r.exercises = kept.concat(extras);
        });
        parsed.slLayoutVersion = 2;
      }
      // Layout v3: deadlift back on short-session B days as 3x5 from 135 lb (it was a 1x5 from
      // 95 that short sessions left off). Only changes a deadlift still on the old defaults.
      if (parsed.slLayoutVersion < 3) {
        parsed.routines.forEach(r => {
          if (r.program !== STRONGLIFTS_PROGRAM) return;
          const dl = r.exercises.find(e => e.name === "Deadlift" && e.scheme);
          if (!dl) return;
          if (dl.scheme.sets === 1 && dl.scheme.reps === 5) dl.scheme = { sets: 3, reps: 5 };
          if (!dl.start || dl.start.lb === 95) dl.start = { lb: 135, kg: 60 };
        });
        parsed.slLayoutVersion = 3;
      }
      // Layout v4: an Accessory Day alongside A/B for anyone running the program.
      if (parsed.slLayoutVersion < 4) {
        if (parsed.routines.some(r => r.program === STRONGLIFTS_PROGRAM) && !parsed.routines.some(r => r.accessoryDay)) {
          parsed.routines.push(accessoryDayRoutine());
        }
        parsed.slLayoutVersion = 4;
      }
      // Layout v5: Nordic curls need somewhere to anchor your heels; sliding leg curls train
      // the same knee-bend hamstring work with just a towel. Swapped in place, same slot.
      // (v5 swapped Nordics for sliding leg curls; v6 below takes both to the lying dumbbell
      // leg curl, since a towel won't slide on rubber stall mats either.)
      if (parsed.slLayoutVersion < 5) parsed.slLayoutVersion = 5;
      // Layout v6: the 6-week home block, switched on. StrongLifts and Accessory Day stay
      // saved exactly as they are, just switched off — "Switch back to StrongLifts" restores them.
      if (parsed.slLayoutVersion < 6) {
        const lyingCurl = ACCESSORY_DAY_TEMPLATE.find(e => e.name === "Lying Dumbbell Leg Curl");
        parsed.routines.forEach(r => {
          if (!r.accessoryDay || r.exercises.some(e => e.name === lyingCurl.name)) return;
          const i = r.exercises.findIndex(e => e.name === "Nordic Hamstring Curl" || e.name === "Sliding Leg Curl");
          if (i !== -1) r.exercises[i] = JSON.parse(JSON.stringify(lyingCurl));
        });
        if (parsed.routines.some(r => r.program === STRONGLIFTS_PROGRAM) && !parsed.routines.some(r => r.program === BLOCK_PROGRAM)) {
          BLOCK_DAYS.forEach(d => parsed.routines.push(blockRoutine(d)));
          parsed.routines.forEach(r => { if (r.program === STRONGLIFTS_PROGRAM || r.accessoryDay) r.active = false; });
          parsed.block = { createdAt: formatDateKey(new Date()) };
          parsed.nextRoutineIndex = 0;
        }
        parsed.slLayoutVersion = 6;
      }
      // Layout v7: overhead triceps extensions instead of pushdowns, two home cardio sessions in
      // the rotation (Push, Intervals, Pull, Steady, Arms), and the days named for what they are.
      if (parsed.slLayoutVersion < 7) {
        const existing = parsed.routines.filter(r => r.program === BLOCK_PROGRAM);
        if (existing.length) {
          const active = existing.some(r => r.active);
          const ordered = BLOCK_DAYS.map(def => {
            const r = existing.find(x => x.blockKey === def.key) || Object.assign(blockRoutine(def), { active });
            r.name = def.name;
            r.short = def.short;
            r.cardio = !!def.cardio;
            const i = r.exercises.findIndex(e => e.name === "Tricep Pushdown" && e.superset);
            const overhead = def.exercises.find(e => e.name === "Overhead Cable Triceps Extension");
            if (i !== -1 && overhead) r.exercises[i] = { ...JSON.parse(JSON.stringify(overhead)), barbell: false };
            return r;
          });
          // The rotation follows the routines' order, so the block goes back in plan order.
          parsed.routines = parsed.routines.filter(r => r.program !== BLOCK_PROGRAM).concat(ordered);
        }
        parsed.slLayoutVersion = 7;
      }
      // Layout v8: the steady circuit's shadowboxing station becomes light farmer / suitcase walks.
      if (parsed.slLayoutVersion < 8) {
        parsed.routines.forEach(r => {
          if (r.program !== BLOCK_PROGRAM) return;
          r.exercises.forEach(e => {
            if (e.kind === "circuit" && Array.isArray(e.stations)) e.stations = e.stations.map(st => st === "Shadowboxing" ? "Farmer or suitcase walks, light dumbbells (switch hands each lap)" : st);
          });
        });
        parsed.slLayoutVersion = 8;
      }
      // Layout v9: the hangboard moves out of the lifting days into its own optional session on
      // the Climb tab. Hangboard sets already logged on past days stay in their history.
      if (parsed.slLayoutVersion < 9) {
        parsed.routines.forEach(r => {
          if (r.program === BLOCK_PROGRAM) r.exercises = r.exercises.filter(e => e.kind !== "hangboard");
        });
        parsed.slLayoutVersion = 9;
      }
      // Layout v10: more bodybuilding, less climbing prep — weighted pull-ups in a 6–10 range for
      // the lats, and incline dumbbell curls (biceps in the stretch) instead of reverse wrist
      // curls. A pull-up entry you've already re-tuned yourself is left as you set it.
      if (parsed.slLayoutVersion < 10) {
        const pull = BLOCK_DAYS.find(d => d.key === "2").exercises.find(e => e.name === "Weighted Pull-Up");
        const curl = BLOCK_DAYS.find(d => d.key === "3").exercises.find(e => e.name === "Incline Dumbbell Curl");
        parsed.routines.forEach(r => {
          if (r.program !== BLOCK_PROGRAM) return;
          r.exercises = r.exercises.map(e => {
            if (e.name === "Weighted Pull-Up" && e.sets === 4 && e.reps && e.reps[0] === 4 && e.reps[1] === 6) {
              return { ...e, sets: pull.sets, reps: pull.reps.slice(), rest: pull.rest, start: pull.start, cue: pull.cue };
            }
            if (e.name === "Reverse Wrist Curl") return { ...JSON.parse(JSON.stringify(curl)), barbell: false, superset: e.superset || curl.superset };
            return e;
          });
        });
        parsed.slLayoutVersion = 10;
      }
      // Layout v11: squats lead the Push day, before bench — getting under the bar after pressing
      // hurt the shoulders. A day already started keeps its order; the next one is laid out fresh.
      if (parsed.slLayoutVersion < 11) {
        parsed.routines.forEach(r => {
          if (r.program !== BLOCK_PROGRAM || r.blockKey !== "1") return;
          const i = r.exercises.findIndex(e => e.name === "Squat");
          if (i > 0) r.exercises.unshift(...r.exercises.splice(i, 1));
        });
        parsed.slLayoutVersion = 11;
      }
      // Layout v12: the Steady circuit says how to use the weight vest.
      if (parsed.slLayoutVersion < 12) {
        parsed.routines.forEach(r => {
          if (r.program !== BLOCK_PROGRAM || r.blockKey !== "c2") return;
          r.exercises.forEach(e => { if (e.kind === "circuit" && !e.gearNote) e.gearNote = STEADY_VEST_NOTE; });
        });
        parsed.slLayoutVersion = 12;
      }
      // Layout v13: the cut is over — targets still on the cut's 1,900 / 2,100 move to
      // maintenance (2,500 rest / 2,800 training, fat up to 75 g). Targets set by hand stay.
      if (parsed.slLayoutVersion < 13) {
        const t = parsed.targets || {};
        if (Number(t.calRest) === 1900 && Number(t.calTrain) === 2100) {
          parsed.targets = { ...t, calRest: DEFAULT_TARGETS.calRest, calTrain: DEFAULT_TARGETS.calTrain, fat: DEFAULT_TARGETS.fat, carbs: DEFAULT_TARGETS.carbs };
        }
        parsed.slLayoutVersion = 13;
      }
      if (parsed.slShortSessions === undefined) parsed.slShortSessions = true;
      if (!parsed.restTimes) parsed.restTimes = { ...STRONGLIFTS_REST, warmup: WARMUP_REST_SECONDS };
      if (parsed.liftingOnly === undefined) parsed.liftingOnly = false;
      if (!parsed.platePairs) parsed.platePairs = JSON.parse(JSON.stringify(DEFAULT_PLATE_PAIRS));
      if (!parsed.equipment) parsed.equipment = { ...DEFAULT_EQUIPMENT };
      if (!parsed.dumbbells) parsed.dumbbells = { ...DEFAULT_DUMBBELLS };
      parsed.equipment = { ...DEFAULT_EQUIPMENT, ...parsed.equipment };
      if (!parsed.gyms) parsed.gyms = JSON.parse(JSON.stringify(DEFAULT_GYMS));
      if (!parsed.activeGymId) parsed.activeGymId = "home";
      // one-time addition: rotator cuff work wasn't in any routine before — add it if missing
      // (still just a normal exercise afterward, remove it in Workout Routines if not wanted).
      // StrongLifts routines, Accessory Day and the home block are left alone — they carry their own lists.
      parsed.routines.forEach(r => {
        if (r.program === STRONGLIFTS_PROGRAM || r.accessoryDay || r.program === BLOCK_PROGRAM) return;
        if (!r.exercises.some(ex => ex.name === "Band External Rotation")) {
          r.exercises.push({ name: "Band External Rotation", barbell: false });
        }
      });
      if (parsed.nextRoutineIndex === undefined) parsed.nextRoutineIndex = 0;
      if (parsed.targets.fat === undefined) parsed.targets.fat = DEFAULT_TARGETS.fat;
      if (parsed.targets.carbs === undefined) parsed.targets.carbs = DEFAULT_TARGETS.carbs;
      if (parsed.targets.fiber === undefined) parsed.targets.fiber = DEFAULT_TARGETS.fiber;
      for (const item of Object.values(parsed.customItems)) {
        if (item.fat === undefined) item.fat = 0;
        if (item.carbs === undefined) item.carbs = 0;
        if (item.fiber === undefined) item.fiber = 0;
      }
      if (!parsed.customPresets) parsed.customPresets = [];
      if (parsed.goal === undefined) parsed.goal = null;
      if (!parsed.itemUsage) parsed.itemUsage = {};
      if (!parsed.favoriteItems) parsed.favoriteItems = {};
      if (!parsed.theme) parsed.theme = "dark";
      if (!parsed.exerciseNotes) parsed.exerciseNotes = {};
      if (!parsed.collapsedCards) parsed.collapsedCards = {};
      if (parsed.lastDeloadDate === undefined) parsed.lastDeloadDate = null;
      if (!parsed.deloadWeeks) parsed.deloadWeeks = [];
      if (parsed.lastExportAt === undefined) parsed.lastExportAt = null;
      // backward compat: water used to be logged in quarter-bottles, now plain ounces;
      // bouldering sessions used to only track minutes, now also a per-climb grade log
      for (const d of Object.values(parsed.days)) {
        if (d.water && d.water.quarterBottles !== undefined) {
          d.water.oz = d.water.quarterBottles * (BOTTLE_OZ / 4);
          delete d.water.quarterBottles;
        }
        if (d.workout && d.workout.boulder && d.workout.boulder.climbs === undefined) {
          d.workout.boulder.climbs = [];
        }
        if (d.workout && d.workout.boulder && d.workout.boulder.sessionType === undefined) {
          d.workout.boulder.sessionType = null;
        }
        if (d.workout && d.workout.boulder && d.workout.boulder.warmupDone === undefined) {
          d.workout.boulder.warmupDone = [];
        }
        if (d.workout && d.workout.boulder && d.workout.boulder.grid === undefined) {
          d.workout.boulder.grid = [];
        }
        if (d.workout && d.workout.boulder && d.workout.boulder.rating === undefined) {
          d.workout.boulder.rating = null;
        }
        // backward compat: single daily weight field split into AM/PM — old entries were
        // always logged once, treated as the AM (fasted) reading going forward.
        if (d.weightAM === undefined) {
          d.weightAM = d.weight != null ? d.weight : null;
          d.weightPM = null;
        }
        if (d.workout && d.workout.startedAt === undefined) {
          d.workout.startedAt = null;
          d.workout.durationMinutes = null;
        }
        if (d.maxHangTest === undefined) d.maxHangTest = null;
        if (d.stretchIds === undefined) {
          d.stretchIds = [];
          d.stretchesDone = {};
        }
      }
      if (!parsed.checklistItems) parsed.checklistItems = SUPPLEMENTS.map(s => ({ ...s }));
      // backward compat: old checklist items predating the recurring flag default to recurring (matches old behavior)
      parsed.checklistItems.forEach(item => { if (item.recurring === undefined) item.recurring = true; });
      // migrate the old perpetual to-do list into the merged checklist as one-time items
      if (parsed.todos && parsed.todos.length) {
        for (const t of parsed.todos) {
          parsed.checklistItems.push({ id: "todo_" + t.id, label: t.text, recurring: false });
        }
      }
      delete parsed.todos;
      return parsed;
    } catch (e) {
      // Something in the saved data tripped a migration. Keep an untouched copy before falling
      // through to a fresh state, so the next save can't overwrite the only copy of your logs.
      try { localStorage.setItem(STORAGE_KEY + "_recovery_" + Date.now(), raw); } catch (e2) { /* storage full */ }
      console.error("Ledge: couldn't load saved data — a copy was kept", e);
    }
  }
  return {
    meta: { startDate: PLAN_START },
    targets: { ...DEFAULT_TARGETS },
    days: {},
    checkIns: [],
    checklistItems: SUPPLEMENTS.map(s => ({ ...s })),
    customItems: {},
    weeklySchedule: { ...WEEKLY_SCHEDULE },
    mealTemplates: JSON.parse(JSON.stringify(MEAL_TEMPLATES)),
    weightUnit: "kg",
    routines: [defaultRoutine()],
    nextRoutineIndex: 0,
    slLayoutVersion: 13,
    slShortSessions: true,
    restTimes: { ...STRONGLIFTS_REST, warmup: WARMUP_REST_SECONDS },
    liftingOnly: false,
    platePairs: JSON.parse(JSON.stringify(DEFAULT_PLATE_PAIRS)),
    equipment: { ...DEFAULT_EQUIPMENT },
    customPresets: [],
    goal: null,
    itemUsage: {},
    lastExportAt: null,
    favoriteItems: {},
    theme: "dark",
    exerciseNotes: {},
    lastDeloadDate: null,
    deloadWeeks: [],
    collapsedCards: {},
  };
}

let dataVersion = 0; // bumped on every save; aggregate calculations cache against this

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  dataVersion++;
}

// ---------- date helpers ----------

// Most-used items first (stable sort keeps catalog order among ties, e.g. all-zero usage).
function sortByUsage(ids) {
  return [...ids].sort((a, b) => (state.itemUsage[b] || 0) - (state.itemUsage[a] || 0));
}

function bumpItemUsage(id) {
  state.itemUsage[id] = (state.itemUsage[id] || 0) + 1;
}

function formatDateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseKey(k) {
  return new Date(k + "T12:00:00");
}

function addDays(k, delta) {
  const d = parseKey(k);
  d.setDate(d.getDate() + delta);
  return formatDateKey(d);
}

function dayNumberFor(k) {
  const start = parseKey(PLAN_START);
  const cur = parseKey(k);
  return Math.round((cur - start) / 86400000) + 1;
}

function niceDate(k) {
  const d = parseKey(k);
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function shortDate(k) {
  const d = parseKey(k);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// ---------- day model ----------

function emptyMealsFromTemplate() {
  const meals = {};
  for (const mealName of Object.keys(state.mealTemplates)) {
    meals[mealName] = {};
    for (const id of Object.keys(state.mealTemplates[mealName])) meals[mealName][id] = 0;
  }
  return meals;
}

function routineForDay(day) {
  return state.routines.find(r => r.id === day.workout.routineId) ||
    { name: "", setTarget: SET_TARGET, repTarget: REP_TARGET, weightStepKg: WEIGHT_STEP_KG };
}

// The routines the lifting rotation cycles through. Accessory Day is never one of them — it's
// picked by hand, so doing it doesn't move A/B along.
// What the lifting rotation cycles through: the pool without the block's cardio sessions, which
// are optional — picked any day, and never moving the rotation (Push -> Pull -> Arms).
function rotationPool() {
  const pool = routinePool();
  const lifting = pool.filter(r => !r.cardio);
  return lifting.length ? lifting : pool;
}

function routinePool() {
  const lifting = state.routines.filter(r => !isAccessoryDay(r));
  const active = lifting.filter(r => r.active);
  return active.length ? active : lifting;
}

// A set only counts once it has reps in it. Rows the app pre-fills (a prescribed weight, last
// time's curls) sit there with blank reps until you actually do them.
function loggedSets(ex) {
  return (ex.sets || []).filter(s => Number(s.reps) > 0);
}

function dayHasLoggedSets(day) {
  return day.workout.exercises.some(ex => loggedSets(ex).length > 0);
}

// The rotation follows the sessions you actually trained, not the days the app happened to
// lay out: the routine after the one on your most recent logged lifting day. A scheduled day
// you skipped therefore doesn't advance A/B. With nothing in the pool logged yet it starts at
// the first routine (A, or Day 1) — however many future days have been laid out in the
// meantime, since each of those re-syncs once a session is logged.
function nextRoutineFor(dateKey, pool) {
  pool = pool || rotationPool();
  if (!pool.length) return null;
  const keys = Object.keys(state.days).filter(k => !dateKey || k < dateKey).sort();
  for (let i = keys.length - 1; i >= 0; i--) {
    const d = state.days[keys[i]];
    if (!d.workout || d.workout.type !== "resistance" || !dayHasLoggedSets(d)) continue;
    const idx = pool.findIndex(r => r.id === d.workout.routineId);
    if (idx !== -1) return pool[(idx + 1) % pool.length];
  }
  return pool[0];
}

// Which of a routine's exercises go on the day — "short sessions" leaves rows and deadlifts
// (and band work) off A/B days without removing them from the routine.
function routineExercisesForDay(routine) {
  // Block days leave out anything that needs gear you haven't checked in Settings -> Equipment
  // (the seated cable leg curl waits for the low pulley).
  if (isBlock(routine)) return routine.exercises.map(ex => blockExerciseForGym(routine, ex)).filter(Boolean);
  if (!isStrongLifts(routine) || !state.slShortSessions) return routine.exercises;
  return routine.exercises.filter(ex => !STRONGLIFTS_SHORT_SKIP.includes(ex.name));
}

function setDayRoutine(day, routine, dateKey) {
  day.workout.exercises = routineExercisesForDay(routine).map(ex => ({ name: ex.name, barbell: !!ex.barbell, sets: [] }));
  day.workout.routineId = routine.id;
  // A StrongLifts session opens with its work sets already laid out at the weight the
  // program prescribes, and its accessories at what you did last time, so the only thing
  // left to enter is the reps you actually got.
  if (dateKey) {
    slFillPrescribedSets(day, dateKey);
    slFillAccessorySets(day, dateKey);
    blockFillSets(day, dateKey);
  }
  if (isBlock(routine)) day.workout.block = { warmupDone: [], fingerDone: [] };
}

function populateResistanceExercises(day, dateKey) {
  const pool = rotationPool();
  const routine = nextRoutineFor(dateKey, pool);
  setDayRoutine(day, routine, dateKey);
  state.nextRoutineIndex = (pool.indexOf(routine) + 1) % pool.length;
}

// Picks today's stretch set from the library, prioritizing whichever ones haven't been
// included in a day's set most recently (or ever) — the same "least done recently" pattern
// used for exercise-swap suggestions, so the daily 10 rotate instead of repeating.
function pickDailyStretches(dateKey) {
  const lastPicked = {};
  for (const [k, d] of Object.entries(state.days)) {
    if (k < dateKey && d.stretchIds) {
      for (const id of d.stretchIds) {
        if (!lastPicked[id] || k > lastPicked[id]) lastPicked[id] = k;
      }
    }
  }
  return STRETCH_LIBRARY.map(s => s.id)
    .sort((a, b) => (lastPicked[a] || "").localeCompare(lastPicked[b] || ""))
    .slice(0, DAILY_STRETCH_COUNT);
}

function getOrCreateDay(dateKey) {
  if (!state.days[dateKey]) {
    const previousDay = state.days[addDays(dateKey, -1)];
    const scheduled = suggestedWorkoutType(dateKey, previousDay ? previousDay.workout.type : null);
    state.days[dateKey] = {
      scheduledActivity: scheduled,
      meals: emptyMealsFromTemplate(),
      water: { oz: 0 },
      supplements: {},
      workout: {
        type: scheduled || null,
        exercises: [],
        routineId: null,
        core: scheduled === "run" ? CORE_EXERCISES.map(ce => ({ name: ce.name, type: ce.type, sets: [] })) : [],
        run: { miles: "", minutes: "" },
        boulder: { minutes: "", climbs: [], sessionType: null, warmupDone: [], grid: [], rating: null },
        startedAt: null,
        durationMinutes: null,
      },
      weightAM: null,
      weightPM: null,
      waist: null,
      maxHangTest: null,
      notes: "",
      completed: false,
      steps: null,
      stretchIds: pickDailyStretches(dateKey),
      stretchesDone: {},
    };
    if (scheduled === "resistance") populateResistanceExercises(state.days[dateKey], dateKey);
    saveState();
  }
  const day = state.days[dateKey];
  // Self-heal: a day created before the stretching feature shipped got backfilled with an
  // empty stretchIds by the migration (no retroactive fabrication for old days) — give it
  // a real pick the first time it's actually accessed, so today's card isn't just blank.
  if (!day.stretchIds || !day.stretchIds.length) {
    day.stretchIds = pickDailyStretches(dateKey);
    saveState();
  }
  return day;
}

function isTrainingDay(day) {
  return day.workout.type === "resistance" || day.workout.type === "run" || day.workout.type === "boulder" || !!(day.activities || []).length;
}

function itemDef(id) {
  return ITEM_CATALOG[id] || state.customItems[id];
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

// mode "floor": higher is better (protein, fiber) — under target warns/flags red.
// mode "budget": lower is better (calories, carbs, fat) — over target warns/flags red.
function macroStatusColor(pct, mode) {
  if (mode === "floor") {
    if (pct >= 100) return MACRO_STATUS_COLORS.good;
    if (pct >= 70) return MACRO_STATUS_COLORS.warn;
    return MACRO_STATUS_COLORS.over;
  }
  if (pct <= 100) return MACRO_STATUS_COLORS.good;
  if (pct <= 110) return MACRO_STATUS_COLORS.warn;
  return MACRO_STATUS_COLORS.over;
}

function ringSVG(pct, color) {
  const r = 24, c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = c * (1 - clamped / 100);
  return `<svg width="56" height="56" viewBox="0 0 56 56"><circle cx="28" cy="28" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="6"/><circle cx="28" cy="28" r="${r}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 28 28)"/></svg>`;
}

function workoutStatusLabel(day) {
  const w = day.workout;
  if (!w.type || w.type === "rest") return "Rest day";
  if (w.type === "resistance") {
    const done = w.exercises.filter(ex => loggedSets(ex).length > 0).length;
    return `${done}/${w.exercises.length} exercises`;
  }
  if (w.type === "run") {
    const cardioDone = Number(w.run.miles) > 0 && runTotalMinutes(w.run) > 0;
    const coreDoneCount = w.core.filter(ex => ex.sets.length > 0).length;
    if (cardioDone && coreDoneCount === w.core.length) return "Done";
    if (!cardioDone && coreDoneCount === 0) return "Not started";
    return "In progress";
  }
  if (w.type === "boulder") return (Number(w.boulder.minutes) > 0 || w.boulder.climbs.length > 0) ? "Done" : "Not started";
  return "—";
}

function mealTotals(meal) {
  let cal = 0, protein = 0, fat = 0, carbs = 0, fiber = 0;
  for (const [id, qty] of Object.entries(meal)) {
    const item = itemDef(id);
    if (!item || !qty) continue;
    cal += item.cal * qty;
    protein += item.protein * qty;
    fat += (item.fat || 0) * qty;
    carbs += (item.carbs || 0) * qty;
    fiber += (item.fiber || 0) * qty;
  }
  return { cal, protein, fat, carbs, fiber };
}

function dayTotals(day) {
  let cal = 0, protein = 0, fat = 0, carbs = 0, fiber = 0;
  for (const mealName of Object.keys(day.meals)) {
    const t = mealTotals(day.meals[mealName]);
    cal += t.cal;
    protein += t.protein;
    fat += t.fat;
    carbs += t.carbs;
    fiber += t.fiber;
  }
  return { cal, protein, fat, carbs, fiber };
}

// ---------- rendering shell ----------

// ---------- undo-on-delete ----------

let lastDeleted = null; // { message, restore() } — the most recent undoable delete, or null
let lastDeletedTimeoutId = null;

function recordUndo(message, restore) {
  lastDeleted = { message, restore };
  if (lastDeletedTimeoutId) clearTimeout(lastDeletedTimeoutId);
  lastDeletedTimeoutId = setTimeout(() => { lastDeleted = null; render(); }, 6000);
}

function undoLastDelete() {
  if (!lastDeleted) return;
  lastDeleted.restore();
  lastDeleted = null;
  if (lastDeletedTimeoutId) { clearTimeout(lastDeletedTimeoutId); lastDeletedTimeoutId = null; }
  saveState();
  render();
}

function render() {
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === currentTab));
  const root = document.getElementById("view-root");
  const day = getOrCreateDay(viewDate);
  slResyncDayRoutine(day, viewDate);
  slResyncPrescribedSets(day, viewDate);
  blockResyncSets(day, viewDate);
  const PAGE_TITLES = { today: "Today", workouts: "Workouts", progress: "Progress", climbing: "Climb", settings: "Settings" };
  const PAGE_SUBS = { workouts: "Your program", progress: "Trends & history", climbing: "Fingers & bouldering", settings: "Ledge" };
  document.getElementById("page-title").textContent = currentTab === "today" && viewDate !== formatDateKey(new Date())
    ? parseKey(viewDate).toLocaleDateString(undefined, { weekday: "long" }) : (PAGE_TITLES[currentTab] || "Ledge");
  document.getElementById("day-counter").textContent = currentTab === "today"
    ? parseKey(viewDate).toLocaleDateString(undefined, viewDate === formatDateKey(new Date()) ? { weekday: "long", month: "long", day: "numeric" } : { month: "long", day: "numeric", year: "numeric" })
    : (PAGE_SUBS[currentTab] || "");
  const streakBadge = document.getElementById("streak-badge");
  const streakCount = nutritionLoggingStreaks().current;
  if (streakCount > 0) {
    streakBadge.textContent = `🔥 ${streakCount}`;
    streakBadge.style.display = "";
  } else {
    streakBadge.style.display = "none";
  }

  let html = "";
  const inSession = !!(sessionView && currentTab === "today" && state.days[sessionView.dateKey]);
  document.body.classList.toggle("session-mode", inSession);
  sessionNavHtml = "";
  if (inSession) {
    viewDate = sessionView.dateKey;
    html = renderSessionView(state.days[viewDate]);
    if (!sessionView.summary && !wakeLockSentinel) requestWakeLock();
  } else if (currentTab === "today") html = renderToday(day);
  else if (currentTab === "workouts") html = renderWorkouts();
  else if (currentTab === "progress") html = renderProgressShell();
  else if (currentTab === "climbing") html = renderClimbing();
  else if (currentTab === "settings") html = renderSettings();

  const undoBanner = lastDeleted ? `
    <div class="undo-banner">
      <span>${lastDeleted.message}</span>
      <button class="btn secondary" data-action="undoLastDelete">Undo</button>
    </div>
  ` : "";
  root.innerHTML = undoBanner + html;
  const sessionDock = document.getElementById("session-dock");
  if (sessionDock) sessionDock.innerHTML = sessionNavHtml;
  renderRestDock();
  renderHangDock();

  if (currentTab === "progress") hydrateProgress();
}

// ---------- Today tab ----------

function kgToLb(kg) {
  return Math.round(kg * KG_TO_LB * 10) / 10;
}

function lbToKg(lb) {
  return Math.round((lb / KG_TO_LB) * 10) / 10;
}

// All weights are stored in kg internally regardless of preference — these two
// helpers are the only place that converts to/from the unit the user sees and types.
function toDisplayWeight(kg) {
  if (kg === "" || kg === null || kg === undefined) return "";
  return state.weightUnit === "lb" ? kgToLb(kg) : Math.round(kg * 10) / 10;
}

function toStorageWeight(displayVal) {
  if (displayVal === "" || displayVal === null || displayVal === undefined) return "";
  const num = Number(displayVal);
  // Keep extra precision here (not rounded to 1dp like the display helpers) so a
  // lb entry that round-trips through kg storage doesn't drift off its plate match
  // (e.g. 135 lb -> kg -> lb landing on 134.9 and missing the exact 45s-per-side).
  const kg = state.weightUnit === "lb" ? num / KG_TO_LB : num;
  return Math.round(kg * 1000) / 1000;
}

function formatKgLb(kg) {
  if (state.weightUnit === "lb") return `${kgToLb(kg)} lb (${Math.round(kg * 10) / 10} kg)`;
  return `${kg} kg (${kgToLb(kg)} lb)`;
}

function activityLabel(type) {
  return { resistance: "Resistance", run: "Run + Core", boulder: "Bouldering", rest: "Rest" }[type] || "Not set";
}

const MEAL_ORDER = Object.keys(MEAL_TEMPLATES);
const MEAL_TITLES = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", extra: "Extra / swaps" };
const MEAL_TAB_LABELS = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", extra: "Extra" };
let mealTabIndex = 0;

function renderMealSwipeCard(day) {
  const mealName = MEAL_ORDER[mealTabIndex];
  return `
    <div class="card">
      ${collapsibleCardHeader("meals", "Meals")}
      ${state.collapsedCards.meals ? "" : `
      <div class="toggle-pill" style="margin-top:10px;">
        ${MEAL_ORDER.map((m, i) => `<button data-action="setMealTab" data-idx="${i}" class="${i === mealTabIndex ? "active" : ""}">${MEAL_TAB_LABELS[m]}</button>`).join("")}
      </div>
      <div class="meal-swipe-area" data-swipe="meal" style="margin-top:12px;">
        ${renderMealInner(day, mealName, MEAL_TITLES[mealName])}
      </div>
      `}
    </div>`;
}

let quickAddOpen = false;
let editDefaultsOpen = false;
let quickAddExerciseOpen = false;
let mediaOpen = new Set(); // exercise names whose "How it looks" drawings are showing
let extraPanelOpen = false;
let quickAddCoreOpen = false;
let sessionView = loadSessionView(); // { dateKey, page, summary } while the full-screen workout is open
let sessionClockId = null;
let sessionNavHtml = "";
let justLogged = null; // "exIdx-setIdx" of the set just ticked, for its flash

// A logged set flashes (and buzzes, where the phone allows it from a web app).
function setLoggedFeedback(key) {
  justLogged = key;
  try { if (navigator.vibrate) navigator.vibrate(30); } catch (e) { /* not available */ }
  setTimeout(() => { if (justLogged === key) justLogged = null; }, 900);
} // Back / Next, rendered into the bottom bar so it stacks with the rest timer
let progressGoalOpen = false;
let settingsPage = null;
let climbPage = "session"; // Climb tab: session | timer | progress // null = the Settings menu, else a section title
let workoutsPage = "program"; // Workouts tab: program | history | lifts | routines
let programOpen = null; // routine id expanded on the Program page
let liftOpen = null; // lift name expanded on the Lifts page
let liftFilter = "";
let historyLimit = 30;
let swapExerciseIndex = null; // index in day.workout.exercises currently showing the swap picker, or null
let foodPickerOpen = false;
let goalFormOpen = false;
let bodyWeightEntryUnit = "lb"; // which unit the Body-weight field currently expects typed input in
let waterEntryUnit = "oz"; // which unit the Water field currently expects typed input in
let goalFormSex = null; // live selection while the goal form is open, before it's saved
let comparePhotosOpen = false;
let compareBeforeId = null;
let compareAfterId = null;

function renderMealDefaultsEditor(mealName) {
  const template = state.mealTemplates[mealName] || {};
  const entries = Object.entries(template);
  const rows = entries.length ? entries.map(([id, qty]) => {
    const item = itemDef(id);
    if (!item) return "";
    return `
      <div class="meal-item">
        <div class="meal-item-label">${item.label}</div>
        <div class="stepper">
          <button data-action="templateQty" data-meal="${mealName}" data-item="${id}" data-delta="-1">−</button>
          <div class="qty">${qty}</div>
          <button data-action="templateQty" data-meal="${mealName}" data-item="${id}" data-delta="1">+</button>
        </div>
      </div>`;
  }).join("") : `<div class="empty-state">No planned items — add one below</div>`;

  const allIds = [...Object.keys(ITEM_CATALOG), ...Object.keys(state.customItems)];
  const notInTemplate = sortByUsage(allIds.filter(id => !(id in template)));
  const options = notInTemplate.map(id => `<option value="${id}">${itemDef(id).label}</option>`).join("");

  return `
    <div class="sheet-backdrop" data-action="toggleEditDefaults"></div>
    <div class="quick-add-form sheet-panel">
      <div class="meal-item-macro" style="margin-bottom:8px;">Editing the planned defaults for this meal — used by "Log as planned" and shown as the hint next to each item.</div>
      ${rows}
      <div class="add-item-row" style="display:flex; gap:8px; margin-top:8px;">
        <select id="template-add-${mealName}" style="flex:1;">
          <option value="">+ add to defaults…</option>
          ${options}
        </select>
        <button class="btn secondary" data-action="addTemplateItem" data-meal="${mealName}">Add</button>
      </div>
    </div>
  `;
}

function renderMealInner(day, mealName, title) {
  const meal = day.meals[mealName];
  const template = state.mealTemplates[mealName] || {};
  const totals = mealTotals(meal);
  const entries = Object.entries(meal);
  const rows = entries.length ? entries.map(([id, qty]) => {
    const item = itemDef(id);
    const planned = template[id];
    return `
      <div class="meal-item">
        <div>
          <div class="meal-item-label">${item.label}</div>
          <div class="meal-item-macro">${item.cal * qty} cal · ${item.protein * qty}g protein · ${round1((item.carbs || 0) * qty)}g carbs · ${round1((item.fat || 0) * qty)}g fat${planned ? ` · planned ${planned}` : ""}</div>
        </div>
        <div class="stepper">
          <button data-action="mealQty" data-meal="${mealName}" data-item="${id}" data-delta="-1">−</button>
          <div class="qty">${qty}</div>
          <button data-action="mealQty" data-meal="${mealName}" data-item="${id}" data-delta="1">+</button>
        </div>
      </div>`;
  }).join("") : `<div class="empty-state">Nothing planned — add an item below</div>`;

  const allIds = [...Object.keys(ITEM_CATALOG), ...Object.keys(state.customItems)];
  const favorites = state.favoriteItems || {};
  const notInMeal = sortByUsage(allIds.filter(id => !(id in meal)))
    .slice()
    .sort((a, b) => (favorites[b] ? 1 : 0) - (favorites[a] ? 1 : 0));
  const hasTemplate = Object.keys(template).length > 0;

  return `
    <div class="row"><h3>${title}</h3><span class="meal-item-macro">${totals.cal} cal · ${totals.protein}g P · ${round1(totals.carbs)}g C · ${round1(totals.fat)}g F</span></div>
    ${rows}
    <div class="add-item-row" style="display:flex; gap:8px;">
      <button class="btn secondary" data-action="toggleFoodPicker" style="flex:1;">${foodPickerOpen ? "Close" : "+ add item…"}</button>
      ${hasTemplate ? `<button class="btn secondary" data-action="mealLogPlanned" data-meal="${mealName}">Log as planned</button>` : ""}
    </div>
    ${foodPickerOpen ? `
      <div class="sheet-backdrop" data-action="toggleFoodPicker"></div>
      <div class="quick-add-form sheet-panel">
        <input type="text" placeholder="Search foods…" data-action="filterFoodList" data-meal="${mealName}" style="margin-bottom:8px;">
        <div class="food-pick-list" id="food-pick-list-${mealName}">
          ${notInMeal.map(id => `
            <div class="food-pick-row" data-food-label="${itemDef(id).label.toLowerCase()}">
              <button class="star-btn ${favorites[id] ? "active" : ""}" data-action="toggleFavoriteItem" data-id="${id}">${favorites[id] ? "★" : "☆"}</button>
              <button class="btn secondary food-pick-add" data-action="mealAddItem" data-meal="${mealName}" data-id="${id}">${itemDef(id).label}</button>
            </div>
          `).join("")}
        </div>
      </div>
    ` : ""}
    <div style="margin-top:8px;">
      <button class="btn secondary" data-action="toggleQuickAdd" style="width:100%;">${quickAddOpen ? "Cancel quick add" : "+ Quick add by macros"}</button>
      ${quickAddOpen ? `
        <div class="sheet-backdrop" data-action="toggleQuickAdd"></div>
        <div class="quick-add-form sheet-panel">
          <div class="field"><label>Name</label><input type="text" id="quickadd-name" placeholder="e.g. Family Mart onigiri"></div>
          <div class="two-col">
            <div class="field"><label>Calories</label><input type="number" inputmode="decimal" step="0.1" id="quickadd-cal" placeholder="cal"></div>
            <div class="field"><label>Protein (g)</label><input type="number" inputmode="decimal" step="0.1" id="quickadd-protein" placeholder="g"></div>
          </div>
          <div class="two-col">
            <div class="field"><label>Carbs (g)</label><input type="number" inputmode="decimal" step="0.1" id="quickadd-carbs" placeholder="g"></div>
            <div class="field"><label>Fat (g)</label><input type="number" inputmode="decimal" step="0.1" id="quickadd-fat" placeholder="g"></div>
          </div>
          <button class="btn" data-action="submitQuickAdd" data-meal="${mealName}" style="width:100%;">Add to ${title}</button>
        </div>
      ` : ""}
    </div>
    <div style="margin-top:8px;">
      <button class="btn secondary" data-action="toggleEditDefaults" style="width:100%;">${editDefaultsOpen ? "Done editing defaults" : "Edit planned defaults"}</button>
      ${editDefaultsOpen ? renderMealDefaultsEditor(mealName) : ""}
    </div>`;
}

// Days between the most recent finger-intensive session (bouldering or a completed hangboard
// timer run) strictly before asOfKey, and asOfKey itself — so a specific date (today, or a
// previewed future date) can check whether fingers will have recovered by then.
function daysSinceFingerLoadAsOf(asOfKey) {
  const dates = Object.entries(state.days)
    .filter(([k, d]) => k < asOfKey && ((d.completed && d.workout.type === "boulder") || (d.hangboardSessions || 0) > 0))
    .map(([k]) => k)
    .sort();
  if (!dates.length) return Infinity;
  const last = dates[dates.length - 1];
  return Math.floor((Date.parse(asOfKey) - Date.parse(last)) / 86400000);
}

// Days since the most recent finger-intensive session (bouldering or a completed hangboard
// timer run), so resistance/run days know whether it's safe to suggest more pulling work.
function daysSinceFingerLoad() {
  return daysSinceFingerLoadAsOf(formatDateKey(new Date()));
}

// Simple RPE-style auto-regulation: a recently-rated rough climbing session (1-2/5) keeps
// nudging away from bouldering for a bit longer than pure finger recovery alone accounts for.
function recentSessionWasRough(asOfKey) {
  const rated = Object.entries(state.days)
    .filter(([k, d]) => k < asOfKey && d.workout.type === "boulder" && d.workout.boulder.rating != null)
    .sort(([a], [b]) => a.localeCompare(b));
  if (!rated.length) return false;
  const [lastKey, lastDay] = rated[rated.length - 1];
  const daysSince = Math.floor((Date.parse(asOfKey) - Date.parse(lastKey)) / 86400000);
  return lastDay.workout.boulder.rating <= 2 && daysSince < FINGER_RECOVERY_DAYS * 2;
}

// Recommends a workout type for dateKey given the type trained the day before (previousType),
// flexing the fixed weekly schedule around three constraints: never suggest bouldering before
// fingers have recovered, ease off bouldering a bit longer after a session rated rough, and
// avoid repeating the exact same training type two days running.
// Purely a *default* — setWorkoutType always lets the user override it for that day.
function suggestedWorkoutType(dateKey, previousType) {
  const scheduled = state.weeklySchedule[parseKey(dateKey).getDay()];
  // Lifting only: run and climbing days come up open instead of as sessions you're "missing".
  // The weekly schedule itself is untouched, so switching it off brings them straight back.
  if (state.liftingOnly && (scheduled === "run" || scheduled === "boulder")) return null;
  if (!scheduled || scheduled === "rest") return scheduled;

  const fingersRecovered = daysSinceFingerLoadAsOf(dateKey) >= FINGER_RECOVERY_DAYS;
  const goodToBoulder = fingersRecovered && !recentSessionWasRough(dateKey);
  if (scheduled === "boulder" && !goodToBoulder) {
    return previousType === "resistance" ? "run" : "resistance";
  }
  if (scheduled === previousType) {
    const alternatives = ["resistance", "run", "boulder"].filter(t => t !== scheduled);
    return alternatives.find(t => t !== "boulder" || goodToBoulder) || "rest";
  }
  return scheduled;
}

// Turning lifting-only on also clears today's and any later run/climb days the app had
// already laid out, as long as nothing was logged on them.
function clearUntouchedCardioDays() {
  const today = formatDateKey(new Date());
  for (const [key, d] of Object.entries(state.days)) {
    if (key < today || !d.workout) continue;
    const w = d.workout;
    if (w.type !== "run" && w.type !== "boulder") continue;
    const runLogged = w.run && (w.run.miles !== "" || w.run.minutes !== "");
    const coreLogged = (w.core || []).some(ex => ex.sets.length);
    const b = w.boulder || {};
    const climbLogged = b.minutes !== "" || (b.climbs || []).length || (b.grid || []).length || (b.warmupDone || []).some(Boolean);
    if (runLogged || coreLogged || climbLogged || w.startedAt || w.durationMinutes != null) continue;
    w.type = null;
    w.core = [];
    d.scheduledActivity = null;
  }
}

function renderPullSuggestion(day) {
  if (state.liftingOnly) return ""; // a climbing tip, and climbing's on pause
  if (day.workout.type !== "resistance" && day.workout.type !== "run") return "";
  if (daysSinceFingerLoad() < FINGER_RECOVERY_DAYS) return "";
  return `
    <div class="card">
      <h2>Climbing strength</h2>
      <div class="meal-item-macro">Good day to tack on some pulling work: 3-5 sets of weighted pull-ups (bar), or 3×8-10 cable rows/lat pulldowns — bar/machine grips only, skip the block so fingers stay recovered.</div>
      <div class="meal-item-macro" style="margin-top:8px;">Balance it out: a few sets of push-ups, tricep pushdowns, or band external rotations — climbers tend to overdevelop pull vs. push, and that imbalance is what drives elbow tendinopathy.</div>
    </div>
  `;
}

// Current/longest streak of logging any food at all, across every day (not just scheduled
// training days) — mirrors climbingStreaks() but for daily nutrition logging habit.
function nutritionLoggingStreaks() {
  const startDate = parseKey(state.meta.startDate);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const hits = [];
  for (let d = new Date(startDate); d <= today; d.setDate(d.getDate() + 1)) {
    const day = state.days[formatDateKey(d)];
    hits.push(!!(day && Object.values(day.meals).some(meal => Object.values(meal).some(qty => qty > 0))));
  }
  let longest = 0, running = 0;
  for (const h of hits) {
    if (h) { running++; longest = Math.max(longest, running); }
    else running = 0;
  }
  let current = 0;
  for (let i = hits.length - 1; i >= 0; i--) {
    if (hits[i]) current++; else break;
  }
  return { current, longest };
}

// Header row for a card that can be collapsed to just its title — persisted per-user
// in state.collapsedCards so density preference sticks across days/sessions.
const CHEVRON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`;
const PLAY_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>`;

function collapsibleCardHeader(cardId, title, summary = "") {
  const collapsed = !!state.collapsedCards[cardId];
  return `<div class="row card-header-row" data-action="toggleCardCollapse" data-card="${cardId}"><h2 style="margin:0;">${title}</h2>${summary ? `<span class="card-summary">${summary}</span>` : ""}<span class="collapse-chevron ${collapsed ? "" : "open"}">${CHEVRON_SVG}</span></div>`;
}


function renderGymPicker(compact) {
  const gyms = gymList();
  return `<div class="gym-picker ${compact ? "compact" : ""}">${gyms.map(g => `<button class="gym-chip ${g.id === activeGym().id ? "active" : ""}" data-action="setGym" data-gym="${g.id}">${g.name}</button>`).join("")}</div>`;
}

// Moving gyms before anything's logged lays the day out again for the new place's gear. Once
// sets are in, the day stays as it is — swap single exercises by hand.
function relayDayForGym(day) {
  if (!day || day.workout.type !== "resistance" || !day.workout.exercises.length || dayHasLoggedSets(day)) return;
  const routine = routineForDay(day);
  if (!isBlock(routine)) return;
  const keep = day.workout.exercises.filter(e => e.quickAdd || e.extra);
  setDayRoutine(day, routine, viewDate);
  day.workout.exercises.push(...keep);
}

function renderBlockSwapSheet(ex, exIdx, cfg, routine) {
  const baseName = cfg.swapFor || ex.name;
  const options = [];
  if (cfg.swapFor) options.push({ name: baseName, note: "the plan's exercise", gear: BLOCK_GEAR[baseName] || [] });
  for (const a of BLOCK_SWAPS[baseName] || []) if (a.name !== ex.name) options.push({ name: a.name, note: a.cue, gear: a.gear });
  const rows = options.map(o => {
    const ok = hasGear(o.gear);
    const missing = (o.gear || []).filter(g => !ownsEquipment(g)).map(g => (EQUIPMENT_OPTIONS.find(x => x.id === g) || { label: g }).label.split(" (")[0].toLowerCase());
    return `<button class="swap-option ${ok ? "" : "unavailable"}" ${ok ? `data-action="blockSwapTo" data-ex="${exIdx}" data-name="${o.name}"` : "disabled"}>
      <span class="swap-name">${o.name}</span>
      <span class="swap-note">${ok ? o.note : `Needs ${missing.join(", ")} — not at ${activeGym().name}`}</span>
    </button>`;
  }).join("");
  return `<div class="swap-sheet">
    <div class="row"><strong>Swap ${shortExerciseName(ex.name)} for…</strong><button class="icon-btn" data-action="toggleBlockSwap" data-ex="${exIdx}" aria-label="Close">✕</button></div>
    <div class="meal-item-macro" style="margin:2px 0 8px;">Same sets, reps and rest. A swap progresses on its own history${loggedSets(ex).length ? " — sets logged so far are cleared" : ""}.</div>
    ${rows || `<div class="empty-state">No alternatives for this one.</div>`}
  </div>`;
}

// ---------- Exercise library (text only) ----------
//
// 1,324 exercises from the MIT-licensed exercises dataset (ExerciseDB v1): name, body part,
// equipment, target and secondary muscles, and step-by-step instructions. It's one file,
// fetched the first time the page opens and kept by the service worker for offline.

let libraryData = null; // { exercises: [...] } once loaded
let libraryLoading = false;
let libraryQuery = "";
let libraryPart = "all";
let libraryGymOnly = true;
let libraryOpen = null; // id of the expanded exercise
let libraryLimit = 50;

const LIBRARY_PARTS = [
  ["all", "All", null], ["chest", "Chest", ["chest"]], ["back", "Back", ["back"]], ["shoulders", "Shoulders", ["shoulders", "neck"]],
  ["arms", "Arms", ["upper arms", "lower arms"]], ["legs", "Legs", ["upper legs", "lower legs"]], ["core", "Core", ["waist"]], ["cardio", "Cardio", ["cardio"]],
];

// The library's target muscle -> the groups "sets per muscle" counts.
const LIBRARY_TARGET_GROUP = {
  pectorals: "Chest", lats: "Back", "upper back": "Back", traps: "Back", spine: "Back", "levator scapulae": "Back",
  delts: "Shoulders", biceps: "Biceps", triceps: "Triceps", quads: "Quads", hamstrings: "Hamstrings",
  glutes: "Glutes", abductors: "Glutes", adductors: "Quads", calves: "Calves", abs: "Abs", "serratus anterior": "Abs",
};

function loadLibrary() {
  if (libraryData || libraryLoading) return;
  libraryLoading = true;
  fetch("library.json").then(r => r.json()).then(d => { libraryData = d; }).catch(() => { libraryData = { exercises: [], failed: true }; })
    .finally(() => { libraryLoading = false; if (currentTab === "workouts" && workoutsPage === "library") render(); });
}

function libraryMatches() {
  if (!libraryData) return [];
  const q = libraryQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const parts = (LIBRARY_PARTS.find(p => p[0] === libraryPart) || [])[2];
  const hits = libraryData.exercises.filter(e =>
    (!parts || parts.includes(e.bp)) &&
    (!libraryGymOnly || e.g.every(ownsEquipment)) &&
    q.every(w => (e.n + " " + e.t + " " + e.eq + " " + e.s.join(" ")).toLowerCase().includes(w)));
  if (!q.length) return hits;
  // Name matches first (every word in the name, then most words in the name), then the rest.
  const score = e => { const n = e.n.toLowerCase(); const inName = q.filter(w => n.includes(w)).length; return (inName === q.length ? 100 : 0) + inName * 10 + (q.some(w => e.t.includes(w)) ? 1 : 0); };
  return hits.map(e => [score(e), e]).sort((a, b) => b[0] - a[0] || a[1].n.localeCompare(b[1].n)).map(x => x[1]);
}

function renderLibrary() {
  loadLibrary();
  if (!libraryData) return `<div class="card"><div class="empty-state">Loading the library…</div></div>`;
  if (libraryData.failed) return `<div class="card"><div class="empty-state">Couldn't load the library — check your connection and open this page again.</div></div>`;
  const all = libraryMatches();
  const shown = all.slice(0, libraryLimit);
  const today = formatDateKey(new Date());
  const onToday = new Set(((state.days[today] || {}).workout || { exercises: [] }).exercises.map(e => e.name));
  return `
    <input type="text" class="search-input" placeholder="Search ${libraryData.exercises.length.toLocaleString()} exercises…" data-action="filterLibrary" value="${libraryQuery.replace(/"/g, "&quot;")}">
    <div class="chip-row">${LIBRARY_PARTS.map(([id, label]) => `<button class="gym-chip ${libraryPart === id ? "active" : ""}" data-action="libraryPart" data-part="${id}">${label}</button>`).join("")}</div>
    <label class="check-row" style="margin:2px 0 10px;"><input type="checkbox" data-action="libraryGymOnly" ${libraryGymOnly ? "checked" : ""}><span>Only what ${activeGym().name} has</span></label>
    <div class="meal-item-macro" style="margin:0 2px 8px;">${all.length.toLocaleString()} exercise${all.length === 1 ? "" : "s"}</div>
    <div class="card list-card">${shown.length ? shown.map(e => {
      const open = libraryOpen === e.id;
      const history = open ? collectExerciseHistory(e.n) : [];
      const last = history[history.length - 1];
      const missing = e.g.filter(g => !ownsEquipment(g)).map(g => g.startsWith("other:") ? g.slice(6) : ((EQUIPMENT_OPTIONS.find(x => x.id === g) || { label: g }).label.split(" (")[0].toLowerCase()));
      return `
        <button class="list-row ${open ? "open" : ""}" data-action="toggleLibraryItem" data-id="${e.id}">
          <span><strong>${e.n}</strong><span class="list-sub">${cap(e.t)} · ${e.eq}${missing.length ? ` · <span style="color:var(--warn);">needs ${missing.join(", ")}</span>` : ""}</span></span>${CHEVRON_SVG}
        </button>
        ${open ? `<div class="library-detail">
          <div class="lib-muscles"><span class="next-chip">${cap(e.t)}</span>${e.s.map(m => `<span class="next-chip dim">${m}</span>`).join("")}</div>
          ${e.st.length ? `<ol class="lib-steps">${e.st.map(x => `<li>${x}</li>`).join("")}</ol>` : ""}
          ${last ? `<div class="meal-item-macro" style="margin-bottom:8px;">You last did it ${niceDate(last.dateKey)}: ${last.weight ? `${toDisplayWeight(last.weight)} ${state.weightUnit}` : "bodyweight"} × ${last.reps}.</div>` : ""}
          <div class="row" style="gap:8px;">
            <a class="btn secondary" href="${demoUrl(e.n)}" target="_blank" rel="noopener" style="flex:1; text-align:center;">▶ Watch a demo</a>
            ${onToday.has(e.n) ? `<button class="btn secondary" disabled style="flex:1;">On today ✓</button>` : `<button class="btn" data-action="libraryAddToday" data-id="${e.id}" style="flex:1;">Add to today</button>`}
          </div>
        </div>` : ""}`;
    }).join("") : `<div class="empty-state">Nothing matches${libraryGymOnly ? ` — try turning off "Only what ${activeGym().name} has"` : ""}.</div>`}
    ${all.length > shown.length ? `<button class="text-link" data-action="libraryMore">Show more (${(all.length - shown.length).toLocaleString()} left)</button>` : ""}</div>
    <div class="meal-item-macro" style="margin:4px 4px 0;">Exercise text: exercises-dataset by Hasan Emir Yıldırım, from ExerciseDB (MIT licence).</div>`;
}

function cap(x) { return x ? x.charAt(0).toUpperCase() + x.slice(1) : ""; }

// ---------- Workout mode: the session, full screen, one exercise (or superset) at a time ----------
//
// It's a view over the same day.workout the Today card logs into: every page reuses the normal
// exercise renderers, so progression, supersets, warm-ups, the cardio timer and the rest timer
// all behave exactly as they do inline. Closing it (▾) just hides it — the session carries on.

function loadSessionView() {
  try { return JSON.parse(localStorage.getItem("ledgeSessionView")) || null; } catch (e) { return null; }
}
function saveSessionView() {
  try {
    if (sessionView) localStorage.setItem("ledgeSessionView", JSON.stringify(sessionView));
    else localStorage.removeItem("ledgeSessionView");
  } catch (e) { /* private mode: the view just won't survive a reload */ }
}

// Pages: the warm-up (block days), then each exercise — back-to-back superset partners share a
// page — then "finish strong" (the add-ons and quick add).
function sessionPages(day) {
  const w = day.workout;
  const routine = routineForDay(day);
  const pages = [];
  if (isBlock(routine) && (routine.warmup || []).length) pages.push({ kind: "warmup", label: "W", title: "Warm-up" });
  const cfgOf = ex => (ex.quickAdd || ex.extra) ? null : blockConfig(routine, ex.name);
  for (let i = 0; i < w.exercises.length;) {
    const cfg = cfgOf(w.exercises[i]);
    let j = i + 1;
    if (cfg && cfg.superset) while (j < w.exercises.length && (cfgOf(w.exercises[j]) || {}).superset === cfg.superset) j++;
    const idxs = Array.from({ length: j - i }, (_, k) => i + k);
    pages.push({ kind: "ex", idxs, label: String(pages.filter(p => p.kind === "ex").length + 1), title: idxs.map(k => shortExerciseName(w.exercises[k].name)).join(" + ") });
    i = j;
  }
  pages.push({ kind: "extras", label: "+", title: "Finish strong" });
  return pages;
}

function sessionPageDone(day, page) {
  if (page.kind === "warmup") {
    const done = blockDayProgress(day).warmupDone;
    return (routineForDay(day).warmup || []).every((_, i) => done[i]);
  }
  if (page.kind === "ex") return page.idxs.every(i => { const ex = day.workout.exercises[i]; return ex.sets.length && loggedSets(ex).length >= ex.sets.length; });
  return false;
}

// The set that comes next, in session order — superset partners alternate (the one with fewer
// sets logged goes next). E.g. "Bench Press · set 3 · 155 lb × 8".
function nextSetUp(day) {
  if (!day) return null;
  const pages = sessionPages(day).filter(p => p.kind === "ex");
  for (const page of pages) {
    const open = page.idxs.map(i => day.workout.exercises[i]).filter(ex => ex.sets.some(st => !(Number(st.reps) > 0)));
    if (!open.length) continue;
    const ex = open.reduce((a, b) => loggedSets(b).length < loggedSets(a).length ? b : a);
    const sIdx = ex.sets.findIndex(st => !(Number(st.reps) > 0));
    const st = ex.sets[sIdx];
    const w = Number(st.weight) > 0 ? `${toDisplayWeight(st.weight)} ${state.weightUnit} × ` : "";
    const reps = st.target ? `${st.target}` : "";
    return `${shortExerciseName(ex.name)} · set ${sIdx + 1}${w || reps ? ` · ${w}${reps}` : ""}`;
  }
  return null;
}

function sessionSetCounts(day) {
  const ex = day.workout.exercises;
  return { done: ex.reduce((n, e) => n + loggedSets(e).length, 0), total: ex.reduce((n, e) => n + (e.sets || []).length, 0) };
}

function sessionElapsedSeconds(day) {
  const w = day.workout;
  if (w.startedAt) return (Date.now() - w.startedAt) / 1000;
  return w.durationMinutes != null ? w.durationMinutes * 60 : 0;
}

function ensureSessionClock() {
  if (sessionClockId) return;
  sessionClockId = setInterval(() => {
    const el = document.getElementById("session-clock");
    if (!el || !sessionView) { clearInterval(sessionClockId); sessionClockId = null; return; }
    const d = state.days[sessionView.dateKey];
    if (d) el.textContent = formatMMSS(sessionElapsedSeconds(d));
  }, 1000);
}

function openSession(dateKey) {
  const day = getOrCreateDay(dateKey);
  const w = day.workout;
  if (!w.startedAt && w.durationMinutes == null) w.startedAt = Date.now();
  const pages = sessionPages(day);
  let page = pages.findIndex(p => p.kind !== "extras" && !sessionPageDone(day, p));
  if (page === -1) page = 0;
  sessionView = { dateKey, page };
  saveSessionView();
  saveState();
}

function closeSession() {
  sessionView = null;
  saveSessionView();
  extraPanelOpen = false;
  if (!restTimerIntervalId && !timerIntervalId) releaseWakeLock(true);
}

function finishSession(day) {
  const w = day.workout;
  if (workoutTimerIntervalId) { clearInterval(workoutTimerIntervalId); workoutTimerIntervalId = null; }
  if (w.startedAt) {
    let minutes = (Date.now() - w.startedAt) / 60000;
    if (minutes > WORKOUT_TIMER_SANITY_MINUTES) {
      const answer = prompt(`The timer ran ${Math.round(minutes)} min — probably left running. How many minutes did you actually train? (Cancel keeps ${Math.round(minutes)}.)`, "60");
      const fixed = Number(answer);
      if (answer !== null && fixed > 0) minutes = fixed;
    }
    w.durationMinutes = Math.round(minutes * 10) / 10;
    w.startedAt = null;
  }
  w.routinePinned = true;
  sessionView = { ...sessionView, summary: true };
  saveSessionView();
  saveState();
  if (!timerIntervalId) releaseWakeLock(true);
}

// What each lift does next time, from the same engine that will prescribe it.
function sessionNextTimeLines(day) {
  const routine = routineForDay(day);
  if (!isBlock(routine)) return [];
  const nextKey = addDays(viewDate, 1);
  const out = [];
  for (const ex of day.workout.exercises) {
    if (ex.quickAdd || ex.extra || !loggedSets(ex).length) continue;
    const cfg = blockConfig(routine, ex.name);
    if (!cfg || isCardioKind(cfg.kind) || cfg.kind === "hangboard") continue;
    const p = blockPrescription(cfg, nextKey);
    const w = blockWeightText(p.weightKg, cfg);
    const line = p.status === "up" ? { icon: "↑", text: `Up to ${w}`, good: true }
      : p.status === "hold" ? { icon: "=", text: `Holds at ${w} (maintenance)` }
      : p.status === "maxed" ? { icon: "=", text: `${w} — heaviest dumbbell, slow it down` }
      : p.status === "top" ? { icon: "↑", text: "Top of the range — add weight", good: true }
      : { icon: "→", text: `${w} again — beat today's reps` };
    out.push({ name: shortExerciseName(ex.name), ...line });
  }
  return out;
}

function renderSessionSummary(day) {
  const routine = routineForDay(day);
  const { done } = sessionSetCounts(day);
  const minutes = Math.round(sessionElapsedSeconds(day) / 60);
  let volume = 0;
  for (const ex of day.workout.exercises) for (const st of loggedSets(ex)) volume += (Number(toDisplayWeight(st.weight)) || 0) * (Number(st.reps) || 0);
  const lines = sessionNextTimeLines(day);
  return `
    <div class="session-summary">
      <div class="summary-check">✓</div>
      <div class="summary-title">${routine.name || "Workout"} done</div>
      <div class="summary-sub">${niceDate(viewDate)}</div>
      <div class="summary-tiles">
        <div class="summary-tile"><div class="tile-num">${minutes}</div><div class="tile-label">minutes</div></div>
        <div class="summary-tile"><div class="tile-num">${done}</div><div class="tile-label">sets</div></div>
        <div class="summary-tile"><div class="tile-num">${volume >= 10000 ? (volume / 1000).toFixed(1) + "k" : Math.round(volume).toLocaleString()}</div><div class="tile-label">${state.weightUnit} lifted</div></div>
      </div>
      ${lines.length ? `
        <div class="card" style="text-align:left;">
          <h2>Next time</h2>
          ${lines.map(l => `<div class="next-line"><span class="next-icon ${l.good ? "good" : ""}">${l.icon}</span><span class="next-name">${l.name}</span><span class="next-what">${l.text}</span></div>`).join("")}
        </div>` : ""}
      <button class="btn" data-action="sessionDone" style="width:100%; padding:15px; font-size:16px;">Done</button>
      <button class="text-link" data-action="sessionReopen">Back to the session</button>
    </div>`;
}

function renderSessionView(day) {
  if (sessionView.summary) return renderSessionSummary(day);
  const routine = routineForDay(day);
  const pages = sessionPages(day);
  const pageIdx = Math.min(sessionView.page || 0, pages.length - 1);
  const page = pages[pageIdx];
  const { done, total } = sessionSetCounts(day);
  ensureSessionClock();
  let body = "";
  if (page.kind === "warmup") {
    body = (routine.cardio ? "" : `<div class="gym-row"><span class="gym-label">Training at</span>${renderGymPicker(true)}</div>`) + renderStrongLiftsRoutinePicker(day, routine) + renderBlockHeader(routine) + renderBlockWarmup(day, routine);
  } else if (page.kind === "ex") {
    const htmls = day.workout.exercises.map((ex, i) => page.idxs.includes(i) ? renderWorkoutExercise(day, routine, ex, i) : "");
    body = groupSupersets(routine, page.idxs.map(i => day.workout.exercises[i]), page.idxs.map(i => htmls[i]));
  } else {
    extraPanelOpen = true;
    body = `<div class="meal-item-macro" style="margin-bottom:10px;">Time left over? Add something — or tap Finish.</div>` + renderExtraPanel(day) + renderQuickAddExercise();
  }
  const last = pageIdx === pages.length - 1;
  return `
    <div class="session-top">
      <div class="session-bar">
        <button class="round-btn" data-action="sessionMinimize" aria-label="Minimize"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></button>
        <div class="session-heading">
          <div class="session-name">${routine.short || routine.name || "Workout"}</div>
          <div class="session-meta"><span id="session-clock">${formatMMSS(sessionElapsedSeconds(day))}</span> · ${done}/${total} sets</div>
        </div>
        <button class="btn session-finish" data-action="sessionFinish">Finish</button>
      </div>
      <div class="session-progress"><div style="width:${total ? Math.round(done / total * 100) : 0}%"></div></div>
      <div class="session-pills">
        ${pages.map((p, i) => `<button class="session-pill ${i === pageIdx ? "current" : ""} ${sessionPageDone(day, p) ? "done" : ""}" data-action="sessionPage" data-page="${i}" aria-label="${p.title}">${sessionPageDone(day, p) && i !== pageIdx ? "✓" : p.label}</button>`).join("")}
      </div>
    </div>
    <div class="session-page">
      ${page.kind === "ex" ? "" : `<div class="session-page-title">${page.title}</div>`}
      ${body}
    </div>
    ${(sessionNavHtml = `<div class="session-nav">
      <button class="btn secondary" data-action="sessionPage" data-page="${pageIdx - 1}" ${pageIdx === 0 ? "disabled" : ""}>Back</button>
      ${last
        ? `<button class="btn" data-action="sessionFinish">Finish workout</button>`
        : `<button class="btn" data-action="sessionPage" data-page="${pageIdx + 1}">Next: ${pages[pageIdx + 1].title}</button>`}
    </div>`) && ""}
  `;
}

// ---------- Other activities: workouts outside the plan ----------
//
// day.activities = [{ name, minutes, effort, run: { miles, minutes }, exercises: [{ name, sets, value, unit }] }]
// Kept apart from day.workout, so they sit alongside a normal session and never move the
// program's rotation. They count toward the week strip, the day's calories and sets per muscle.

let activityDraft = null; // { dateKey, index (null = new), ...fields } while the form is open

// Run time is minutes plus seconds (seconds optional, so older entries in whole minutes still work).
function runTotalMinutes(run) {
  return run ? (Number(run.minutes) || 0) + (Number(run.seconds) || 0) / 60 : 0;
}
function formatRunTime(run) {
  const total = Math.round(runTotalMinutes(run) * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
function formatPace(run) {
  const mi = Number(run.miles) || 0;
  if (!mi) return "";
  const sec = Math.round(runTotalMinutes(run) * 60 / mi);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

function blankActivity() {
  return { name: "", minutes: "", effort: "moderate", run: { miles: "", minutes: "" }, exercises: [] };
}

function pastActivities() {
  const out = [];
  for (const k of Object.keys(state.days).sort().reverse()) for (const a of state.days[k].activities || []) out.push({ dateKey: k, a });
  return out;
}

function activitySummary(a) {
  const bits = [];
  if (Number(a.minutes) > 0) bits.push(`${a.minutes} min`);
  if (a.effort) bits.push(a.effort);
  if (a.run && Number(a.run.miles) > 0) bits.push(`${a.run.miles} mi${runTotalMinutes(a.run) > 0 ? ` in ${formatRunTime(a.run)} (${formatPace(a.run)}/mi)` : ""}`);
  return bits.join(" · ");
}

function activityExerciseText(x) {
  const sets = Number(x.sets) || 1;
  const v = x.value === "" || x.value == null ? "" : x.value;
  return `${x.name}${v !== "" ? ` ${sets > 1 ? `${sets}×` : ""}${v}${x.unit === "sec" ? "s" : ""}` : sets > 1 ? ` ×${sets}` : ""}`;
}

// Calories for the day's other activities: the effort's MET for its minutes, and a run inside it
// at its own pace (taken out of the minutes so it isn't counted twice).
function activitiesCalories(day, weightKg) {
  let kcal = 0;
  for (const a of day.activities || []) {
    const total = Number(a.minutes) || 0;
    const runMin = runTotalMinutes(a.run), runMi = Number(a.run && a.run.miles) || 0;
    if (runMin > 0 && runMi > 0) kcal += kcalFromMET(runningMET(runMi / (runMin / 60)), weightKg, runMin);
    kcal += kcalFromMET(ACTIVITY_MET[a.effort] || ACTIVITY_MET.moderate, weightKg, Math.max(0, total - runMin));
  }
  return kcal;
}

function renderActivities(day) {
  const list = day.activities || [];
  const editing = activityDraft && activityDraft.dateKey === viewDate;
  const cards = list.map((a, i) => editing && activityDraft.index === i ? "" : `
    <div class="card activity-card">
      <div class="row">
        <div style="min-width:0;"><div class="next-eyebrow">Other activity</div><h3 style="margin:2px 0 0;">${escapeHtml(a.name || "Workout")}</h3></div>
        <div style="display:flex; gap:6px; flex-shrink:0;">
          <button class="swap-btn" data-action="actEdit" data-i="${i}">Edit</button>
          <button class="icon-btn" data-action="actDelete" data-i="${i}" aria-label="Delete">✕</button>
        </div>
      </div>
      <div class="meal-item-macro" style="margin-top:4px;">${activitySummary(a)}</div>
      ${(a.exercises || []).length ? `<div class="next-list" style="margin:10px 0 0;">${a.exercises.map(x => `<span class="next-chip">${escapeHtml(activityExerciseText(x))}</span>`).join("")}</div>` : ""}
    </div>`).join("");
  return cards + (editing ? renderActivityEditor() : `
    <button class="list-row add-activity" data-action="actOpen">
      <span><strong>+ Log other activity</strong><span class="list-sub">A workout outside the plan — group PT, a run, a hike. Doesn't change your program.</span></span>${CHEVRON_SVG}
    </button>`);
}

function renderActivityEditor() {
  const d = activityDraft;
  const repeats = d.index == null && !d.name ? [...new Map(pastActivities().map(p => [p.a.name, p])).values()].filter(p => p.a.name).slice(0, 4) : [];
  const names = [...new Set([...ACTIVITY_EXERCISE_SUGGESTIONS, ...pastActivities().flatMap(p => (p.a.exercises || []).map(x => x.name))])];
  return `
    <div class="card activity-editor">
      <h2>${d.index == null ? "Log other activity" : "Edit activity"}</h2>
      ${repeats.length ? `<div class="meal-item-macro" style="margin:-4px 0 6px;">Same as before:</div><div class="chip-row">${repeats.map(p => `<button class="gym-chip" data-action="actRepeat" data-date="${p.dateKey}" data-name="${escapeHtml(p.a.name)}">${escapeHtml(p.a.name)}</button>`).join("")}</div>` : ""}
      <div class="field"><label>What was it?</label><input type="text" data-action="actField" data-field="name" placeholder="e.g. Work group PT" value="${escapeHtml(d.name)}"></div>
      <div class="field"><label>Minutes</label><input type="number" inputmode="numeric" data-action="actField" data-field="minutes" placeholder="45" value="${d.minutes}"></div>
      <div class="field"><label>How hard</label>
        <div class="toggle-pill">${["easy", "moderate", "hard"].map(e => `<button data-action="actEffort" data-effort="${e}" class="${d.effort === e ? "active" : ""}">${cap(e)}</button>`).join("")}</div>
      </div>
      <h3 style="margin:14px 0 6px;">Run <span class="flow-sub">optional</span></h3>
      <div class="two-col">
        <div class="field"><label>Miles</label><input type="number" inputmode="decimal" step="0.01" data-action="actField" data-field="runMiles" value="${d.run.miles}"></div>
        <div class="field"><label>Time (min : sec)</label><div class="time-pair"><input type="number" inputmode="numeric" placeholder="min" data-action="actField" data-field="runMinutes" value="${d.run.minutes}"><span>:</span><input type="number" inputmode="numeric" placeholder="sec" min="0" max="59" data-action="actField" data-field="runSeconds" value="${d.run.seconds ?? ""}"></div></div>
      </div>
      <h3 style="margin:14px 0 6px;">Exercises <span class="flow-sub">optional — count toward sets per muscle</span></h3>
      <datalist id="activity-ex-names">${names.map(n => `<option value="${escapeHtml(n)}">`).join("")}</datalist>
      ${d.exercises.map((x, i) => `
        <div class="act-ex">
          <input type="text" list="activity-ex-names" data-action="actExField" data-i="${i}" data-field="name" placeholder="Exercise" value="${escapeHtml(x.name)}">
          <div class="act-ex-row">
            <input type="number" inputmode="numeric" data-action="actExField" data-i="${i}" data-field="sets" placeholder="sets" value="${x.sets}">
            <span class="act-x">×</span>
            <input type="number" inputmode="numeric" data-action="actExField" data-i="${i}" data-field="value" placeholder="${x.unit === "sec" ? "sec" : "reps"}" value="${x.value}">
            <div class="toggle-pill act-unit">${["reps", "sec"].map(u => `<button data-action="actExUnit" data-i="${i}" data-unit="${u}" class="${x.unit === u ? "active" : ""}">${u}</button>`).join("")}</div>
            <button class="remove-set" data-action="actRemoveEx" data-i="${i}" aria-label="Remove">✕</button>
          </div>
        </div>`).join("")}
      <button class="btn secondary" data-action="actAddEx" style="width:100%; margin-top:4px;">+ Add exercise</button>
      <div class="row" style="gap:8px; margin-top:14px;">
        <button class="btn secondary" data-action="actCancel" style="flex:1;">Cancel</button>
        <button class="btn" data-action="actSave" style="flex:2;">Save</button>
      </div>
    </div>`;
}

function escapeHtml(v) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// What the form holds, cleaned for saving: blank exercise rows dropped, numbers as numbers.
function cleanActivity(d) {
  const num = v => (v === "" || v == null || isNaN(Number(v)) ? "" : Number(v));
  return {
    name: String(d.name || "").trim() || "Workout",
    minutes: num(d.minutes),
    effort: d.effort || "moderate",
    run: { miles: num(d.run.miles), minutes: num(d.run.minutes), seconds: num(d.run.seconds) === "" ? "" : Math.min(59, Math.max(0, num(d.run.seconds))) },
    exercises: d.exercises.filter(x => String(x.name || "").trim()).map(x => ({ name: x.name.trim(), sets: num(x.sets) || 1, value: num(x.value), unit: x.unit === "sec" ? "sec" : "reps" })),
  };
}

// ---------- Today: week strip + "next up" ----------

function dayTrained(d) {
  if (!d || !d.workout) return false;
  if ((d.activities || []).length) return true;
  const w = d.workout;
  if (w.type === "resistance") return dayHasLoggedSets(d);
  if (w.type === "run") return runTotalMinutes(w.run) > 0;
  if (w.type === "boulder") return Number(w.boulder && w.boulder.minutes) > 0 || !!(w.boulder && w.boulder.climbs.length);
  return false;
}

function weekStartKey(dateKey) {
  const dow = (parseKey(dateKey).getDay() + 6) % 7; // Monday = 0
  return addDays(dateKey, -dow);
}

function renderWeekStrip() {
  const today = formatDateKey(new Date());
  const start = weekStartKey(viewDate);
  const keys = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const trained = keys.filter(k => dayTrained(state.days[k])).length;
  const thisWeek = start === weekStartKey(today);
  const label = thisWeek ? "This week" : start === weekStartKey(addDays(today, -7)) ? "Last week"
    : `${parseKey(start).toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${parseKey(keys[6]).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
  return `
    <div class="card">
      <div class="week-head">
        <button class="round-btn" data-action="navWeek" data-delta="-7" aria-label="Previous week"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg></button>
        <button class="week-title text-link" data-action="jumpToday" style="width:auto; padding:4px 8px;">${label}</button>
        <button class="round-btn" data-action="navWeek" data-delta="7" aria-label="Next week">${CHEVRON_SVG}</button>
      </div>
      <div class="week-strip">
        ${keys.map(k => {
          const d = parseKey(k);
          const cls = [k === today && "today", k === viewDate && "selected", dayTrained(state.days[k]) && "trained", k > today && "future"].filter(Boolean).join(" ");
          return `<button class="week-day ${cls}" data-action="pickDay" data-date="${k}">
            <span class="wd">${d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2)}</span>
            <span class="dn">${d.getDate()}</span>
            <span class="dot"></span>
          </button>`;
        }).join("")}
      </div>
      <div class="week-note">${trained ? `${trained} session${trained === 1 ? "" : "s"} ${thisWeek ? "so far this week" : "that week"}` : thisWeek ? "No sessions yet this week" : "No sessions that week"}</div>
    </div>`;
}

// Rough session length: work + rest per set, the cardio timer's own length, plus a warm-up.
function estimateRoutineMinutes(routine) {
  let sec = 300;
  for (const ex of routineExercisesForDay(routine)) {
    if (ex.rounds) { sec += ex.rounds * (ex.work || 0) + (ex.rounds - 1) * (ex.rest || 0); continue; }
    const sets = ex.sets || (ex.accessory && ex.accessory.sets) || 3;
    const rest = ex.superset ? (ex.rest || 90) / 2 : (ex.rest || 120);
    sec += sets * (40 + rest);
  }
  return Math.max(10, Math.round(sec / 300) * 5);
}

function shortExerciseName(name) {
  return name.replace(/\s*\(.*?\)\s*/g, "").replace("Dumbbell", "DB").replace("Overhead Cable Triceps Extension", "Overhead Triceps").replace("Steady Cardio Circuit", "Circuit");
}

function nutritionOn() { return state.trackNutrition !== false; }
function todayCardOn(id) { return !(state.hiddenToday || []).includes(id); }

// "2 of 5 done" for the checklist header — daily items checked today; one-time items vanish once done.
function checklistSummary(day) {
  const items = state.checklistItems || [];
  if (!items.length) return "";
  const daily = items.filter(s => s.recurring);
  const done = daily.filter(s => day.supplements && day.supplements[s.id]).length;
  const oneTime = items.length - daily.length;
  if (daily.length && done === daily.length && !oneTime) return "All done ✓";
  return [daily.length ? `${done}/${daily.length} daily` : "", oneTime ? `${oneTime} to do` : ""].filter(Boolean).join(" · ");
}

function renderNextUpCard(day) {
  const today = formatDateKey(new Date());
  const isToday = viewDate === today;
  const w = day.workout;
  const hasPlan = w.type === "resistance" && w.exercises.length;
  const routine = hasPlan ? routineForDay(day) : nextRoutineFor(viewDate);
  const when = isToday ? "Today" : viewDate < today ? niceDate(viewDate) : niceDate(viewDate);

  if (w.type === "run" || w.type === "boulder") {
    return `<div class="card next-card">
      <div class="next-eyebrow"><span class="status-dot"></span>${when}</div>
      <div class="next-title">${activityLabel(w.type)}</div>
      <div class="next-sub">${workoutStatusLabel(day)}</div>
      <div class="next-actions" style="margin-top:16px;"><button class="btn" data-action="startSession">${PLAY_SVG}Open</button></div>
    </div>`;
  }
  if (!routine) return "";
  const exercises = hasPlan ? w.exercises.filter(e => !e.quickAdd && !e.extra) : routineExercisesForDay(routine);
  const minutes = estimateRoutineMinutes(routine);

  if (hasPlan && dayHasLoggedSets(day)) {
    const total = w.exercises.reduce((n, e) => n + (e.sets || []).length, 0);
    const done = w.exercises.reduce((n, e) => n + loggedSets(e).length, 0);
    const finished = (total && done >= total) || (w.durationMinutes != null && !w.startedAt);
    const pct = total ? Math.min(100, Math.round(done / total * 100)) : 0;
    return `<div class="card next-card">
      <div class="next-eyebrow"><span class="status-dot"></span>${when} · ${finished ? "Done" : "In progress"}</div>
      <div class="next-title">${routine.name}</div>
      <div class="next-sub">${done} of ${total} sets logged${w.durationMinutes ? ` · ${Math.round(w.durationMinutes)} min` : ""}</div>
      <div class="next-progress"><div style="width:${pct}%"></div></div>
      <div class="next-actions">
        <button class="btn ${finished ? "secondary" : ""}" data-action="startSession">${finished ? "View session" : `${PLAY_SVG}Continue`}</button>
      </div>
    </div>`;
  }

  const rest = !w.type || w.type === "rest";
  const cardioOptions = blockIsActive() ? routinePool().filter(r => r.cardio) : [];
  const chips = exercises.slice(0, 6).map(e => `<span class="next-chip">${shortExerciseName(e.name)}</span>`).join("");
  return `<div class="card next-card">
    <div class="next-eyebrow"><span class="status-dot ${rest ? "rest" : ""}"></span>${rest ? `${when} · Rest day — next up` : `${when}`}</div>
    <div class="next-title">${routine.name}</div>
    <div class="next-sub">${exercises.length} exercise${exercises.length === 1 ? "" : "s"} · about ${minutes} min${routine.blockKey ? ` · Week ${blockWeek(viewDate)} of ${BLOCK_WEEKS}` : ""}</div>
    <div class="next-list">${chips}${exercises.length > 6 ? `<span class="next-chip">+${exercises.length - 6}</span>` : ""}</div>
    ${routine.cardio ? "" : `<div class="gym-row"><span class="gym-label">Training at</span>${renderGymPicker(true)}</div>`}
    <div class="next-actions">
      <button class="btn ${rest ? "secondary" : ""}" data-action="startSession">${PLAY_SVG}${rest ? "Train anyway" : "Start"}</button>
    </div>
    ${cardioOptions.length && !routine.cardio ? `<div class="cardio-offer"><span>Or cardio, if you'd rather:</span>${cardioOptions.map(c => `<button class="gym-chip" data-action="startCardioSession" data-routine="${c.id}">${c.short || c.name}</button>`).join("")}</div>` : ""}
  </div>`;
}

// Start (the nav button, or the card): lays the session out if it isn't yet, opens the
// workout card and brings it into view.
function startSessionOn(dateKey) {
  viewDate = dateKey;
  currentTab = "today";
  const day = getOrCreateDay(dateKey);
  if (!day.workout.type || day.workout.type === "rest") day.workout.type = "resistance";
  if (day.workout.type === "resistance" && day.workout.exercises.length === 0) populateResistanceExercises(day, dateKey);
  state.collapsedCards.workout = false;
  if (day.workout.type === "resistance") {
    openSession(dateKey);
    render();
    window.scrollTo(0, 0);
    return;
  }
  saveState();
  render();
  requestAnimationFrame(() => {
    const card = document.getElementById("workout-card");
    if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

function renderStretchingCard(day) {
  const stretches = day.stretchIds.map(id => STRETCH_LIBRARY.find(s => s.id === id)).filter(Boolean);
  if (!stretches.length) return "";
  const doneCount = stretches.filter(s => day.stretchesDone[s.id]).length;
  return `
    <div class="card">
      ${collapsibleCardHeader("stretching", "Stretching")}
      ${state.collapsedCards.stretching ? "" : `
      <div class="meal-item-macro" style="margin-top:10px; margin-bottom:8px;">${doneCount}/${stretches.length} done — ${STRETCH_HOLD_SECONDS}s each. Rotates daily so it's not the same 10 every time.</div>
      ${stretches.map(s => {
        const done = !!day.stretchesDone[s.id];
        const running = stretchTimerId === s.id;
        return `
        <div class="meal-item">
          <button class="todo-check ${done ? "checked" : ""}" data-action="toggleStretchDone" data-id="${s.id}"></button>
          <div class="todo-label">${s.label}<div class="meal-item-macro">${s.cue}</div></div>
          ${running
            ? `<span class="meal-item-macro" id="stretch-clock-${s.id}" style="font-weight:600; color:var(--text); flex-shrink:0;">${stretchTimerRemaining}s</span>`
            : `<button class="btn secondary" data-action="startStretchTimer" data-id="${s.id}" style="flex-shrink:0;">Start</button>`}
        </div>
        `;
      }).join("")}
      `}
    </div>
  `;
}

function renderToday(day) {
  const totals = dayTotals(day);
  const calTarget = calorieTargetFor(day) ?? (isTrainingDay(day) ? state.targets.calTrain : state.targets.calRest);
  const { protein: proteinTarget, fat: fatTarget, carbs: carbsTarget } = macroTargetsFor(day, calTarget);
  const waterTarget = waterTargetFor(day.workout.type);
  const waterOz = day.water.oz || 0;
  const waterTargetOzMin = waterTarget.min * BOTTLE_OZ;
  const waterTargetOzMax = waterTarget.max * BOTTLE_OZ;
  const waterPct = Math.min(100, Math.round((waterOz / waterTargetOzMax) * 100));

  const activityBadgeClass = day.workout.type || "rest";

  const rings = [
    { label: "cal", value: Math.round(totals.cal), target: calTarget, mode: "budget", suffix: "" },
    { label: "protein", value: Math.round(totals.protein), target: proteinTarget, mode: "floor", suffix: "g" },
    { label: "carbs", value: Math.round(totals.carbs), target: carbsTarget, mode: "budget", suffix: "g" },
    { label: "fat", value: round1(totals.fat), target: fatTarget, mode: "budget", suffix: "g" },
  ].map(r => ({ ...r, color: macroStatusColor((r.value / r.target) * 100, r.mode) }));

  const isToday = viewDate === formatDateKey(new Date());

  const nothingEaten = totals.cal === 0;
  const ringColor = r => nothingEaten ? "var(--text-dim)" : r.color;
  const workoutSummary = !day.workout.type || day.workout.type === "rest" ? "Rest" : workoutStatusLabel(day);
  const nutritionCard = `
    <div class="card">
      ${collapsibleCardHeader("nutrition", "Nutrition", nothingEaten ? "Nothing logged" : `${Math.round(totals.cal)} / ${calTarget} cal`)}
      ${state.collapsedCards.nutrition ? "" : `
      <div class="ring-row" style="margin-top:12px;">
        ${rings.map(r => `
          <div class="ring-item">
            ${ringSVG((r.value / r.target) * 100, ringColor(r))}
            <div class="ring-value" style="color:${nothingEaten ? "var(--text-dim)" : r.color};">${r.value}/${r.target}${r.suffix}</div>
            <div class="ring-label">${r.label}</div>
          </div>
        `).join("")}
      </div>
      <div class="meal-item-macro" style="margin-top:6px; ${nothingEaten ? "" : `color:${macroStatusColor((totals.fiber / state.targets.fiber) * 100, "floor")};`}">Fiber: ${round1(totals.fiber)}/${state.targets.fiber}g${todayCardOn("steps") ? ` · ${(day.steps || 0).toLocaleString()} steps` : ""}</div>
      `}
    </div>`;

  return `
    <div class="card">
      ${collapsibleCardHeader("checklist", "Daily checklist", checklistSummary(day))}
      ${state.collapsedCards.checklist ? "" : `
      <div class="meal-item-macro" style="margin-bottom:8px; margin-top:10px;">Daily items reset fresh every morning. One-time tasks stick around until you check them off, then they're gone for good.</div>
      ${state.checklistItems.length ? state.checklistItems.map(s => {
        const checkedNow = s.recurring ? !!day.supplements[s.id] : false;
        const checkAction = s.recurring ? "toggleSupplement" : "completeOneTimeItem";
        return `
        <div class="meal-item">
          <button class="todo-check ${checkedNow ? "checked" : ""}" data-action="${checkAction}" data-id="${s.id}"></button>
          <div class="todo-label">${s.label}${s.recurring ? ` <span class="recurring-tag">↻ daily</span>` : ""}</div>
          <button class="remove-set" data-action="removeChecklistItem" data-id="${s.id}">✕</button>
        </div>`;
      }).join("") : `<div class="empty-state">Nothing here yet — add something below</div>`}
      <div class="add-item-row" style="margin-top:8px;">
        <div style="display:flex; gap:8px;">
          <input type="text" id="checklist-input" placeholder="Add an item…" style="flex:1;">
          <button class="btn secondary" data-action="addChecklistItem">Add</button>
        </div>
        <label style="display:flex; align-items:center; gap:6px; margin-top:8px; font-size:12px; color:var(--text-dim);">
          <input type="checkbox" id="checklist-recurring-input" style="width:auto;"> Repeats daily (e.g. meds/supplements)
        </label>
      </div>
      `}
    </div>

    ${renderWeekStrip()}
    ${renderNextUpCard(day)}
    ${renderActivities(day)}

    ${!day.workout.type || day.workout.type === "rest" ? "" : `<div class="card" id="workout-card">
      ${collapsibleCardHeader("workout", "Workout", workoutSummary)}
      ${state.collapsedCards.workout ? "" : `
      <div class="toggle-pill" style="margin-top:12px;">
        ${["rest", "resistance", "run", "boulder"].map(t => `<button data-action="setWorkoutType" data-type="${t}" class="${day.workout.type === t ? "active" : ""}">${activityLabel(t)}</button>`).join("")}
      </div>
      <div style="margin-top:12px;">
        ${renderWorkoutBody(day)}
      </div>
      `}
    </div>`}

    ${renderPullSuggestion(day)}

    <div class="card">
      ${collapsibleCardHeader("body", "Body", day.weightAM ? `${day.weightAM} lb` : "Weigh in")}
      ${state.collapsedCards.body ? "" : `
      <div class="field" style="margin-top:10px;">
        <label>Weight (lb)</label>
        <div class="toggle-pill" style="max-width:160px; margin-bottom:6px;">
          <button data-action="setBodyWeightEntryUnit" data-unit="lb" class="${bodyWeightEntryUnit === "lb" ? "active" : ""}">lb</button>
          <button data-action="setBodyWeightEntryUnit" data-unit="kg" class="${bodyWeightEntryUnit === "kg" ? "active" : ""}">kg</button>
        </div>
        <div class="two-col">
          <div class="field"><label>AM</label><input type="number" inputmode="decimal" step="0.1" data-action="setWeight" data-period="am" value="${day.weightAM ?? ""}"></div>
          <div class="field"><label>PM</label><input type="number" inputmode="decimal" step="0.1" data-action="setWeight" data-period="pm" value="${day.weightPM ?? ""}"></div>
        </div>
      </div>
      <div class="field"><label>Waist (in)</label><input type="number" inputmode="decimal" step="0.1" data-action="setWaist" value="${day.waist ?? ""}"></div>
      <div class="field"><label>Notes</label><textarea data-action="setNotes">${day.notes || ""}</textarea></div>
      `}
    </div>

    ${nutritionOn() ? nutritionCard : ""}

    ${nutritionOn() ? renderMealSwipeCard(day) : ""}

    ${nutritionOn() ? `    <div class="card">
      ${collapsibleCardHeader("water", "Water")}
      ${state.collapsedCards.water ? "" : `
      <div class="meal-item-macro" style="margin-top:10px;">Plain water (and other zero/near-zero-calorie fluids like black coffee or tea) only — juice, shakes, milk, soda, and alcohol are already tracked in your meal log, so they don't need to be counted here too.</div>
      <div class="water-track" style="margin-top:10px;"><div class="water-fill" style="width:${waterPct}%"></div></div>
      <div class="field" style="margin-top:10px;">
        <label>${waterEntryUnit === "ml" ? "Milliliters logged today" : "Ounces logged today"}</label>
        <div class="toggle-pill" style="max-width:160px; margin-bottom:6px;">
          <button data-action="setWaterEntryUnit" data-unit="oz" class="${waterEntryUnit === "oz" ? "active" : ""}">oz</button>
          <button data-action="setWaterEntryUnit" data-unit="ml" class="${waterEntryUnit === "ml" ? "active" : ""}">ml</button>
        </div>
        <input type="number" inputmode="decimal" step="1" data-action="setWaterOz" value="${waterOz}">
      </div>
      <div class="row" style="gap:8px;">
        ${waterEntryUnit === "ml" ? `
        <button class="btn secondary" data-action="waterAddMl" data-ml="250" style="flex:1;">+250 ml</button>
        <button class="btn secondary" data-action="waterAddMl" data-ml="500" style="flex:1;">+500 ml</button>
        <button class="btn secondary" data-action="waterAddMl" data-ml="600" style="flex:1;">+600 ml</button>
        ` : `
        <button class="btn secondary" data-action="waterAdd" data-oz="8" style="flex:1;">+8 oz</button>
        <button class="btn secondary" data-action="waterAdd" data-oz="16" style="flex:1;">+16 oz</button>
        <button class="btn secondary" data-action="waterAdd" data-oz="20" style="flex:1;">+20 oz</button>
        `}
      </div>
      <div class="meal-item-macro" style="margin-top:6px;">target ${waterEntryUnit === "ml" ? `${Math.round(waterTargetOzMin * ML_PER_OZ)}${waterTargetOzMin === waterTargetOzMax ? "" : `-${Math.round(waterTargetOzMax * ML_PER_OZ)}`} ml` : `${waterTargetOzMin}${waterTargetOzMin === waterTargetOzMax ? "" : `-${waterTargetOzMax}`} oz`}${day.workout.type === "boulder" ? " (bumped for bouldering)" : ""}</div>
      `}
    </div>` : ""}

    ${todayCardOn("steps") ? `    <div class="card">
      ${collapsibleCardHeader("steps", "Steps")}
      ${state.collapsedCards.steps ? "" : `
      <div class="field" style="margin-top:10px;">
        <label>From Apple Health</label>
        <input type="number" inputmode="numeric" placeholder="e.g. 8500" data-action="setSteps" value="${day.steps ?? ""}">
      </div>
      <div class="meal-item-macro" style="margin-top:6px;">target ${STEP_TARGET.min.toLocaleString()}-${STEP_TARGET.max.toLocaleString()} steps</div>
      `}
    </div>` : ""}

    ${todayCardOn("stretching") ? renderStretchingCard(day) : ""}

    ${day.completed
      ? `<button class="btn secondary" data-action="reopenDay" style="width:100%; margin-top:4px;">Day closed ✓ — reopen</button>`
      : `<button class="btn secondary" data-action="closeDay" style="width:100%; margin-top:4px;">Close out day</button>`}
    <button class="text-link danger" data-action="clearDay">Clear this day</button>
  `;
}

// Ramp-up warm-up sets (40/60/80% of the working weight) before a barbell lift's
// working sets, rounded to a plate-friendly 2.5 increment.
function warmupSetSuggestions(workingWeightKg) {
  if (!workingWeightKg) return [];
  return [0.4, 0.6, 0.8].map(pct => Math.round((workingWeightKg * pct) / 2.5) * 2.5);
}

function lastSessionFor(name, beforeKey) {
  const rows = collectExerciseHistory(name).filter(r => r.dateKey < beforeKey);
  return rows.length ? rows[rows.length - 1] : null;
}

// Full set-by-set breakdown (not just the top set) from the most recent day this exercise
// was actually logged before beforeKey — powers "fill all sets from last session."
// The last session's logged sets for an exercise, in order, with a weight typed once carried
// to the sets after it — what "last time" means set by set.
function lastSessionSetsFor(name, beforeKey) {
  const keys = Object.keys(state.days).filter(k => k < beforeKey).sort();
  for (let i = keys.length - 1; i >= 0; i--) {
    const d = state.days[keys[i]];
    if (!d.workout || d.workout.type !== "resistance") continue;
    const ex = d.workout.exercises.find(e => e.name === name);
    if (ex && loggedSets(ex).length) return carryWeightsForward(loggedSets(ex));
  }
  return null;
}

// Under each set: what you did on that set last time, and what to aim for now — or, once it's
// logged, how it compares. "Last 150 × 8 → aim 9", "Last 150 × 8 → now 155, aim 6", "+1 vs last".
function setCompareLine(lastSet, st, target, kind, unit) {
  const fmtW = kg => {
    if (kind === "bodyweight") return "BW";
    if (kind === "weighted") return Number(kg) > 0 ? `+${toDisplayWeight(kg)}` : "BW";
    return kg === "" || kg == null ? "" : `${toDisplayWeight(kg)}`;
  };
  const r = v => `${v}${unit === "sec" ? "s" : ""}`;
  const fmt = set => { const w = fmtW(set.weight); return w ? `${w} × ${r(set.reps)}` : r(set.reps); };
  const done = Number(st.reps) > 0;
  if (!lastSet) return done ? "" : `<div class="set-compare">Aim ${r(target)}</div>`;
  const sameWeight = Math.abs((Number(st.weight) || 0) - (Number(lastSet.weight) || 0)) < 0.01;
  if (done) {
    const diff = Number(st.reps) - Number(lastSet.reps);
    const heavier = (Number(st.weight) || 0) > (Number(lastSet.weight) || 0) + 0.01;
    const verdict = heavier ? `<span class="beat">heavier</span>` : !sameWeight ? "" : diff > 0 ? `<span class="beat">+${diff} vs last</span>` : diff === 0 ? "matched last" : `<span class="short">${diff} vs last</span>`;
    return `<div class="set-compare">Last ${fmt(lastSet)}${verdict ? ` · ${verdict}` : ""}</div>`;
  }
  const now = fmtW(st.weight);
  return `<div class="set-compare">Last ${fmt(lastSet)} → ${!sameWeight && now ? `now ${now}, ` : ""}aim <strong>${r(target)}</strong></div>`;
}

function lastFullSessionSets(name, beforeKey) {
  const dateKeys = Object.keys(state.days).filter(k => k < beforeKey).sort();
  for (let i = dateKeys.length - 1; i >= 0; i--) {
    const d = state.days[dateKeys[i]];
    if (d.workout.type !== "resistance") continue;
    const ex = d.workout.exercises.find(e => e.name === name);
    if (ex && loggedSets(ex).length) return loggedSets(ex).map(s => ({ weight: s.weight, reps: s.reps }));
  }
  return null;
}

// ---------- StrongLifts 5x5 engine ----------
//
// Everything below only applies to routines tagged with STRONGLIFTS_PROGRAM. Freeform
// routines keep the rep-range/autoregulation behavior they've always had.

function isStrongLifts(routine) {
  return !!routine && routine.program === STRONGLIFTS_PROGRAM;
}

// The routine's definition of a lift (scheme/increment/start), not the day's copy of it —
// so editing the increment in Workout routines takes effect on today's prescription
// instead of only on workouts created afterward. Returns null for an exercise that isn't
// part of the program (a one-time quick add, or a lift swapped in for today), which falls
// back to the normal rep-range rendering.
function strongLiftsConfig(routine, exName) {
  if (!isStrongLifts(routine)) return null;
  const own = routine.exercises.find(e => e.name === exName && e.scheme);
  if (own) return own;
  // A program lift swapped in from the other workout (bench on a B day) still runs as the
  // program — same history, same prescription — rather than turning into a plain exercise.
  for (const r of state.routines) {
    if (r === routine || !isStrongLifts(r)) continue;
    const other = r.exercises.find(e => e.name === exName && e.scheme);
    if (other) return other;
  }
  return null;
}

function slScheme(cfg) {
  return cfg.scheme || { sets: 5, reps: 5 };
}

// Increments, starting weights and rounding are all expressed in whatever unit is on
// screen, because they're really statements about the plates on the bar: +5 lb (a pair of
// 2.5s) and +2.5 kg (a pair of 1.25s) are the same move, not a converted number.
function slRoundStep() {
  return STRONGLIFTS_ROUND_STEP[state.weightUnit];
}

function slIncrementDisplay(cfg) {
  return (cfg.increment || { lb: 5, kg: 2.5 })[state.weightUnit];
}

function slStartKg(cfg) {
  return toStorageWeight((cfg.start || { lb: 45, kg: 20 })[state.weightUnit]);
}

function roundToStep(displayWeight, step, mode) {
  const n = displayWeight / step;
  // 1e-6 nudge so a value already sitting on a step (225/5 = 45.000000001 after a kg
  // round-trip) doesn't get floored a whole step down.
  return (mode === "down" ? Math.floor(n + 1e-6) : Math.round(n)) * step;
}

function sameWeight(a, b) {
  return Math.abs(Number(a) - Number(b)) < 0.05;
}

// Every past session of this lift, oldest first. Work sets are separated from lighter rows
// by weight, so a warm-up typed into a set row doesn't read as a missed work set. `hit` is
// judged against `scheme`; slPrescription re-judges each session against the stage it was in.
// The planned deload week covering dateKey, if any. Past weeks are kept (not just the
// current one) because progression is re-derived from history every time — forgetting an old
// week would turn its light sessions back into "misses."
function deloadWeekFor(dateKey) {
  return (state.deloadWeeks || []).find(w => dateKey >= w.start && dateKey <= w.end) || null;
}

function startDeloadWeek() {
  const today = formatDateKey(new Date());
  if (deloadWeekFor(today)) return;
  if (!state.deloadWeeks) state.deloadWeeks = [];
  state.deloadWeeks.push({ start: today, end: addDays(today, DELOAD_WEEK_DAYS - 1) });
  state.lastDeloadDate = today;
}

// Ending early keeps the days already in it (sessions logged so far still don't count) and
// drops the rest; a week started today and ended today disappears entirely.
function endDeloadWeek() {
  const today = formatDateKey(new Date());
  const week = deloadWeekFor(today);
  if (!week) return;
  if (week.start === today) state.deloadWeeks = state.deloadWeeks.filter(w => w !== week);
  else week.end = addDays(today, -1);
}

function slSessionHistory(name, beforeKey, scheme) {
  const sessions = [];
  for (const dateKey of Object.keys(state.days).sort()) {
    if (dateKey >= beforeKey) continue;
    if (deloadWeekFor(dateKey)) continue; // a planned easy week is neither a hit nor a miss
    const day = state.days[dateKey];
    if (day.workout.type !== "resistance") continue;
    const ex = day.workout.exercises.find(e => e.name === name);
    if (!ex || !ex.sets.length) continue;
    const logged = ex.sets.filter(s => Number(s.reps) > 0 && Number(s.weight) > 0);
    if (!logged.length) continue;
    const workWeight = logged.reduce((max, s) => Math.max(max, Number(s.weight)), 0);
    const workSets = logged.filter(s => sameWeight(s.weight, workWeight));
    const hit = workSets.length >= scheme.sets && workSets.every(s => Number(s.reps) >= scheme.reps);
    sessions.push({ dateKey, workWeight, workSets, hit });
  }
  return sessions;
}

// The protocol itself: add weight after a session where every work set hit its reps, repeat
// the weight after a miss, and cut 10% once three sessions in a row stall at the same weight.
// Re-derived from the logged sets on every call rather than kept as a stored counter, so
// fixing or deleting a past session re-computes the right next weight instead of drifting
// (and so importing a backup doesn't need a separate progression state to come with it).
// The lift's sets x reps after `deloads` deloads: the routine's own scheme (5x5) until the
// second deload, then the STRONGLIFTS_STAGES step-downs (3x5, then 3x3). Never raises a scheme
// you set lower yourself.
function slStageScheme(base, deloads) {
  let scheme = { ...base };
  for (const stage of STRONGLIFTS_STAGES) {
    if (deloads < stage.afterDeloads) break;
    scheme = {
      sets: stage.sets ? Math.min(base.sets, stage.sets) : scheme.sets,
      reps: stage.reps ? Math.min(base.reps, stage.reps) : scheme.reps,
    };
  }
  return scheme;
}

function slPrescription(cfg, beforeKey) {
  const p = slProgramPrescription(cfg, beforeKey);
  const week = deloadWeekFor(beforeKey);
  if (!week) return p;
  const bar = BAR_WEIGHT[state.weightUnit];
  const light = Math.max(bar, roundToStep(toDisplayWeight(p.weightKg) * DELOAD_WEEK_FACTOR, slRoundStep(), "down"));
  return { ...p, status: "deloadWeek", normalKg: p.weightKg, weightKg: toStorageWeight(light), week };
}

function slProgramPrescription(cfg, beforeKey) {
  const base = slScheme(cfg);
  const sessions = slSessionHistory(cfg.name, beforeKey, base);
  if (!sessions.length) {
    return { scheme: base, weightKg: slStartKg(cfg), status: "start", failStreak: 0, deloads: 0, last: null };
  }
  // Walk the history in order, judging each session against the scheme the lift was on at
  // the time — a 3x5 session that hit all its reps is a hit, even though it isn't 5x5.
  let failStreak = 0;
  let deloads = 0;
  let prev = null;
  for (const s of sessions) {
    const scheme = slStageScheme(base, deloads);
    s.hit = s.workSets.length >= scheme.sets && s.workSets.every(w => Number(w.reps) >= scheme.reps);
    if (s.hit) failStreak = 0;
    else if (prev && !sameWeight(s.workWeight, prev.workWeight)) failStreak = 1; // first miss at a new weight
    else failStreak++;
    if (failStreak === STRONGLIFTS_FAILS_BEFORE_DELOAD) deloads++;
    prev = s;
  }
  const scheme = slStageScheme(base, deloads);
  const last = sessions[sessions.length - 1];
  const step = slRoundStep();
  const lastDisplay = toDisplayWeight(last.workWeight);
  if (last.hit) {
    const next = roundToStep(lastDisplay + slIncrementDisplay(cfg), step);
    return { scheme, weightKg: toStorageWeight(next), status: "up", failStreak: 0, deloads, last };
  }
  if (failStreak >= STRONGLIFTS_FAILS_BEFORE_DELOAD) {
    const bar = BAR_WEIGHT[state.weightUnit];
    const cut = Math.max(bar, roundToStep(lastDisplay * STRONGLIFTS_DELOAD_FACTOR, step, "down"));
    const stepDown = slSchemeLabel(scheme) !== slSchemeLabel(slStageScheme(base, deloads - 1));
    return { scheme, weightKg: toStorageWeight(cut), status: "deload", failStreak, deloads, stepDown, last };
  }
  return { scheme, weightKg: last.workWeight, status: "repeat", failStreak, deloads, last };
}

// Empty-bar sets first, then 5/3/2 climbing to the work weight. Rows that land at or below
// the bar, at or above the working weight, or on a weight the previous row already covered
// are dropped — on a light day the whole ramp can collapse to just the bar sets.
function slWarmupSets(workingKg, cfg) {
  const step = slRoundStep();
  const bar = BAR_WEIGHT[state.weightUnit];
  const working = toDisplayWeight(workingKg);
  if (!working || working <= bar) return [];
  const rows = [];
  for (const r of STRONGLIFTS_WARMUP_RAMP) {
    if (r.pct === 0) {
      if (cfg.fromFloor) continue;
      rows.push({ weight: bar, reps: r.reps });
      continue;
    }
    const w = roundToStep(working * r.pct, step);
    if (w <= bar || w >= working) continue;
    if (cfg.fromFloor && w < floorHeightLoad()) continue; // bar would sit too low to pull from
    if (rows.length && rows[rows.length - 1].weight === w) continue;
    rows.push({ weight: w, reps: r.reps });
  }
  // A pull that's past 135 but whose ramp all fell below it still gets one set at 135.
  if (cfg.fromFloor && !rows.length && working > floorHeightLoad()) rows.push({ weight: floorHeightLoad(), reps: 5 });
  return rows;
}

// The lightest load that puts the bar at standard pulling height: the bar plus a 45 lb (20 kg)
// plate a side. Anything lighter on smaller plates sits too low off the floor.
function floorHeightLoad() {
  return state.weightUnit === "kg" ? 60 : 135;
}

function restTimes() {
  return { ...STRONGLIFTS_REST, warmup: WARMUP_REST_SECONDS, ...(state.restTimes || {}) };
}

// "3 min", "4.5 min", "60s" — rest lengths as you'd say them.
function formatRest(sec) {
  return sec >= 120 ? `${Math.round(sec / 30) / 2} min` : `${sec}s`;
}

function slRestSeconds(reps, targetReps) {
  const r = Number(reps) || 0;
  const rest = restTimes();
  if (r >= targetReps) return rest.clean;
  if (r >= targetReps - 1) return rest.grind;
  return rest.missed;
}

function slWeight(kg) {
  return `${toDisplayWeight(kg)} ${state.weightUnit}`;
}

function slSchemeLabel(scheme) {
  return `${scheme.sets}×${scheme.reps}`;
}

function slProgressionNote(p, cfg) {
  const target = slSchemeLabel(p.scheme);
  const w = slWeight(p.weightKg);
  if (p.status === "deloadWeek") {
    return `Deload week (through ${niceDate(p.week.end)}): ${target} @ ${w}, ${Math.round(DELOAD_WEEK_FACTOR * 100)}% of the ${slWeight(p.normalKg)} you're due. Doesn't count toward progression — you pick up at ${slWeight(p.normalKg)} after.`;
  }
  if (p.status === "start") {
    return `No history yet — start light at ${w} and let the program add the weight. Target ${target}.`;
  }
  const reps = p.last.workSets.map(s => Number(s.reps)).join("/");
  const lastLine = `Last: ${slWeight(p.last.workWeight)} ${reps} (${niceDate(p.last.dateKey)})`;
  if (p.status === "up") {
    return `${lastLine} — all reps. Today: ${target} @ ${w}, up ${slIncrementDisplay(cfg)} ${state.weightUnit}.`;
  }
  if (p.status === "deload") {
    if (p.stepDown) {
      return `${lastLine} — third stall in a row, and this lift has stalled out before. Switching to ${target}: deload 10% to ${w} and climb with fewer, heavier-feeling sets.`;
    }
    return `${lastLine} — third stall in a row. Deload 10% to ${w} for ${target}, then climb back with the reps you were missing.`;
  }
  const left = STRONGLIFTS_FAILS_BEFORE_DELOAD - p.failStreak;
  return `${lastLine} — short of ${p.scheme.reps}. Repeat ${target} @ ${w}; ${left} more stall${left === 1 ? " triggers" : "s trigger"} the deload.`;
}

// Lays out the prescribed work sets (weight filled in, reps blank) so a session opens ready
// to log instead of empty. Only touches exercises with no sets yet, so it never overwrites
// anything already logged.
function slFillPrescribedSets(day, dateKey) {
  const routine = routineForDay(day);
  if (!isStrongLifts(routine)) return false;
  let filled = false;
  for (const ex of day.workout.exercises) {
    if (ex.sets.length || ex.quickAdd) continue;
    const cfg = strongLiftsConfig(routine, ex.name);
    if (!cfg) continue;
    const p = slPrescription(cfg, dateKey);
    ex.sets = slPrescribedSetRows(p);
    filled = true;
  }
  return filled;
}

// prescribed:true marks a row the app laid out, as opposed to one you typed. It is what
// lets the weights be re-derived later without ever stepping on your own entry — changing
// the working weight by hand clears the flag on every row of that lift.
function slPrescribedSetRows(p) {
  return Array.from({ length: p.scheme.sets }, () => ({ weight: p.weightKg, reps: "", prescribed: true }));
}

// A workout can be created days before it's trained — open tomorrow's date and the day (and
// its prescribed weights) are written right then. By the time you actually lift, two more
// sessions may have been logged. This re-derives the weights on any lift that is still
// entirely untouched: every row prescribed, no reps logged. It also picks up a unit switch,
// so flipping to kg re-prescribes in loadable kilos rather than converted pounds.
function slResyncPrescribedSets(day, dateKey) {
  if (!day || day.workout.type !== "resistance") return;
  const routine = routineForDay(day);
  if (!isStrongLifts(routine)) return;
  let changed = false;
  for (const ex of day.workout.exercises) {
    if (!ex.sets.length) continue;
    if (!ex.sets.every(s => s.prescribed && !(Number(s.reps) > 0))) continue;
    const cfg = ex.quickAdd ? null : strongLiftsConfig(routine, ex.name);
    if (!cfg) continue;
    const p = slPrescription(cfg, dateKey);
    if (ex.sets.length === p.scheme.sets && sameWeight(ex.sets[0].weight, p.weightKg)) continue;
    ex.sets = slPrescribedSetRows(p);
    changed = true;
  }
  if (changed) saveState();
}

// The routine's accessory entry for an exercise (pull-ups, curls, the light bench), or null.
function slAccessoryConfig(routine, exName) {
  if (!isStrongLifts(routine) && !isAccessoryDay(routine)) return null;
  return routine.exercises.find(e => e.name === exName && e.accessory) || null;
}

// A program lift's config from whichever StrongLifts routine has it — the light bench on B
// days keys off Bench Press, which lives in A.
function slProgramLiftConfig(name) {
  const r = state.routines.find(isStrongLifts);
  return r ? strongLiftsConfig(r, name) : null;
}

// Rows for an accessory: weights from the last time you logged it (reps as the target, not
// filled in), the template default if you never have, or pct of the parent lift for a backoff.
function slAccessoryRows(cfg, dateKey) {
  const acc = cfg.accessory;
  if (cfg.backoff) {
    const parent = slProgramLiftConfig(cfg.backoff.of);
    if (parent) {
      const base = toDisplayWeight(slPrescription(parent, dateKey).weightKg);
      const bar = BAR_WEIGHT[state.weightUnit];
      const w = Math.max(bar, roundToStep(base * cfg.backoff.pct, slRoundStep(), "down"));
      return Array.from({ length: acc.sets }, () => ({ weight: toStorageWeight(w), reps: "", target: acc.reps, prescribed: true }));
    }
  }
  const last = lastFullSessionSets(cfg.name, dateKey);
  if (last) {
    const rows = last.map(s => ({ weight: s.weight, reps: "", target: Number(s.reps), prescribed: true }));
    // Logged fewer sets than the template last time? Top up with copies of the last one.
    while (rows.length < acc.sets) rows.push({ ...rows[rows.length - 1] });
    return rows;
  }
  return Array.from({ length: acc.sets }, () => ({ weight: "", reps: "", target: acc.reps, prescribed: true }));
}

function slFillAccessorySets(day, dateKey) {
  const routine = routineForDay(day);
  if (!isStrongLifts(routine) && !isAccessoryDay(routine)) return;
  for (const ex of day.workout.exercises) {
    if (ex.sets.length || ex.quickAdd) continue;
    const cfg = slAccessoryConfig(routine, ex.name);
    if (cfg) ex.sets = slAccessoryRows(cfg, dateKey);
  }
}

// A lifting day laid out ahead of time can end up with the wrong routine: it was written as
// B, then you trained an A-day-after-skipping elsewhere, or flipped short sessions on. While
// nothing on it has been logged (and you didn't pick the routine yourself), re-lay it with the
// routine the rotation now says. Past days are history and never get rewritten.
function slResyncDayRoutine(day, dateKey) {
  if (!day || day.workout.type !== "resistance" || dateKey < formatDateKey(new Date())) return false;
  if (day.workout.routinePinned || dayHasLoggedSets(day)) return false;
  const current = routineForDay(day);
  const pool = routinePool();
  // A routine you picked outside the rotation stays — unless it's one that's been switched off
  // since (today was laid out as StrongLifts A, then the home block started).
  if (!pool.some(r => r.id === current.id) && current.id && current.active !== false) return false;
  if (isAccessoryDay(current)) return false;
  const next = nextRoutineFor(dateKey, rotationPool());
  if (!next) return false;
  const want = routineExercisesForDay(next).map(e => e.name).join("|");
  const have = day.workout.exercises.filter(e => !e.quickAdd && !e.extra).map(e => e.name).join("|");
  if (next.id === current.id && want === have) return false;
  const quickAdds = day.workout.exercises.filter(e => e.quickAdd || e.extra);
  setDayRoutine(day, next, dateKey);
  day.workout.exercises.push(...quickAdds);
  saveState();
  return true;
}

// ---------- Home block engine ----------
//
// Everything here only applies to routines tagged BLOCK_PROGRAM. Weights go up by double
// progression, derived from what's been logged since the block started — so StrongLifts sets
// logged before it (same exercise names) never set a block weight, and fixing a past session
// re-derives the next one.

// Switches which program the lifting rotation runs. Nothing is deleted: the other program's
// routines are only marked inactive, and their history (stored per day) is never touched.
function activateProgram(kind) {
  state.routines.forEach(r => {
    if (isBlock(r)) r.active = kind === "block";
    else if (isStrongLifts(r) || isAccessoryDay(r)) r.active = kind === "stronglifts";
  });
  if (kind === "block" && !state.block) state.block = { createdAt: formatDateKey(new Date()) };
  state.nextRoutineIndex = 0;
}

function isCardioKind(kind) {
  return kind === "intervals" || kind === "circuit";
}

function blockConfig(routine, exName) {
  if (!isBlock(routine)) return null;
  return routine.exercises.find(e => e.name === exName && e.kind) || blockSwapConfig(routine, exName);
}

function blockRoutines() {
  return state.routines.filter(isBlock);
}

function blockIsActive() {
  return blockRoutines().some(r => r.active);
}

// The first day a block session was actually logged — week 1 starts there, not when the
// block was switched on, so a week of not getting to the gym doesn't eat into it.
function blockStartKey() {
  const created = (state.block && state.block.createdAt) || "";
  const ids = new Set(blockRoutines().map(r => r.id));
  for (const key of Object.keys(state.days).filter(k => k >= created).sort()) {
    const d = state.days[key];
    if (d.workout && d.workout.type === "resistance" && ids.has(d.workout.routineId) && dayHasLoggedSets(d)) return key;
  }
  return null;
}

function blockWeek(dateKey, start = blockStartKey()) {
  if (!start || dateKey <= start) return 1;
  const days = Math.round((parseKey(dateKey) - parseKey(start)) / 86400000);
  return Math.floor(days / 7) + 1;
}

// Smallest jump the plates you own can make on a bar (a pair of the smallest plates): 5 lb, or
// 2.5 lb once 1.25s are checked in Settings -> Plates.
function loadableStep() {
  const sizes = Object.entries(platePairs()).filter(([, n]) => n > 0).map(([size]) => Number(size));
  return sizes.length ? Math.min(...sizes) * 2 : slRoundStep();
}

function blockLoadStep(cfg) {
  const kg = state.weightUnit === "kg";
  if (cfg.kind === "barbell" || cfg.kind === "ezbar") return loadableStep();
  if (cfg.kind === "dumbbell") return kg ? 2.5 : dumbbellRack().step;
  if (cfg.kind === "machine") return kg ? 2.5 : 5;
  return kg ? 1.25 : 2.5; // cable pin and harness: single plates
}

// The dumbbells you own, in lb: { min, max, step }.
function dumbbellRack() {
  const d = gymDumbbells();
  return { min: Number(d.min) || 5, max: Number(d.max) || 80, step: Number(d.step) || 5 };
}

// The heaviest dumbbell you own, in storage kg (null when unknown).
function dumbbellMaxKg() {
  const max = dumbbellRack().max;
  return max ? max / KG_TO_LB : null;
}

function blockIncrement(cfg) {
  const step = blockLoadStep(cfg);
  const inc = state.weightUnit === "kg" ? (cfg.increment || 5) / KG_TO_LB : (cfg.increment || 5);
  return Math.max(step, roundToStep(inc, step));
}

function blockStartKg(cfg) {
  if (cfg.start == null || cfg.kind === "bodyweight") return "";
  if (state.weightUnit === "lb") return toStorageWeight(cfg.start);
  return toStorageWeight(roundToStep(cfg.start / KG_TO_LB, blockLoadStep(cfg)));
}

// A set logged with the weight left blank, after one with a weight, was done at that weight —
// you type it once and tick the rest. (Pull-ups typed +0 stay bodyweight: "0" isn't blank.)
function carryWeightsForward(sets) {
  let prev = "";
  return sets.map(st => {
    const blank = st.weight === "" || st.weight == null;
    if (!blank) { prev = st.weight; return st; }
    return prev === "" ? st : { ...st, weight: prev };
  });
}

// Every block session of this lift before dateKey, oldest first. Deload weeks (the built-in
// week 6, or a "take a deload week") are left out: an easy week is neither a hit nor a miss.
function blockSessions(name, beforeKey) {
  const created = (state.block && state.block.createdAt) || "";
  const ids = new Set(blockRoutines().map(r => r.id));
  const start = blockStartKey();
  const out = [];
  for (const key of Object.keys(state.days).sort()) {
    if (key < created || key >= beforeKey) continue;
    if (blockWeek(key, start) === BLOCK_DELOAD_WEEK || deloadWeekFor(key)) continue;
    const d = state.days[key];
    if (!d.workout || d.workout.type !== "resistance" || !ids.has(d.workout.routineId)) continue;
    const ex = d.workout.exercises.find(e => e.name === name);
    const logged = ex ? carryWeightsForward(loggedSets(ex)) : [];
    if (!logged.length) continue;
    const workWeight = logged.reduce((max, st) => Math.max(max, Number(st.weight) || 0), 0);
    const workSets = logged.filter(st => sameWeight(Number(st.weight) || 0, workWeight));
    out.push({ dateKey: key, workWeight, workSets });
  }
  return out;
}

// What the day should be: sets, a weight, and a target per set.
//   start  — nothing logged in the block yet: the plan's week-1 weight, top of the range
//   up     — every set reached the top last time: add weight, aim for the bottom of the range
//   repeat — same weight, one more rep than last time on each set (up to the top)
//   hold   — at the top on a maintenance lift: weight stays
//   top    — bodyweight lift at the top of the range: time to add weight
function blockPrescription(cfg, dateKey) {
  const week = blockWeek(dateKey);
  const deload = week === BLOCK_DELOAD_WEEK;
  if (isCardioKind(cfg.kind)) {
    return { kind: cfg.kind, week, deload, sets: 1, weightKg: "", targets: [cfg.rounds], status: "cardio" };
  }
  if (cfg.kind === "hangboard") {
    const sets = deload ? 2 : cfg.sets;
    return { kind: "hangboard", week, deload, sets, weightKg: "", targets: Array(sets).fill(BLOCK_REPEATERS.reps), status: "hangboard" };
  }
  const sets = deload ? Math.max(1, Math.ceil(cfg.sets / 2)) : cfg.sets;
  const [lo, hi] = cfg.reps;
  const sessions = blockSessions(cfg.name, dateKey);
  const last = sessions[sessions.length - 1] || null;
  let status, weightKg, targets;
  if (!last) {
    status = "start";
    weightKg = blockStartKg(cfg);
    targets = Array(sets).fill(hi);
  } else {
    const allTop = last.workSets.length >= cfg.sets && last.workSets.every(st => Number(st.reps) >= hi);
    weightKg = last.workWeight || (cfg.kind === "bodyweight" ? "" : last.workWeight);
    if (allTop && cfg.kind === "bodyweight") {
      status = "top";
      targets = Array(sets).fill(hi);
    } else if (allTop && cfg.hold) {
      status = "hold";
      targets = Array(sets).fill(hi);
    } else if (allTop && cfg.kind === "dumbbell" && dumbbellMaxKg() && Number(last.workWeight) >= dumbbellMaxKg() - 0.01) {
      status = "maxed"; // already on the heaviest dumbbells: stay, and make the reps harder
      targets = Array(sets).fill(hi);
    } else if (allTop) {
      status = "up";
      weightKg = toStorageWeight(roundToStep(toDisplayWeight(last.workWeight || 0) + blockIncrement(cfg), blockLoadStep(cfg)));
      if (cfg.kind === "dumbbell" && dumbbellMaxKg()) weightKg = Math.min(weightKg, dumbbellMaxKg());
      targets = Array(sets).fill(lo);
    } else {
      status = "repeat";
      const lastReps = last.workSets.map(st => Number(st.reps));
      targets = Array.from({ length: sets }, (_, i) => Math.min(hi, (lastReps[i] ?? lastReps[lastReps.length - 1]) + 1));
    }
  }
  const p = { kind: cfg.kind, week, deload, sets, weightKg, targets, status, last, lo, hi };
  // A "take a deload week" on top: 90%, rounded down to something you can load.
  const dw = deloadWeekFor(dateKey);
  if (dw && Number(weightKg) > 0) {
    const light = roundToStep(toDisplayWeight(weightKg) * DELOAD_WEEK_FACTOR, blockLoadStep(cfg), "down");
    return { ...p, status: "deloadWeek", normalKg: weightKg, weightKg: toStorageWeight(light), deloadUntil: dw.end };
  }
  return p;
}

// Copies set `from`'s weight into the later sets not logged yet that are blank or still at the
// app's pre-filled weight — never one you typed yourself. Returns the sets it changed.
function fillWeightDown(ex, from) {
  const w = ex.sets[from] && ex.sets[from].weight;
  if (w === "" || w == null) return [];
  const changed = [];
  ex.sets.forEach((st, i) => {
    if (i <= from || Number(st.reps) > 0) return;
    const blank = st.weight === "" || st.weight == null;
    if ((blank || st.prescribed) && !sameWeight(Number(st.weight) || 0, Number(w))) { st.weight = w; changed.push(i); }
  });
  return changed;
}

function blockRows(p) {
  return p.targets.map(t => ({ weight: p.weightKg, reps: "", target: t, prescribed: true }));
}

function blockFillSets(day, dateKey) {
  const routine = routineForDay(day);
  if (!isBlock(routine)) return;
  for (const ex of day.workout.exercises) {
    if (ex.sets.length || ex.quickAdd || ex.extra) continue;
    const cfg = blockConfig(routine, ex.name);
    if (cfg) ex.sets = blockRows(blockPrescription(cfg, dateKey));
  }
}

// Same idea as slResyncPrescribedSets: a block day laid out ahead of time re-derives any
// exercise you haven't touched (all rows still pre-filled, no reps), so it picks up sessions
// logged since and the week's deload.
function blockResyncSets(day, dateKey) {
  if (!day || day.workout.type !== "resistance") return;
  const routine = routineForDay(day);
  if (!isBlock(routine)) return;
  let changed = false;
  for (const ex of day.workout.exercises) {
    if (!ex.sets.length || ex.quickAdd || ex.extra) continue;
    if (!ex.sets.every(st => st.prescribed && !(Number(st.reps) > 0))) continue;
    const cfg = blockConfig(routine, ex.name);
    if (!cfg) continue;
    const rows = blockRows(blockPrescription(cfg, dateKey));
    const same = rows.length === ex.sets.length && rows.every((r, i) => sameWeight(Number(r.weight) || 0, Number(ex.sets[i].weight) || 0) && r.target === ex.sets[i].target);
    if (same) continue;
    ex.sets = rows;
    changed = true;
  }
  if (changed) saveState();
}

// Supersets: after a set of one exercise in the pair, go straight to the other — the rest comes
// once every exercise in the group has done that round.
function blockRestAfter(day, exIdx, cfg) {
  if (isCardioKind(cfg.kind)) return 0;
  if (cfg.kind === "hangboard") return BLOCK_REPEATERS.restBetweenSets;
  if (!cfg.superset) return cfg.rest || ACCESSORY_REST_SECONDS;
  const routine = routineForDay(day);
  const mine = loggedSets(day.workout.exercises[exIdx]).length;
  const members = day.workout.exercises.filter(e => {
    const c = blockConfig(routine, e.name);
    return c && c.superset === cfg.superset && !e.quickAdd && !e.extra;
  });
  return members.every(e => loggedSets(e).length >= mine) ? (cfg.rest || ACCESSORY_REST_SECONDS) : 0;
}

function blockSchemeLabel(cfg, p) {
  if (cfg.kind === "hangboard") return `${p.sets} sets · 7:3`;
  if (cfg.kind === "intervals") return `${cfg.rounds} × ${cfg.work} s / ${cfg.rest} s`;
  if (cfg.kind === "circuit") return `${cfg.rounds} × ${Math.round(cfg.work / 60)} min`;
  const range = cfg.reps[0] === cfg.reps[1] ? `${cfg.reps[0]}` : `${cfg.reps[0]}–${cfg.reps[1]}`;
  return `${p.sets}×${range}${cfg.perSide ? "/side" : ""}`;
}

function blockWeightText(kg, cfg) {
  if (cfg.kind === "bodyweight") return "bodyweight";
  if (kg === "" || kg == null) return "a weight you pick";
  const w = `${toDisplayWeight(kg)} ${state.weightUnit}`;
  if (cfg.kind === "weighted") return Number(kg) > 0 ? `+${w}` : "bodyweight";
  return cfg.kind === "dumbbell" ? `${w} dumbbells` : w;
}

function blockNote(p, cfg) {
  const w = blockWeightText(p.weightKg, cfg);
  const range = `${p.lo}${p.hi !== p.lo ? `–${p.hi}` : ""}`;
  const deloadNote = p.deload ? "Deload week — half the sets, same weight, nothing hard. " : "";
  if (p.status === "deloadWeek") {
    return `Deload week (through ${niceDate(p.deloadUntil)}): ${w}, ${Math.round(DELOAD_WEEK_FACTOR * 100)}% of the ${blockWeightText(p.normalKg, cfg)} you're due. Doesn't count toward progression.`;
  }
  if (p.status === "start") {
    if (cfg.kind === "bodyweight") return `${deloadNote}Bodyweight — aim for ${range} reps a set.`;
    if (p.weightKg === "") return `${deloadNote}First session: find a weight you can do ${p.hi} with about 3 reps to spare. Next time builds from it.`;
    return `${deloadNote}Start around ${w} — adjust so you finish each set with about 3 reps in the tank. Aim for ${range}.`;
  }
  const reps = p.last.workSets.map(st => Number(st.reps)).join("/");
  const lastLine = `Last: ${blockWeightText(p.last.workWeight, cfg)} × ${reps} (${niceDate(p.last.dateKey)})`;
  if (p.status === "up") return `${deloadNote}${lastLine} — every set hit ${p.hi}. Up to ${w}; aim for ${p.lo}+.`;
  if (p.status === "hold") return `${deloadNote}${lastLine} — maintenance: stays at ${w}. Add weight yourself only if every set moved fast.`;
  if (p.status === "maxed") return `${deloadNote}${lastLine} — that's your heaviest dumbbell. Stay at ${w} and make it harder: 3 seconds on the way down, a pause at the stretch, or an extra set.`;
  if (p.status === "top") return `${deloadNote}${lastLine} — top of the range on every set. Add weight (harness) or slow the lowering down.`;
  return `${deloadNote}${lastLine} — same weight, beat those reps (top of the range is ${p.hi}).`;
}

// How many days a week the schedule actually sends you to the rack — the program wants three.
function scheduledResistanceDays() {
  return Object.values(state.weeklySchedule).filter(t => t === "resistance").length;
}

// Recommends a same-movement-pattern alternative when swapping an exercise out (e.g. no
// cable machine today) — prefers whichever candidate hasn't been trained most recently,
// so it doubles as light exercise-variety rotation rather than always suggesting the same one.
function suggestAlternativeExercise(currentName, excludeNames) {
  const category = EXERCISE_CATEGORIES[currentName];
  if (!category) return null;
  const candidates = Object.keys(EXERCISE_CATEGORIES)
    .filter(name => EXERCISE_CATEGORIES[name] === category && name !== currentName && !excludeNames.includes(name));
  if (!candidates.length) return null;
  candidates.sort((a, b) => {
    const lastA = lastSessionFor(a, viewDate)?.dateKey || "";
    const lastB = lastSessionFor(b, viewDate)?.dateKey || "";
    return lastA.localeCompare(lastB);
  });
  return candidates[0];
}

function renderExerciseSwapSheet(ex, exIdx, excludeNames) {
  const suggested = suggestAlternativeExercise(ex.name, excludeNames);
  const allNames = [...new Set([...RESISTANCE_EXERCISES, ...state.routines.flatMap(r => r.exercises.map(e => e.name))])].sort();
  return `
    <div class="sheet-backdrop" data-action="toggleSwapExercise" data-ex="${exIdx}"></div>
    <div class="quick-add-form sheet-panel">
      <div class="meal-item-macro" style="margin-bottom:8px;">Swap "${ex.name}" for today only — sets reset, your routine isn't changed.</div>
      ${suggested ? `<button class="btn secondary" data-action="selectSwapExerciseName" data-name="${suggested}" style="width:100%; margin-bottom:10px; border-color:var(--accent); color:var(--accent);">Suggested: ${suggested}</button>` : ""}
      <div class="field"><label>New exercise</label><input type="text" id="swap-exercise-name" placeholder="Search, or type a new exercise…" data-action="filterSwapExercisePickList" autocomplete="off" value="${ex.name}"></div>
      <div class="food-pick-list" id="swap-exercise-pick-list" style="margin-bottom:10px;">
        ${allNames.map(n => `
          <div class="food-pick-row" data-exercise-label="${n.toLowerCase()}">
            <button class="btn secondary food-pick-add" data-action="selectSwapExerciseName" data-name="${n}" style="width:100%;">${n}</button>
          </div>
        `).join("")}
      </div>
      <label style="display:flex; align-items:center; gap:6px; margin-bottom:10px; font-size:12px; color:var(--text-dim);">
        <input type="checkbox" id="swap-exercise-barbell" style="width:auto;" ${ex.barbell ? "checked" : ""}> Barbell (plate calculator)
      </label>
      <button class="btn" data-action="submitSwapExercise" data-ex="${exIdx}" style="width:100%;">Swap</button>
    </div>
  `;
}

function progressionNote(last, routine) {
  if (!last) return "No previous session yet — log your starting weight/reps.";
  const when = niceDate(last.dateKey);
  const w = formatKgLb(last.weight);
  const step = `${toDisplayWeight(routine.weightStepKg)} ${state.weightUnit}`;
  if (last.reps >= routine.repTarget.max) return `Last: ${w} × ${last.reps} (${when}) — hit the top of the rep range, try +${step} this session.`;
  if (last.reps < routine.repTarget.min) return `Last: ${w} × ${last.reps} (${when}) — aim for ${routine.repTarget.min}+ reps at this weight before adding more.`;
  return `Last: ${w} × ${last.reps} (${when}) — add a rep or two, or +${step} if it felt easy.`;
}

function coreFieldsFor(type) {
  if (type === "reps") return [{ field: "reps", placeholder: `${CORE_REP_TARGET.min}-${CORE_REP_TARGET.max}` }];
  if (type === "duration") return [{ field: "seconds", placeholder: `${CORE_DURATION_TARGET.min}-${CORE_DURATION_TARGET.max}` }];
  return [{ field: "weight", placeholder: state.weightUnit }, { field: "reps", placeholder: `${CORE_REP_TARGET.min}-${CORE_REP_TARGET.max}` }]; // weighted-reps
}

function coreTargetLabel(type) {
  if (type === "duration") return `Target: ${SET_TARGET.min}-${SET_TARGET.max} sets × ${CORE_DURATION_TARGET.min}-${CORE_DURATION_TARGET.max} sec hold`;
  return `Target: ${SET_TARGET.min}-${SET_TARGET.max} sets × ${CORE_REP_TARGET.min}-${CORE_REP_TARGET.max} reps`;
}

function renderCoreExerciseBlock(ex, exIdx) {
  const fields = coreFieldsFor(ex.type);
  return `
    <div class="exercise-block">
      <div class="row">
        <h3 style="margin:0;">${ex.name}${ex.quickAdd ? ` <span class="recurring-tag">one-time</span>` : ""}</h3>
        ${ex.quickAdd ? `<button class="icon-btn" data-action="removeQuickAddCore" data-ex="${exIdx}">✕</button>` : ""}
      </div>
      <div class="meal-item-macro" style="margin-bottom:8px; margin-top:6px;">${coreTargetLabel(ex.type)}</div>
      ${ex.sets.map((s, sIdx) => {
        const isRunning = ex.type === "duration" && coreStopwatchKey === `${exIdx}-${sIdx}`;
        const stopwatchHtml = ex.type !== "duration" ? "" : isRunning
          ? `<button class="btn secondary" data-action="stopCoreStopwatch" data-ex="${exIdx}" data-set="${sIdx}" style="min-width:76px;">■ <span id="core-stopwatch-${exIdx}-${sIdx}">${formatMMSS(coreStopwatchElapsed)}</span></button>`
          : `<button class="btn secondary" data-action="startCoreStopwatch" data-ex="${exIdx}" data-set="${sIdx}" style="min-width:76px;">▶ Start</button>`;
        return `
        <div class="set-row-flex">
          <div class="set-num">${sIdx + 1}</div>
          ${fields.map(f => `<input type="number" inputmode="decimal" placeholder="${f.placeholder}" data-action="setCoreField" data-ex="${exIdx}" data-set="${sIdx}" data-field="${f.field}" value="${f.field === "weight" ? toDisplayWeight(s.weight) : (s[f.field] ?? "")}">`).join("")}
          ${stopwatchHtml}
          <button class="remove-set" data-action="removeCoreSet" data-ex="${exIdx}" data-set="${sIdx}">✕</button>
        </div>
      `;
      }).join("")}
      <button class="btn secondary" data-action="addCoreSet" data-ex="${exIdx}">+ Add set</button>
    </div>
  `;
}

function platePairs() {
  return (state.platePairs && state.platePairs[state.weightUnit]) || DEFAULT_PLATE_PAIRS[state.weightUnit];
}

function maxLoadable() {
  const pairs = platePairs();
  return BAR_WEIGHT[state.weightUnit] + 2 * Object.entries(pairs).reduce((sum, [size, n]) => sum + Number(size) * n, 0);
}

// Plate chips sized and colored by weight, inside-out from the collar — the order you load them.
function plateChips(plates) {
  return plates.map(p => `<span class="plate-chip plate-${state.weightUnit}-${String(p).replace(".", "_")}">${p}</span>`).join("");
}

function renderPlateCalc(weightKg) {
  if (weightKg === "" || weightKg === null || weightKg === undefined || !Number(weightKg)) return "";
  const displayWeight = toDisplayWeight(weightKg);
  const unit = state.weightUnit;
  const result = plateBreakdown(displayWeight, unit, platePairs());
  if (!result) return `<div class="plate-calc">Empty bar (${BAR_WEIGHT[unit]} ${unit})</div>`;
  const chips = result.plates.length ? plateChips(result.plates) : `<span class="plate-calc-label">bar only</span>`;
  const short = result.short > 0
    ? `<div class="plate-calc-warn">Can't make ${displayWeight} exactly with your plates — this loads ${Math.round((displayWeight - result.short * 2) * 100) / 100}.</div>`
    : "";
  return `<div class="plate-calc"><span class="plate-calc-label">Each side:</span> ${chips}</div>${short}`;
}

// Compact "185: 45·25" text for the warm-up line, so every jump shows what to add.
function plateSummary(displayWeight) {
  const result = plateBreakdown(displayWeight, state.weightUnit, platePairs());
  if (!result) return "bar";
  return result.plates.length ? result.plates.join("·") : "bar";
}

function renderBoulderGrid(sessionType, grid) {
  const config = BOULDER_GRID_CONFIG[sessionType];
  if (!config || !grid.length) return "";
  return `
    <h3 style="margin-bottom:8px;">${sessionType} Tracker</h3>
    ${grid.map((row, r) => `
      <div class="grid-row">
        <div class="grid-row-label">${config.rowLabel} ${r + 1}</div>
        <div class="grid-cells">
          ${row.map((cell, c) => `<button class="grid-cell ${cell || ""}" data-action="toggleGridCell" data-row="${r}" data-col="${c}">${cell === "done" ? "✓" : cell === "fail" ? "✕" : ""}</button>`).join("")}
        </div>
      </div>
    `).join("")}
    <button class="btn secondary" data-action="addGridRow" style="width:100%; margin-top:8px;">+ Extra ${config.rowLabel.toLowerCase()} (got more in the tank)</button>
  `;
}

// Start/End session timer, shared by resistance and boulder — resistance has no other
// duration input so this becomes its only accurate time source; boulder uses it to fill
// the existing "Session length" field instead of you having to guess/estimate it.
function renderWorkoutTimerControl(day) {
  const w = day.workout;
  if (w.startedAt) {
    if (!workoutTimerIntervalId) {
      workoutTimerIntervalId = setInterval(() => {
        const clockEl = document.getElementById("workout-timer-clock");
        if (!clockEl) { clearInterval(workoutTimerIntervalId); workoutTimerIntervalId = null; return; }
        clockEl.textContent = formatMMSS((Date.now() - w.startedAt) / 1000);
      }, 1000);
    }
    return `
      <div class="timer-display" style="padding:10px 0; margin-bottom:12px;">
        <div class="timer-phase">Workout in progress</div>
        <div class="timer-clock" id="workout-timer-clock" style="font-size:28px;">${formatMMSS((Date.now() - w.startedAt) / 1000)}</div>
        ${(Date.now() - w.startedAt) / 60000 > WORKOUT_TIMER_SANITY_MINUTES ? `<div class="meal-item-macro" style="color:var(--warn);">Still going? This has been running over ${WORKOUT_TIMER_SANITY_MINUTES / 60} hours — End it and you can enter the real time.</div>` : ""}
        <button class="btn secondary" data-action="endWorkoutTimer" style="margin-top:8px;">⏹ End workout</button>
      </div>
    `;
  }
  return `
    <div class="row" style="margin-bottom:12px; gap:8px;">
      <button class="btn secondary" data-action="startWorkoutTimer" style="flex:1;">▶ Start workout</button>
      ${w.durationMinutes != null ? `<div class="activity-chip">Last: ${Math.round(w.durationMinutes)} min</div>` : ""}
    </div>
  `;
}

// One work weight for the whole exercise rather than a weight box per set — every StrongLifts
// work set is the same weight by definition, so the only thing worth typing five times is reps.
function renderStrongLiftsExerciseBlock(ex, exIdx, cfg, workout) {
  const p = slPrescription(cfg, viewDate);
  const scheme = p.scheme;
  const loggedWeight = ex.sets.reduce((max, s) => Math.max(max, Number(s.weight) || 0), 0);
  const workWeightKg = loggedWeight || p.weightKg;
  const warmup = slWarmupSets(workWeightKg, cfg);
  const done = ex.sets.filter(s => Number(s.reps) > 0);
  const allHit = done.length >= scheme.sets && done.every(s => Number(s.reps) >= scheme.reps);
  const nextUpKg = toStorageWeight(roundToStep(toDisplayWeight(workWeightKg) + slIncrementDisplay(cfg), slRoundStep()));
  const excludeNames = workout.exercises.filter((_, i) => i !== exIdx).map(e => e.name);
  return `
    <div class="exercise-block">
      <div class="row">
        <h3 style="margin:0;">${ex.name} <span class="recurring-tag">${slSchemeLabel(scheme)}</span></h3>
        <button class="icon-btn" data-action="toggleSwapExercise" data-ex="${exIdx}" aria-label="Swap exercise">⇄</button>
      </div>
      ${swapExerciseIndex === exIdx ? renderExerciseSwapSheet(ex, exIdx, excludeNames) : ""}
      ${renderMediaRow(ex.name)}
      <input type="text" placeholder="Add a cue/note…" data-action="setExerciseNote" data-name="${ex.name}" value="${state.exerciseNotes[ex.name] || ""}" style="font-size:12px; padding:6px 8px; margin-bottom:8px; margin-top:6px;">
      <div class="meal-item-macro" style="margin-bottom:8px;">${slProgressionNote(p, cfg)}</div>
      <div class="field" style="margin-bottom:4px;">
        <label>Working weight (${state.weightUnit}) — ${scheme.sets === 1 ? "the work set" : `all ${scheme.sets} sets`}</label>
        <input type="number" inputmode="decimal" step="${slRoundStep()}" data-action="slSetWorkWeight" data-ex="${exIdx}" value="${toDisplayWeight(workWeightKg)}">
      </div>
      <div data-sl-plate-for="${exIdx}">${renderPlateCalc(workWeightKg)}</div>
      ${warmup.length ? `<div class="warmup-list"><div class="meal-item-macro">Warm-up — check each off to start a ${formatRest(restTimes().warmup)} rest (not logged as sets). Plates per side:</div>${warmup.map((r, wIdx) => `<label class="warmup-row ${(ex.warmupDone || [])[wIdx] ? "done" : ""}"><input type="checkbox" data-action="slToggleWarmup" data-ex="${exIdx}" data-idx="${wIdx}" ${(ex.warmupDone || [])[wIdx] ? "checked" : ""}><span class="warmup-load">${r.weight} × ${r.reps}</span><span class="plate-calc-label">${plateSummary(r.weight)}</span></label>`).join("")}</div>` : ""}
      ${ex.sets.length ? ex.sets.map((s, sIdx) => {
        const reps = Number(s.reps) || 0;
        const hit = reps >= scheme.reps;
        return `
        <div class="set-row-flex">
          <div class="set-num">${sIdx + 1}</div>
          <input type="number" inputmode="numeric" placeholder="${scheme.reps} reps" data-action="setField" data-ex="${exIdx}" data-set="${sIdx}" data-field="reps" value="${s.reps ?? ""}">
          <button class="btn ${hit ? "" : "secondary"}" data-action="slLogSet" data-ex="${exIdx}" data-set="${sIdx}" style="min-width:66px; padding:8px 10px;">✓ ${hit ? reps : scheme.reps}</button>
          <button class="remove-set" data-action="removeSet" data-ex="${exIdx}" data-set="${sIdx}">✕</button>
        </div>`;
      }).join("") : `<button class="btn secondary" data-action="slLoadPrescribed" data-ex="${exIdx}" style="width:100%;">Load ${slSchemeLabel(scheme)} @ ${slWeight(p.weightKg)}</button>`}
      ${ex.sets.length ? `
        <button class="btn secondary" data-action="addSet" data-ex="${exIdx}" style="width:100%;">+ Add set</button>
        ${done.length >= scheme.sets ? `<div class="meal-item-macro" style="margin-top:6px;">${p.status === "deloadWeek"
          ? `Done — deload sets don't count, so ${slWeight(p.normalKg)} is still next after the week.`
          : allHit
          ? `${slSchemeLabel(scheme)} complete — next session goes to ${slWeight(nextUpKg)}.`
          : `Short of ${scheme.reps} reps — next session repeats ${slWeight(workWeightKg)}.`}</div>` : ""}
      ` : ""}
    </div>
  `;
}

// Pull-ups, curls and the light bench on a StrongLifts day: rows open at last time's weights
// with that rep count as the target, and the check button logs it in one tap. Outside the
// program — nothing here moves a working weight.
function renderAccessoryBlock(ex, exIdx, cfg) {
  const acc = cfg.accessory;
  const done = loggedSets(ex).length;
  const last = lastSessionFor(ex.name, viewDate);
  const sub = cfg.backoff
    ? `${Math.round(cfg.backoff.pct * 100)}% of your ${cfg.backoff.of} work weight — extra practice, doesn't count toward progression.`
    : last ? `Last: ${acc.bodyweight && !last.weight ? "bodyweight" : formatKgLb(last.weight)} × ${last.reps}${acc.unit === "sec" ? "s" : ""}${cfg.perSide ? " each side" : ""} (${niceDate(last.dateKey)}) — filled in below.` : `Target ${acc.sets}×${acc.reps}${acc.unit === "sec" ? "s" : ""}${cfg.perSide ? " each side" : ""} — ${acc.bodyweight ? "bodyweight to start" : acc.unit === "sec" ? "pick a weight you can hold the whole time" : "pick a weight you can do with a couple of reps to spare"}.`;
  return `
    <div class="exercise-block">
      <div class="row">
        <h3 style="margin:0;">${ex.name} <span class="recurring-tag">${cfg.extra ? "extra" : cfg.optional ? "optional" : "accessory"}</span></h3>
        <div style="display:flex; gap:8px; align-items:center;">
          <span class="meal-item-macro">${done}/${ex.sets.length}</span>
          ${cfg.extra ? `<button class="icon-btn" data-action="removeExtra" data-ex="${exIdx}" aria-label="Remove">✕</button>` : ""}
        </div>
      </div>
      ${renderMediaRow(ex.name)}
      ${cfg.cue ? `<div class="meal-item-macro acc-cue">${cfg.cue}</div>` : ""}
      <div class="meal-item-macro" style="margin:6px 0 8px;">${sub}${cfg.optional ? " Skip it when you're short on time." : ""}</div>
      ${(() => { const lastSets = lastSessionSetsFor(ex.name, viewDate) || []; return ex.sets.map((s, sIdx) => {
        const reps = Number(s.reps) || 0;
        const target = Number(s.target) || acc.reps;
        return `
        <div class="set-row-flex">
          <div class="set-num">${sIdx + 1}</div>
          <input type="number" inputmode="decimal" placeholder="${acc.bodyweight ? "BW" : state.weightUnit}" data-action="setField" data-ex="${exIdx}" data-set="${sIdx}" data-field="weight" value="${toDisplayWeight(s.weight)}">
          <input type="number" inputmode="numeric" placeholder="${target}${acc.unit === "sec" ? " sec" : cfg.perSide ? "/side" : " reps"}" data-action="setField" data-ex="${exIdx}" data-set="${sIdx}" data-field="reps" value="${s.reps ?? ""}">
          <button class="btn ${reps ? "" : "secondary"} ${justLogged === `${exIdx}-${sIdx}` ? "just-logged" : ""}" data-action="accLogSet" data-ex="${exIdx}" data-set="${sIdx}" style="min-width:58px; padding:8px 10px;">✓ ${reps || target}${acc.unit === "sec" ? "s" : ""}</button>
          <button class="remove-set" data-action="removeSet" data-ex="${exIdx}" data-set="${sIdx}">✕</button>
        </div>
        ${setCompareLine(lastSets[sIdx], s, target, acc.bodyweight ? "bodyweight" : "loaded", acc.unit)}
        ${ex.barbell && s.weight ? `<div data-plate-for="${exIdx}-${sIdx}">${renderPlateCalc(s.weight)}</div>` : ""}`;
      }).join(""); })()}
      <button class="btn secondary" data-action="addSet" data-ex="${exIdx}" style="width:100%;">+ Add set</button>
    </div>
  `;
}

// ---------- "Have extra time?" ----------

// Config for an add-on picked from the suggestions, shaped like a routine accessory so it
// renders and logs the same way (pre-filled from last time, one tap per set).
function extraConfig(name) {
  const x = EXTRA_EXERCISES.find(e => e.name === name);
  if (!x) return null;
  return { name, extra: true, perSide: !!x.perSide, cue: x.cue, accessory: { sets: x.sets, reps: x.reps, unit: x.unit, bodyweight: !!x.bodyweight } };
}

// The accessory config for an exercise on the day: an add-on, a routine accessory, or none.
function accessoryConfigFor(routine, ex) {
  if (ex.extra) return extraConfig(ex.name);
  if (ex.quickAdd) return null;
  return slAccessoryConfig(routine, ex.name);
}

// ---------- Where you train ----------
// Home's gear is state.equipment / state.dumbbells, as it always was; Work and Mesa Rim carry
// their own. Everything that asks "do I have X?" asks the gym you're at right now.
function gymList() {
  return state.gyms && state.gyms.length ? state.gyms : DEFAULT_GYMS;
}
function activeGym() {
  const gyms = gymList();
  return gyms.find(g => g.id === state.activeGymId) || gyms[0];
}
function gymEquipment(gym = activeGym()) {
  return gym.id === "home" || !gym.equipment ? (state.equipment || DEFAULT_EQUIPMENT) : gym.equipment;
}
function gymDumbbells(gym = activeGym()) {
  return gym.id === "home" || !gym.dumbbells ? (state.dumbbells || DEFAULT_DUMBBELLS) : gym.dumbbells;
}

function ownsEquipment(id) {
  if (!id) return true; // nothing special needed
  const eq = gymEquipment();
  return id in eq ? !!eq[id] : !!DEFAULT_EQUIPMENT[id];
}

function hasGear(list) {
  return (list || []).every(ownsEquipment);
}

// A block exercise swapped for one of its alternatives: same slot (sets, reps, rest, superset,
// maintenance hold), the alternative's own kind and cue, and its own progression history.
function blockSwapConfig(routine, name) {
  for (const base of routine.exercises) {
    const alt = (BLOCK_SWAPS[base.name] || []).find(a => a.name === name);
    if (!alt) continue;
    return {
      ...base, name: alt.name, kind: alt.kind, cue: alt.cue, swapFor: base.name, needs: undefined,
      perSide: alt.perSide != null ? alt.perSide : base.perSide,
      barbell: alt.kind === "barbell",
      start: alt.kind === "weighted" ? 0 : null,
      increment: alt.kind === "weighted" || alt.kind === "cable" ? 2.5 : 5,
      warmup: alt.kind === "barbell" ? "ramp" : undefined,
    };
  }
  return null;
}

// Which alternatives the gym you're at can do, closest first.
function availableSwaps(baseName) {
  return (BLOCK_SWAPS[baseName] || []).filter(a => hasGear(a.gear));
}

// A block exercise as it should go on a day at this gym: itself, the closest alternative the gym
// has, or nothing. Optional exercises (a \`needs\` piece of kit, like the low-pulley leg curl) only
// stand in with a machine — at home they just wait for the kit.
function blockExerciseForGym(routine, ex) {
  const gear = (BLOCK_GEAR[ex.name] || []).concat(ex.needs ? [ex.needs] : []);
  if (hasGear(gear)) return ex;
  const alt = availableSwaps(ex.name).find(a => !ex.needs || a.kind === "machine");
  return alt ? blockSwapConfig(routine, alt.name) : null;
}

// The finishers to suggest for a day, in the plan's order: for each slot, the option you own
// and did least recently (never-done ones in plan order). A slot already covered — one of its
// options is on the day — comes back marked done instead of suggesting a second one.
function extraPlanFor(day) {
  const routine = routineForDay(day);
  if (isBlock(routine)) return EXTRA_PLAN["block" + routine.blockKey] || [];
  return EXTRA_PLAN[isStrongLifts(routine) && routine.slLetter] || EXTRA_PLAN.default;
}

function extraSuggestions(day, dateKey) {
  const onDay = new Set(day.workout.exercises.map(e => e.name));
  const lastDone = name => {
    const last = lastSessionFor(name, addDays(dateKey, 1));
    return last ? last.dateKey : "";
  };
  const picks = [];
  for (const slot of extraPlanFor(day)) {
    const covered = slot.options.find(n => onDay.has(n));
    if (covered) { picks.push({ ...slot, name: covered, done: true }); continue; }
    const owned = slot.options
      .map(n => EXTRA_EXERCISES.find(x => x.name === n))
      .filter(x => x && ownsEquipment(x.needs));
    if (!owned.length) continue;
    const pick = owned.map((x, i) => ({ x, i, last: lastDone(x.name) }))
      .sort((a, b) => a.last.localeCompare(b.last) || a.i - b.i)[0].x;
    picks.push({ ...slot, ...pick, done: false });
  }
  return aimAtLaggingMuscles(day, dateKey, picks);
}

// The main muscle an exercise trains (its weight-1 group), or null.
function mainMuscle(name) {
  const m = EXERCISE_MUSCLES[name];
  return m ? (Object.keys(m).find(g => m[g] === 1) || null) : null;
}

// Sets per muscle this week as they'll stand after today: logged sets Monday through yesterday,
// plus every set laid out today (done or not) — so today's chest work counts before it's done.
function weekSetsIncludingToday(day, dateKey) {
  const out = setsPerMuscle(weekStartKey(dateKey), addDays(dateKey, -1));
  for (const a of day.activities || []) for (const x of a.exercises || []) {
    const m = EXERCISE_MUSCLES[x.name];
    if (m) for (const [g, w] of Object.entries(m)) out[g] = (out[g] || 0) + (Number(x.sets) || 1) * w;
  }
  for (const ex of day.workout.exercises) {
    const m = EXERCISE_MUSCLES[ex.name] || (ex.muscle ? { [ex.muscle]: 1 } : null);
    if (!m) continue;
    for (const [g, w] of Object.entries(m)) out[g] = (out[g] || 0) + (ex.sets || []).length * w;
  }
  return out;
}

// Things that only the add-ons train in the block. From Wednesday on, one still at zero gets a
// catch-up pick on a lifting day that doesn't already have a slot for it.
const CATCH_UP = { Calves: ["Standing Calf Raise (Dumbbell)"], Abs: ["Cable Crunch", "Barbell Rollout (Knees)", "Plank"] };

// Puts the muscles that are behind this week (under 10 sets) first, fewest first, and says how
// many sets each has; the plan's order still breaks ties.
function aimAtLaggingMuscles(day, dateKey, picks) {
  const week = weekSetsIncludingToday(day, dateKey);
  const tagged = picks.map((p, i) => {
    const g = mainMuscle(p.name);
    return { ...p, muscle: g, weekSets: g ? Math.round(week[g] * 2) / 2 : null, order: i };
  });
  const routine = routineForDay(day);
  const dow = (parseKey(dateKey).getDay() + 6) % 7; // Monday = 0
  if (isBlock(routine) && !routine.cardio && dow >= 2) {
    const covered = new Set(tagged.map(p => p.muscle));
    for (const [g, names] of Object.entries(CATCH_UP)) {
      if (covered.has(g) || (week[g] || 0) > 0) continue;
      const x = names.map(n => EXTRA_EXERCISES.find(e => e.name === n)).find(e => e && ownsEquipment(e.needs) && !day.workout.exercises.some(d => d.name === e.name));
      if (x) { tagged.push({ label: `Catch-up: ${g.toLowerCase()}`, reason: `No ${g.toLowerCase()} sets yet this week.`, ...x, done: false, muscle: g, weekSets: 0, order: 99 }); break; }
    }
  }
  const lagging = p => !p.done && p.weekSets != null && p.weekSets < 10;
  return tagged.sort((a, b) => (lagging(b) - lagging(a)) || (lagging(a) && lagging(b) ? a.weekSets - b.weekSets : 0) || a.order - b.order);
}

// "Add ~10 min" / "Add ~15 min": the most important add-ons that fit, in order (never skipping
// one to squeeze a later one in) — a button only when it adds something less than everything.
function extrasWithin(open, limit) {
  const out = [];
  let total = 0;
  for (const x of open) {
    if (total + x.minutes > limit) break;
    total += x.minutes;
    out.push(x);
  }
  return out;
}

function extraTimeChoices(open) {
  const out = [];
  for (const limit of [10, 15]) {
    const count = extrasWithin(open, limit).length;
    if (count && count < open.length && !out.some(c => c.count === count)) out.push({ minutes: limit, count });
  }
  return out;
}

function renderExtraPanel(day) {
  if (!extraPlanFor(day).length) return "";
  if (!extraPanelOpen) {
    return `<button class="btn secondary extra-toggle" data-action="toggleExtraPanel" style="width:100%; margin-top:8px;">⏱ Have extra time? Finish the session</button>`;
  }
  const picks = extraSuggestions(day, viewDate);
  const open = picks.filter(p => !p.done);
  const minutes = open.reduce((sum, p) => sum + p.minutes, 0);
  return `
    <div class="extra-panel">
      <div class="row"><h3 style="margin:0;">Finish the session</h3><button class="icon-btn" data-action="toggleExtraPanel" aria-label="Close">✕</button></div>
      <div class="meal-item-macro" style="margin:4px 0 10px;">What I'd add, most useful first — muscles under 10 sets this week (counting today) lead. Stop whenever you run out of time.</div>
      ${picks.map((x, i) => `
        <div class="extra-pick ${x.done ? "done" : ""}">
          <div class="extra-num">${i + 1}</div>
          <div style="flex:1; min-width:0;">
            <div class="meal-item-label">${x.name}${x.done ? "" : ` <span class="recurring-tag">${x.sets}×${x.reps}${x.unit === "sec" ? "s" : ""}${x.perSide ? "/side" : ""} · ~${x.minutes} min</span>`}</div>
            <div class="meal-item-macro"><strong>${x.label}:</strong> ${x.reason}${!x.done && x.weekSets != null ? ` <span class="week-sets ${x.weekSets < 10 ? "low" : ""}">${x.muscle} · ${x.weekSets} set${x.weekSets === 1 ? "" : "s"} this week</span>` : ""}</div>
          </div>
          ${x.done ? `<span class="extra-added">Added ✓</span>` : `<button class="btn" data-action="addExtra" data-name="${x.name}">Add</button>`}
        </div>
      `).join("")}
      ${open.length > 1 ? `
        <div class="extra-add-row">
          ${extraTimeChoices(open).map(c => `<button class="btn secondary" data-action="addExtrasMinutes" data-min="${c.minutes}">Add ~${c.minutes} min (${c.count})</button>`).join("")}
          <button class="btn" data-action="addAllExtras">Add all ${open.length} (~${minutes} min)</button>
        </div>` : ""}
      ${!picks.length ? `<div class="empty-state">Nothing to suggest with the equipment in Settings.</div>` : ""}
    </div>
  `;
}

// ---------- Home block: the day, top to bottom ----------

function demoUrl(name) {
  return "https://www.youtube.com/results?search_query=" + encodeURIComponent(name + " exercise form");
}

// "How it looks" (an Everkinetic start/finish drawing, when there is one) and a demo-video
// search for every exercise.
function renderMediaRow(name, demoName) {
  const id = EXERCISE_MEDIA[name];
  const open = !!id && mediaOpen.has(name);
  return `
    <div class="ex-media-row">
      ${id ? `<button class="btn secondary ex-media-btn" data-action="toggleMedia" data-name="${name}">${open ? "Hide drawing" : "📷 How it looks"}</button>` : ""}
      <a class="btn secondary ex-media-btn" href="${demoUrl(demoName || name)}" target="_blank" rel="noopener">▶ Watch a demo</a>
    </div>
    ${open ? `
      <figure class="ex-media">
        <div class="ex-media-pair">
          <img src="media/exercises/${id}-relaxation.png" alt="${name}: start position" loading="lazy">
          <img src="media/exercises/${id}-tension.png" alt="${name}: finish position" loading="lazy">
        </div>
        <figcaption>Start → finish. Drawing by <a href="http://everkinetic.com" target="_blank" rel="noopener">Everkinetic</a> (Greg Priday), <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.</figcaption>
      </figure>` : ""}
  `;
}

function renderBlockHeader(routine) {
  const week = blockWeek(viewDate);
  const deloadExtra = deloadWeekFor(viewDate) ? ` <strong>Deload week</strong> — everything's at ${Math.round(DELOAD_WEEK_FACTOR * 100)}%.` : "";
  return `
    <div class="block-header">
      <div class="block-week">${week <= BLOCK_WEEKS ? `Week ${week} of ${BLOCK_WEEKS}` : "Block complete"}</div>
      <div class="block-day">${routine.name}</div>
      <div class="meal-item-macro">${routine.cardio
        ? "Home cardio — keeps your engine (and your PFA) in shape without leaving the house. Doesn't touch your lifting weights."
        : BLOCK_EFFORT[week] || "The 6 weeks are done — retest on the InBody under the same conditions and pick what's next. Until then, keep progressing."}${routine.cardio ? "" : deloadExtra}</div>
      ${routine.cardio ? "" : `<button class="btn secondary hang-link" data-action="goHangboardSession">🧗 Hangboard session (optional) →</button>`}
    </div>
  `;
}

function blockDayProgress(day) {
  return day.workout.block || (day.workout.block = { warmupDone: [], fingerDone: [] });
}

function renderBlockWarmup(day, routine) {
  const done = blockDayProgress(day).warmupDone;
  const items = routine.warmup || [];
  const all = items.length && items.every((_, i) => done[i]);
  return `
    <div class="flow-section ${all ? "done" : ""}">
      <div class="flow-title">Warm-up <span class="flow-sub">${all ? "done ✓" : `about ${items.length > 2 ? 4 : 2} min`}</span></div>
      ${items.map((t, i) => `
        <label class="check-row flow-check ${done[i] ? "done" : ""}">
          <input type="checkbox" data-action="toggleBlockWarmup" data-idx="${i}" ${done[i] ? "checked" : ""}>
          <span>${t}</span>
        </label>`).join("")}
    </div>
  `;
}

function fingerWarmupComplete(day) {
  const done = blockDayProgress(day).fingerDone;
  return FINGER_WARMUP_STEPS.every((_, i) => done[i]);
}

function renderFingerWarmup(day) {
  const done = blockDayProgress(day).fingerDone;
  const all = fingerWarmupComplete(day);
  const running = timerContext && timerContext.kind === "fingerStep" && timerContext.dateKey === viewDate && timerPhase && timerPhase !== "done";
  return `
    <div class="flow-section ${all ? "done" : ""}">
      <div class="flow-title">Finger warm-up <span class="flow-sub">${all ? "done ✓" : "about 5 min — before any hangboard set"}</span></div>
      ${FINGER_WARMUP_STEPS.map((st, i) => `
        <div class="flow-step ${done[i] ? "done" : ""}">
          <label class="check-row flow-check ${done[i] ? "done" : ""}">
            <input type="checkbox" data-action="toggleFingerStep" data-idx="${i}" ${done[i] ? "checked" : ""}>
            <span>${st.label}${st.hang ? ` — ${st.hang.reps} × ${st.hang.work} s, ${st.hang.rest} s rest` : ""}</span>
          </label>
          ${st.hang && !done[i] ? `<button class="btn ${running && timerContext.stepIdx === i ? "" : "secondary"} flow-go" data-action="startFingerStep" data-idx="${i}">${running && timerContext.stepIdx === i ? "On the timer ↓" : "▶ Start"}</button>` : ""}
        </div>`).join("")}
    </div>
  `;
}

function renderHangboardBlock(ex, exIdx, cfg, day) {
  const p = blockPrescription(cfg, viewDate);
  const done = loggedSets(ex).length;
  const remaining = ex.sets.length - done;
  const note = p.deload ? BLOCK_HANGBOARD_NOTES.deload : p.week >= 4 ? BLOCK_HANGBOARD_NOTES.late : BLOCK_HANGBOARD_NOTES.early;
  const running = timerContext && timerContext.kind === "repeaters" && timerContext.dateKey === viewDate && timerPhase && timerPhase !== "done";
  return `
    <div class="exercise-block hang-block">
      <div class="row">
        <h3 style="margin:0;">Hangboard <span class="recurring-tag">${blockSchemeLabel(cfg, p)}</span></h3>
        <span class="meal-item-macro">${done}/${ex.sets.length}</span>
      </div>
      ${renderMediaRow(ex.name, "hangboard repeaters 7 3")}
      <div class="meal-item-macro acc-cue">${note}</div>
      <div class="meal-item-macro" style="margin:6px 0 8px;">Each set: ${BLOCK_REPEATERS.reps} hangs, ${BLOCK_REPEATERS.work} s on / ${BLOCK_REPEATERS.rest} s off, ${formatRest(BLOCK_REPEATERS.restBetweenSets)} between sets. The timer logs each set as it finishes.</div>
      ${!fingerWarmupComplete(day) && !done ? `<div class="meal-item-macro" style="color:var(--warn); margin-bottom:8px;">Finish the finger warm-up above first.</div>` : ""}
      ${remaining > 0
        ? `<button class="btn ${running ? "secondary" : ""}" data-action="startRepeaters" data-ex="${exIdx}" style="width:100%; margin-bottom:8px;" ${running ? "disabled" : ""}>${running ? "Running — controls in the bar below" : `▶ Start ${remaining === ex.sets.length ? `repeaters (${remaining} sets)` : `the last ${remaining} set${remaining === 1 ? "" : "s"}`}`}</button>`
        : `<div class="meal-item-macro" style="margin-bottom:8px; color:var(--accent);">All sets done ✓</div>`}
      ${ex.sets.map((st, sIdx) => {
        const hit = Number(st.reps) > 0;
        return `
        <div class="set-row-flex">
          <div class="set-num">${sIdx + 1}</div>
          <div class="hang-set-label">${hit ? `${st.reps} hangs` : `${st.target || BLOCK_REPEATERS.reps} hangs`}</div>
          <button class="btn ${hit ? "" : "secondary"}" data-action="blockLogSet" data-ex="${exIdx}" data-set="${sIdx}" style="min-width:66px; padding:8px 10px;">✓</button>
        </div>`;
      }).join("")}
    </div>
  `;
}

function renderCardioBlock(ex, exIdx, cfg, day) {
  const row = ex.sets[0] || { reps: "", target: cfg.rounds };
  const done = Number(row.reps) || 0;
  const remaining = Math.max(0, cfg.rounds - done);
  const running = timerContext && timerContext.kind === "cardio" && timerContext.dateKey === viewDate && timerPhase && timerPhase !== "done";
  const minutes = Math.round((cfg.rounds * cfg.work + (cfg.rounds - 1) * cfg.rest) / 60);
  return `
    <div class="exercise-block">
      <div class="row">
        <h3 style="margin:0;">${ex.name} <span class="recurring-tag">${blockSchemeLabel(cfg)}</span></h3>
        <span class="meal-item-macro">${done}/${cfg.rounds}</span>
      </div>
      ${renderMediaRow(ex.name, cfg.kind === "intervals" ? "jump rope interval workout beginner" : "low impact cardio circuit at home")}
      <div class="meal-item-macro acc-cue">${cfg.cue}</div>
      ${cfg.stations ? `<ol class="cardio-stations">${cfg.stations.map(st => `<li>${st}</li>`).join("")}</ol>` : ""}
      ${cfg.gearNote ? `<div class="meal-item-macro acc-cue">🦺 ${cfg.gearNote}</div>` : ""}
      <div class="meal-item-macro" style="margin:6px 0 8px;">About ${minutes} min on the timer — it beeps at every switch and counts rounds as you go.</div>
      ${remaining > 0
        ? `<button class="btn ${running ? "secondary" : ""}" data-action="startCardio" data-ex="${exIdx}" style="width:100%; margin-bottom:8px;" ${running ? "disabled" : ""}>${running ? "Running — controls in the bar below" : `▶ Start${done ? ` the last ${remaining} round${remaining === 1 ? "" : "s"}` : ""} (${remaining} × ${cfg.kind === "circuit" ? `${Math.round(cfg.work / 60)} min` : `${cfg.work} s`})`}</button>`
        : `<div class="meal-item-macro" style="margin-bottom:8px; color:var(--accent);">Done ✓</div>`}
      <div class="set-row-flex">
        <div class="hang-set-label">${done ? `${done} of ${cfg.rounds} rounds` : `${cfg.rounds} rounds`}</div>
        <button class="btn ${done >= cfg.rounds ? "" : "secondary"}" data-action="blockLogSet" data-ex="${exIdx}" data-set="0" style="min-width:66px; padding:8px 10px;">✓ all</button>
      </div>
    </div>
  `;
}

function renderBlockExerciseBlock(ex, exIdx, cfg, day) {
  const p = blockPrescription(cfg, viewDate);
  const done = loggedSets(ex).length;
  const firstWeighted = ex.sets.find(st => st.weight !== "" && st.weight != null);
  const workKg = firstWeighted ? firstWeighted.weight : p.weightKg;
  const warmups = cfg.warmup === "ramp" && Number(workKg) > 0 ? slWarmupSets(workKg, cfg)
    : cfg.warmup === "bodyweight" ? (Number(workKg) > 0 ? [{ label: "Bodyweight", reps: 5 }, { label: "Bodyweight", reps: 3 }] : [{ label: "Bodyweight, easy", reps: 3 }]) : [];
  const weightPlaceholder = cfg.kind === "bodyweight" ? "BW" : cfg.kind === "weighted" ? `+${state.weightUnit}` : state.weightUnit;
  return `
    <div class="exercise-block">
      <div class="row">
        <h3 style="margin:0;">${ex.name} <span class="recurring-tag">${blockSchemeLabel(cfg, p)}</span></h3>
        <div style="display:flex; gap:8px; align-items:center; flex-shrink:0;">
          <span class="meal-item-macro">${done}/${ex.sets.length}</span>
          ${(BLOCK_SWAPS[cfg.swapFor || ex.name] || []).length ? `<button class="swap-btn" data-action="toggleBlockSwap" data-ex="${exIdx}" aria-label="Swap exercise">⇄ Swap</button>` : ""}
        </div>
      </div>
      ${cfg.swapFor ? `<div class="meal-item-macro swapped-note">In place of ${cfg.swapFor}</div>` : ""}
      ${swapExerciseIndex === exIdx ? renderBlockSwapSheet(ex, exIdx, cfg, routineForDay(day)) : ""}
      ${renderMediaRow(ex.name)}
      ${cfg.cue ? `<div class="meal-item-macro acc-cue">${cfg.cue}</div>` : ""}
      <div class="meal-item-macro" style="margin:6px 0 8px;">${blockNote(p, cfg)} Rest ${formatRest(cfg.rest || ACCESSORY_REST_SECONDS)}${cfg.superset ? " after the pair" : ""}.</div>
      ${warmups.length ? `<div class="warmup-list"><div class="meal-item-macro">Warm-up sets — tick each to start a ${formatRest(restTimes().warmup)} rest (not logged)${cfg.kind === "barbell" ? ". Plates per side:" : ":"}</div>${warmups.map((r, wIdx) => `<label class="warmup-row ${(ex.warmupDone || [])[wIdx] ? "done" : ""}"><input type="checkbox" data-action="slToggleWarmup" data-ex="${exIdx}" data-idx="${wIdx}" ${(ex.warmupDone || [])[wIdx] ? "checked" : ""}><span class="warmup-load">${r.label || r.weight} × ${r.reps}</span><span class="plate-calc-label">${cfg.kind === "barbell" && r.weight ? plateSummary(r.weight) : ""}</span></label>`).join("")}</div>` : ""}
      ${(() => { const lastSets = lastSessionSetsFor(ex.name, viewDate) || []; return ex.sets.map((st, sIdx) => {
        const reps = Number(st.reps) || 0;
        const target = Number(st.target) || p.hi;
        return `
        <div class="set-row-flex">
          <div class="set-num">${sIdx + 1}</div>
          ${sessionView && cfg.kind !== "bodyweight" ? `<div class="stepper"><button class="step-btn" data-action="stepWeight" data-ex="${exIdx}" data-set="${sIdx}" data-dir="-1" data-step="${blockLoadStep(cfg)}" aria-label="Less weight">−</button>` : ""}
          <input type="number" inputmode="decimal" placeholder="${weightPlaceholder}" data-action="setField" data-ex="${exIdx}" data-set="${sIdx}" data-field="weight" value="${toDisplayWeight(st.weight)}">
          ${sessionView && cfg.kind !== "bodyweight" ? `<button class="step-btn" data-action="stepWeight" data-ex="${exIdx}" data-set="${sIdx}" data-dir="1" data-step="${blockLoadStep(cfg)}" aria-label="More weight">+</button></div>` : ""}
          <input type="number" inputmode="numeric" placeholder="${target}${sessionView ? "" : cfg.perSide ? "/side" : " reps"}" data-action="setField" data-ex="${exIdx}" data-set="${sIdx}" data-field="reps" value="${st.reps ?? ""}">
          <button class="btn ${reps ? "" : "secondary"} ${justLogged === `${exIdx}-${sIdx}` ? "just-logged" : ""}" data-action="blockLogSet" data-ex="${exIdx}" data-set="${sIdx}" style="min-width:58px; padding:8px 10px;">✓ ${reps || target}</button>
          <button class="remove-set" data-action="removeSet" data-ex="${exIdx}" data-set="${sIdx}">✕</button>
        </div>
        ${setCompareLine(lastSets[sIdx], st, target, cfg.kind, null)}
        ${cfg.kind === "barbell" && sIdx === 0 ? `<div data-plate-for="${exIdx}-0">${renderPlateCalc(st.weight)}</div>` : ""}`;
      }).join(""); })()}
      ${sessionView
        ? `<div class="row" style="gap:8px;"><button class="btn secondary" data-action="addSet" data-ex="${exIdx}" style="flex:1;">+ Add set</button>${ex.sets.length ? `<button class="btn secondary" data-action="removeSet" data-ex="${exIdx}" data-set="${ex.sets.length - 1}" style="flex:1;">− Remove set</button>` : ""}</div>`
        : `<button class="btn secondary" data-action="addSet" data-ex="${exIdx}" style="width:100%;">+ Add set</button>`}
    </div>
  `;
}

// Wraps back-to-back exercises in the same superset group in one box, with the rest rule.
function groupSupersets(routine, exercises, htmls) {
  if (!isBlock(routine)) return htmls.join("");
  const cfgOf = ex => (ex.quickAdd || ex.extra) ? null : blockConfig(routine, ex.name);
  let out = "";
  for (let i = 0; i < exercises.length;) {
    const cfg = cfgOf(exercises[i]);
    if (!cfg || !cfg.superset) { out += htmls[i]; i++; continue; }
    let j = i;
    while (j < exercises.length && (cfgOf(exercises[j]) || {}).superset === cfg.superset) j++;
    if (j - i < 2) { out += htmls[i]; i++; continue; }
    out += `<div class="superset"><div class="superset-head">Superset — one set of each, then rest ${formatRest(cfg.rest || ACCESSORY_REST_SECONDS)}</div>${htmls.slice(i, j).join("")}</div>`;
    i = j;
  }
  return out;
}

// Workout A / Workout B / Accessory buttons on a lifting day. The app picks A or B for you (the
// one after your last logged session); tapping another pins this day to it.
function renderStrongLiftsRoutinePicker(day, routine) {
  const choices = routinePool().filter(r => isStrongLifts(r) || isBlock(r)).concat(state.routines.filter(r => isAccessoryDay(r) && r.active));
  if (choices.length < 2) return "";
  const label = r => isAccessoryDay(r) ? "Accessory" : isBlock(r) ? (r.short || r.name) : r.name.replace("StrongLifts ", "Workout ");
  return `
    <div class="routine-picker ${choices.length > 3 ? "compact" : ""}">
      ${choices.map(r => `<button class="btn ${r.id === routine.id ? "" : "secondary"}" data-action="slPickRoutine" data-routine="${r.id}">${label(r)}</button>`).join("")}
    </div>
  `;
}

// One exercise on a lifting day, whatever kind it is (block, StrongLifts, accessory, extra, freeform).
function renderWorkoutExercise(day, routine, ex, exIdx) {
  const w = day.workout;
      const bCfg = ex.quickAdd || ex.extra ? null : blockConfig(routine, ex.name);
      if (bCfg) {
        if (bCfg.kind === "hangboard") return renderHangboardBlock(ex, exIdx, bCfg, day);
        if (isCardioKind(bCfg.kind)) return renderCardioBlock(ex, exIdx, bCfg, day);
        return renderBlockExerciseBlock(ex, exIdx, bCfg, day);
      }
      const slCfg = ex.quickAdd ? null : strongLiftsConfig(routine, ex.name);
      if (slCfg) return renderStrongLiftsExerciseBlock(ex, exIdx, slCfg, w);
      const accCfg = accessoryConfigFor(routine, ex);
      if (accCfg) return renderAccessoryBlock(ex, exIdx, accCfg);
      const last = lastSessionFor(ex.name, viewDate);
      const lastFullSets = lastFullSessionSets(ex.name, viewDate);
      return `
      <div class="exercise-block">
        <div class="row">
          <h3 style="margin:0;">${ex.name}${ex.quickAdd ? ` <span class="recurring-tag">one-time</span>` : ""}</h3>
          <div style="display:flex; gap:6px;">
            <button class="icon-btn" data-action="toggleSwapExercise" data-ex="${exIdx}" aria-label="Swap exercise">⇄</button>
            ${ex.quickAdd ? `<button class="icon-btn" data-action="removeQuickAddExercise" data-ex="${exIdx}">✕</button>` : ""}
          </div>
        </div>
        ${swapExerciseIndex === exIdx ? renderExerciseSwapSheet(ex, exIdx, w.exercises.filter((_, i) => i !== exIdx).map(e => e.name)) : ""}
        ${renderMediaRow(ex.name)}
        <input type="text" placeholder="Add a cue/note…" data-action="setExerciseNote" data-name="${ex.name}" value="${state.exerciseNotes[ex.name] || ""}" style="font-size:12px; padding:6px 8px; margin-bottom:8px; margin-top:6px;">
        <div class="meal-item-macro">Target: ${routine.setTarget.min}-${routine.setTarget.max} sets × ${routine.repTarget.min}-${routine.repTarget.max} reps</div>
        <div class="meal-item-macro" style="margin-bottom:8px;">${progressionNote(last, routine)}</div>
        ${ex.barbell && last ? `<div class="meal-item-macro" style="margin-bottom:8px;">Warm-up ramp: ${warmupSetSuggestions(last.weight).map(w => formatKgLb(w)).join(" → ")} → ${formatKgLb(last.weight)} working</div>` : ""}
        ${(() => {
          const priorBest = priorBestEst1RM(ex.name);
          return ex.sets.map((s, sIdx) => `
          <div class="set-row">
            <div class="set-num">${sIdx + 1}</div>
            <input type="number" inputmode="decimal" placeholder="${state.weightUnit}" data-action="setField" data-ex="${exIdx}" data-set="${sIdx}" data-field="weight" value="${toDisplayWeight(s.weight)}">
            <input type="number" inputmode="numeric" placeholder="${routine.repTarget.min}-${routine.repTarget.max}" data-action="setField" data-ex="${exIdx}" data-set="${sIdx}" data-field="reps" value="${s.reps ?? ""}">
            <button class="remove-set" data-action="removeSet" data-ex="${exIdx}" data-set="${sIdx}">✕</button>
          </div>
          ${ex.barbell ? `<div data-plate-for="${exIdx}-${sIdx}">${renderPlateCalc(s.weight)}</div>` : ""}
          ${isSetPR(s.weight, s.reps, priorBest) ? `<div class="pr-badge">🏆 New PR — est. 1RM ${formatKgLb(estimated1RM(Number(s.weight) || 0, Number(s.reps) || 0))}</div>` : ""}
        `).join("");
        })()}
        <div class="row" style="gap:8px;">
          <button class="btn secondary" data-action="addSet" data-ex="${exIdx}" style="flex:1;">+ Add set</button>
          ${ex.sets.length ? `<button class="btn secondary" data-action="repeatLastSet" data-ex="${exIdx}" style="flex:1;">Repeat last set</button>` : ""}
        </div>
        ${lastFullSets ? `<button class="btn secondary" data-action="fillFromLastSession" data-ex="${exIdx}" style="width:100%; margin-top:8px;">Fill from last session (${lastFullSets.length} set${lastFullSets.length === 1 ? "" : "s"})</button>` : ""}
      </div>
    `;
}

function renderQuickAddExercise() {
  return `
      <div style="margin-top:8px;">
        <button class="btn secondary" data-action="toggleQuickAddExercise" style="width:100%;">${quickAddExerciseOpen ? "Cancel" : "+ Quick add an exercise (one-time)"}</button>
        ${quickAddExerciseOpen ? `
          <div class="sheet-backdrop" data-action="toggleQuickAddExercise"></div>
          <div class="quick-add-form sheet-panel">
            <div class="field"><label>Exercise name</label><input type="text" id="quickadd-exercise-name" placeholder="Search, or type a new exercise…" data-action="filterExercisePickList" autocomplete="off"></div>
            <div class="food-pick-list" id="quickadd-exercise-pick-list" style="margin-bottom:10px;">
              ${[...new Set([...RESISTANCE_EXERCISES, ...state.routines.flatMap(r => r.exercises.map(e => e.name))])].sort().map(n => `
                <div class="food-pick-row" data-exercise-label="${n.toLowerCase()}">
                  <button class="btn secondary food-pick-add" data-action="selectQuickAddExerciseName" data-name="${n}" style="width:100%;">${n}</button>
                </div>
              `).join("")}
            </div>
            <label style="display:flex; align-items:center; gap:6px; margin-bottom:10px; font-size:12px; color:var(--text-dim);">
              <input type="checkbox" id="quickadd-exercise-barbell" style="width:auto;"> Barbell (plate calculator)
            </label>
            <button class="btn" data-action="submitQuickAddExercise" style="width:100%;">Add for today</button>
          </div>
        ` : ""}
      </div>
  `;
}

function renderWorkoutBody(day) {
  const w = day.workout;
  if (w.type === "resistance") {
    const routine = routineForDay(day);
    const routineHeader = isBlock(routine)
      ? renderStrongLiftsRoutinePicker(day, routine) + renderBlockHeader(routine) + renderBlockWarmup(day, routine) + (routine.exercises.some(e => e.kind === "hangboard") ? renderFingerWarmup(day) : "")
      : isAccessoryDay(routine)
      ? renderStrongLiftsRoutinePicker(day, routine) + `<div class="meal-item-macro" style="margin-bottom:10px;"><strong>${routine.name}</strong> — on top of A/B; doesn't change the rotation or your main lifts. Short on time? Just the row, back extensions and carries (~15 min). Best not the day before a B day — it tires the back and hamstrings you deadlift with.</div>`
      : isStrongLifts(routine)
      ? renderStrongLiftsRoutinePicker(day, routine) + `<div class="meal-item-macro" style="margin-bottom:10px;"><strong>${routine.name}</strong> — every work set is the same weight; tap ✓ as you finish each set.${deloadWeekFor(viewDate) ? ` <strong>Deload week</strong> — everything's at ${Math.round(DELOAD_WEEK_FACTOR * 100)}%, take it easy.` : ""}</div>`
      : routine.name ? `<div class="meal-item-macro" style="margin-bottom:10px;">Routine: <strong>${routine.name}</strong></div>` : "";
    const sessionButton = w.startedAt ? renderWorkoutTimerControl(day)
      : `<button class="btn" data-action="startSession" style="width:100%; margin-bottom:12px;">${dayHasLoggedSets(day) ? "Open workout mode" : "▶ Start in workout mode"}</button>`;
    return sessionButton + routineHeader + groupSupersets(routine, w.exercises, w.exercises.map((ex, exIdx) => renderWorkoutExercise(day, routine, ex, exIdx))) + renderExtraPanel(day) + renderQuickAddExercise();
  }
  if (w.type === "run") {
    return `
      <div class="two-col">
        <div class="field"><label>Miles</label><input type="number" inputmode="decimal" step="0.1" data-action="setRunField" data-field="miles" value="${w.run.miles}"></div>
        <div class="field"><label>Time (min : sec)</label><div class="time-pair"><input type="number" inputmode="numeric" placeholder="min" data-action="setRunField" data-field="minutes" value="${w.run.minutes}"><span>:</span><input type="number" inputmode="numeric" placeholder="sec" min="0" max="59" data-action="setRunField" data-field="seconds" value="${w.run.seconds ?? ""}"></div></div>
      </div>
      <h3 style="margin-top:16px; margin-bottom:4px;">Core work</h3>
      <div class="meal-item-macro" style="margin-bottom:10px;">10-15 min total, progressive — add reps/time/weight weekly</div>
      ${w.core.map((ex, exIdx) => renderCoreExerciseBlock(ex, exIdx)).join("")}
      <div style="margin-top:8px;">
        <button class="btn secondary" data-action="toggleQuickAddCore" style="width:100%;">${quickAddCoreOpen ? "Cancel" : "+ Quick add a core exercise (one-time)"}</button>
        ${quickAddCoreOpen ? `
          <div class="sheet-backdrop" data-action="toggleQuickAddCore"></div>
          <div class="quick-add-form sheet-panel">
            <div class="field"><label>Exercise name</label><input type="text" id="quickadd-core-name" placeholder="e.g. Side Plank"></div>
            <div class="field">
              <label>Type</label>
              <select id="quickadd-core-type">
                <option value="reps">Reps (bodyweight)</option>
                <option value="duration">Duration (timed hold)</option>
                <option value="weighted-reps">Weighted reps</option>
              </select>
            </div>
            <button class="btn" data-action="submitQuickAddCore" style="width:100%;">Add for today</button>
          </div>
        ` : ""}
      </div>
    `;
  }
  if (w.type === "boulder") {
    const climbs = w.boulder.climbs;
    const tally = CLIMBING_GRADES.map(g => ({ grade: g, count: climbs.filter(c => c.grade === g).length })).filter(t => t.count > 0);
    const warmupDone = w.boulder.warmupDone;
    const warmupChecklist = `
      <h3 style="margin-bottom:8px;">Warm-up</h3>
      ${CLIMBING_WARMUP_STEPS.map((step, i) => `
        <div class="meal-item">
          <button class="todo-check ${warmupDone[i] ? "checked" : ""}" data-action="toggleWarmupStep" data-idx="${i}"></button>
          <div class="todo-label">${step.label}</div>
        </div>
      `).join("")}
    `;
    return `
      ${renderWorkoutTimerControl(day)}
      ${warmupChecklist}
      ${renderClimbingPhaseNote(day)}
      <div class="field">
        <label>Session type</label>
        <div class="toggle-pill">
          ${BOULDER_SESSION_TYPES.map(t => `<button data-action="setBoulderSessionType" data-type="${t}" class="${w.boulder.sessionType === t ? "active" : ""}">${t}</button>`).join("")}
        </div>
      </div>
      ${w.boulder.sessionType ? `<div class="meal-item-macro" style="margin-bottom:10px;">${BOULDER_SESSION_GUIDANCE[w.boulder.sessionType]}</div>` : ""}
      ${renderBoulderGrid(w.boulder.sessionType, w.boulder.grid)}
      <div class="field"><label>Session length (minutes)</label><input type="number" inputmode="numeric" data-action="setBoulderMinutes" value="${w.boulder.minutes}"></div>
      <h3 style="margin-top:16px; margin-bottom:8px;">Log a climb</h3>
      <div class="grade-grid">
        ${CLIMBING_GRADES.map(g => `<button class="btn secondary" data-action="logClimb" data-grade="${g}">${g}</button>`).join("")}
      </div>
      ${climbs.length ? `
        <div class="meal-item-macro" style="margin-top:10px;">${climbs.length} climb${climbs.length === 1 ? "" : "s"} — ${tally.map(t => `${t.grade}×${t.count}`).join(", ")}</div>
        <div style="margin-top:8px;">
          ${climbs.map((c, i) => `
            <div class="meal-item">
              <div class="meal-item-label">${c.grade}</div>
              <div class="row" style="gap:6px; flex:0 0 auto;">
                <button class="btn secondary" data-action="cycleClimbOutcome" data-idx="${i}" style="padding:4px 10px; font-size:12px;">${c.outcome || "Send"}</button>
                ${c.photoId
                  ? `<button class="icon-btn" data-action="viewClimbPhoto" data-idx="${i}">🖼</button>`
                  : `<label class="icon-btn" style="display:inline-flex; align-items:center; justify-content:center; cursor:pointer;">📷<input type="file" accept="image/*" capture="environment" data-action="addClimbPhoto" data-idx="${i}" style="display:none;"></label>`}
                <button class="icon-btn" data-action="removeClimb" data-idx="${i}">✕</button>
              </div>
            </div>
            <div data-climb-photo-view="${i}" data-expanded="0"></div>
          `).join("")}
        </div>
      ` : `<div class="empty-state" style="margin-top:10px;">No climbs logged yet — tap a grade above as you send.</div>`}
      <h3 style="margin-top:16px; margin-bottom:8px;">Session rating</h3>
      <div class="row" style="gap:6px;">
        ${[1, 2, 3, 4, 5].map(n => `<button class="btn ${w.boulder.rating === n ? "" : "secondary"}" data-action="setBoulderRating" data-value="${n}" style="flex:1;">${n}</button>`).join("")}
      </div>
    `;
  }
  return `<div class="empty-state">Rest day — nothing to log</div>`;
}

// ---------- Workouts tab (progression history) ----------

function collectExerciseHistory(name) {
  const rows = [];
  for (const [dateKey, day] of Object.entries(state.days)) {
    if (day.workout.type !== "resistance") continue;
    const ex = day.workout.exercises.find(e => e.name === name);
    const sets = ex ? loggedSets(ex) : [];
    if (!sets.length) continue;
    let topWeight = 0, topSet = null;
    for (const s of sets) {
      const w = Number(s.weight) || 0;
      if (w > topWeight || (w === topWeight && (!topSet || (Number(s.reps) || 0) > (Number(topSet.reps) || 0)))) { topWeight = w; topSet = s; }
    }
    if (topSet) rows.push({ dateKey, weight: Number(topSet.weight) || 0, reps: Number(topSet.reps) || 0, sets: sets.length });
  }
  rows.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  return rows;
}

function scheduledActivityLabel(scheduled) {
  return scheduled === null ? "Flexible / make-up day" : activityLabel(scheduled);
}

const DOW_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DOW_LABELS = { 0: "Sunday", 1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday", 6: "Saturday" };
const SCHEDULE_OPTIONS = [
  { value: "", label: "Flexible / make-up" },
  { value: "rest", label: "Rest" },
  { value: "resistance", label: "Resistance" },
  { value: "run", label: "Run + Core" },
  { value: "boulder", label: "Bouldering" },
];

function renderScheduleEditor() {
  return `
    <div class="quick-add-form">
      ${DOW_ORDER.map(dow => {
        const current = state.weeklySchedule[dow] ?? "";
        return `
        <div class="schedule-edit-row">
          <label>${DOW_LABELS[dow]}</label>
          <select data-action="setScheduleDay" data-dow="${dow}">
            ${SCHEDULE_OPTIONS.map(o => `<option value="${o.value}" ${current === o.value ? "selected" : ""}>${o.label}</option>`).join("")}
          </select>
        </div>`;
      }).join("")}
    </div>
  `;
}

function renderUpcomingSchedule(daysAhead) {
  const todayKey = formatDateKey(new Date());
  const rows = [];
  let previousType = state.days[addDays(todayKey, -1)]?.workout.type ?? null;
  for (let i = 0; i < daysAhead; i++) {
    const key = addDays(todayKey, i);
    const existing = state.days[key];
    const scheduled = existing ? existing.workout.type : suggestedWorkoutType(key, previousType);
    previousType = scheduled;
    rows.push(`
      <div class="meal-item">
        <div class="meal-item-label">${i === 0 ? "Today — " : ""}${niceDate(key)}</div>
        <span class="badge ${scheduled || "rest"}">${scheduledActivityLabel(scheduled)}${!existing ? " (predicted)" : ""}</span>
      </div>
    `);
  }
  return `
    <div class="card">
      <h2>Upcoming schedule</h2>
      <div class="meal-item-macro" style="margin-bottom:8px;">Adapts to what you actually did the day before — gated by finger recovery and recent session ratings, not locked to the fixed weekly slot. Always overridable on the day.</div>
      ${rows.join("")}
    </div>
  `;
}

// A standing answer to "am I actually running this program?" — the two things people get
// wrong are treating A and B as a weekday split and training it twice a week.
function renderBlockProgramCard() {
  const routines = blockRoutines();
  if (!routines.length) return "";
  if (!blockIsActive()) {
    return `
      <div class="card">
        <h2>6-week home block</h2>
        <div class="meal-item-macro" style="margin:8px 0 10px;">Saved and switched off, with all its history.</div>
        <button class="btn secondary" data-action="switchProgram" data-kind="block" style="width:100%;">Switch to the home block</button>
      </div>`;
  }
  const today = formatDateKey(new Date());
  const started = blockStartKey();
  const week = blockWeek(today);
  const next = nextRoutineFor(addDays(today, 1)); // counts a session already logged today
  const dw = deloadWeekFor(today);
  return `
    <div class="card">
      <h2>6-week home block</h2>
      <div class="meal-item-macro" style="margin:8px 0 6px;">
        ${started ? `<strong>${week <= BLOCK_WEEKS ? `Week ${week} of ${BLOCK_WEEKS}` : "Block complete"}</strong> — started ${niceDate(started)}.` : "<strong>Not started yet</strong> — week 1 begins with your first logged session."}
        Next session: <strong>${next ? next.name : "—"}</strong>
      </div>
      <div class="meal-item-macro" style="margin-bottom:10px;">Three lifting sessions that rotate by session — Push → Pull → Arms — so a missed day just shifts the next one. The two home cardio sessions (Intervals, Steady) are optional: start one any day from the Today card, and it doesn't move the rotation. Weights go up once every set reaches the top of its range; week 6 is a built-in deload. The hangboard is its own optional session on the Climb tab.</div>
      ${dw
        ? `<div class="meal-item-macro" style="margin-bottom:6px;"><strong>Deload week</strong> through ${niceDate(dw.end)} — weights at ${Math.round(DELOAD_WEEK_FACTOR * 100)}%, not counted toward progression.</div>
           <button class="btn secondary" data-action="endDeloadWeek" style="width:100%; margin-bottom:8px;">End the deload week early</button>`
        : `<button class="btn secondary" data-action="markDeload" style="width:100%; margin-bottom:8px;">Take a deload week (7 days at ${Math.round(DELOAD_WEEK_FACTOR * 100)}%)</button>`}
      <button class="btn secondary" data-action="switchProgram" data-kind="stronglifts" style="width:100%;">Switch back to StrongLifts</button>
      <div class="meal-item-macro" style="margin-top:6px;">StrongLifts A/B and Accessory Day are saved, switched off — nothing's deleted.</div>
    </div>`;
}

function renderStrongLiftsProgramCard() {
  const slRoutines = state.routines.filter(isStrongLifts);
  if (!slRoutines.length) return "";
  if (!slRoutines.some(r => r.active) && blockIsActive()) return ""; // the block card covers it
  const active = slRoutines.filter(r => r.active);
  const next = nextRoutineFor(formatDateKey(new Date()));
  const resistanceDays = scheduledResistanceDays();
  // In lifting-only mode you lift whenever you can and the rotation follows the sessions, so
  // the weekday count isn't worth nagging about.
  const scheduleOk = state.liftingOnly || resistanceDays === STRONGLIFTS_SESSIONS_PER_WEEK;
  return `
    <div class="card">
      <h2>StrongLifts 5×5</h2>
      <div class="meal-item-macro" style="margin:8px 0 10px;">
        Two workouts, three sessions a week, alternating — <strong>A / B / A</strong> one week,
        <strong>B / A / B</strong> the next, with a rest day between each. Add weight every
        session you hit all your reps; repeat the weight when you don't; after
        ${STRONGLIFTS_FAILS_BEFORE_DELOAD} stalls in a row at one weight the app cuts
        ${Math.round((1 - STRONGLIFTS_DELOAD_FACTOR) * 100)}% and you climb back.
      </div>
      ${active.length === 2
        ? `<div class="meal-item-macro">Next session: <strong>${next ? next.name : "—"}</strong></div>`
        : `<div class="meal-item-macro" style="color:var(--warn, #e0a940);">Both StrongLifts routines need to be Active for A/B to alternate — ${active.length} of 2 currently are.</div>`}
      ${deloadWeekFor(formatDateKey(new Date()))
        ? `<div class="meal-item-macro" style="margin:8px 0 6px;"><strong>Deload week</strong> through ${niceDate(deloadWeekFor(formatDateKey(new Date())).end)} — every lift at ${Math.round(DELOAD_WEEK_FACTOR * 100)}%, not counted toward progression.</div>
           <button class="btn secondary" data-action="endDeloadWeek" style="width:100%;">End the deload week early</button>`
        : `<button class="btn secondary" data-action="markDeload" style="width:100%; margin-top:8px;">Take a deload week (7 days at ${Math.round(DELOAD_WEEK_FACTOR * 100)}%)</button>`}
      <label style="display:flex; align-items:flex-start; gap:8px; margin-top:10px; font-size:13px;">
        <input type="checkbox" data-action="slToggleShortSessions" ${state.slShortSessions ? "checked" : ""} style="width:auto; margin-top:2px;">
        <span><strong>Short sessions</strong> — squat, bench or press, deadlift on B, then pull-ups and curls. Leaves rows off (pull-ups cover them); they stay in the routine.</span>
      </label>
      <div class="meal-item-macro" style="margin-top:6px;">
        ${state.liftingOnly
          ? `Lifting only: pick <strong>Lift</strong> on whatever day you train — A/B alternates by session.`
          : scheduleOk
          ? `Schedule: ${resistanceDays} resistance days a week ✓`
          : `Schedule: ${resistanceDays} resistance day${resistanceDays === 1 ? "" : "s"} a week — the program wants ${STRONGLIFTS_SESSIONS_PER_WEEK}.`}
      </div>
      ${scheduleOk ? "" : `
        <button class="btn secondary" data-action="setStrongLiftsSchedule" style="width:100%; margin-top:8px;">Set Mon / Wed / Fri as resistance days</button>
        <div class="meal-item-macro" style="margin-top:6px;">Overwrites whatever those three days are set to now; the other four days keep their current activity.</div>
      `}
    </div>
  `;
}

function renderRoutineManager() {
  const routineBlocks = state.routines.map(routine => {
    const canDelete = state.routines.length > 1;
    const exRows = routine.exercises.length ? routine.exercises.map((ex, idx) => `
      <div class="meal-item">
        <div style="flex:1; min-width:0;">
          <div class="meal-item-label">${ex.name}</div>
          ${ex.scheme ? `
            <div style="display:flex; gap:6px; align-items:flex-end; margin-top:4px;">
              <div class="field" style="margin:0; flex:1;"><label style="font-size:10px;">Sets</label><input type="number" inputmode="numeric" data-action="setSlExerciseField" data-routine="${routine.id}" data-idx="${idx}" data-field="sets" value="${ex.scheme.sets}" style="padding:6px;"></div>
              <div class="field" style="margin:0; flex:1;"><label style="font-size:10px;">Reps</label><input type="number" inputmode="numeric" data-action="setSlExerciseField" data-routine="${routine.id}" data-idx="${idx}" data-field="reps" value="${ex.scheme.reps}" style="padding:6px;"></div>
              <div class="field" style="margin:0; flex:1;"><label style="font-size:10px;">+ per session (${state.weightUnit})</label><input type="number" inputmode="decimal" step="${slRoundStep()}" data-action="setSlExerciseField" data-routine="${routine.id}" data-idx="${idx}" data-field="increment" value="${slIncrementDisplay(ex)}" style="padding:6px;"></div>
            </div>
          ` : ex.kind ? `
            <div style="display:flex; gap:6px; align-items:flex-end; margin-top:4px;">
              ${isCardioKind(ex.kind)
                ? `<div class="field" style="margin:0; flex:1;"><label style="font-size:10px;">Rounds</label><input type="number" inputmode="numeric" data-action="setBlockExerciseField" data-routine="${routine.id}" data-idx="${idx}" data-field="rounds" value="${ex.rounds}" style="padding:6px;"></div>`
                : `<div class="field" style="margin:0; flex:1;"><label style="font-size:10px;">Sets</label><input type="number" inputmode="numeric" data-action="setBlockExerciseField" data-routine="${routine.id}" data-idx="${idx}" data-field="sets" value="${ex.sets}" style="padding:6px;"></div>`}
              ${ex.kind === "hangboard" || isCardioKind(ex.kind) ? "" : `
              <div class="field" style="margin:0; flex:1;"><label style="font-size:10px;">Reps from</label><input type="number" inputmode="numeric" data-action="setBlockExerciseField" data-routine="${routine.id}" data-idx="${idx}" data-field="repMin" value="${ex.reps[0]}" style="padding:6px;"></div>
              <div class="field" style="margin:0; flex:1;"><label style="font-size:10px;">to</label><input type="number" inputmode="numeric" data-action="setBlockExerciseField" data-routine="${routine.id}" data-idx="${idx}" data-field="repMax" value="${ex.reps[1]}" style="padding:6px;"></div>
              <div class="field" style="margin:0; flex:1;"><label style="font-size:10px;">Rest (s)</label><input type="number" inputmode="numeric" step="15" data-action="setBlockExerciseField" data-routine="${routine.id}" data-idx="${idx}" data-field="rest" value="${ex.rest || ""}" style="padding:6px;"></div>`}
            </div>
            ${ex.superset ? `<div class="meal-item-macro" style="margin-top:2px;">Superset ${ex.superset}${ex.needs ? " · needs the low pulley" : ""}</div>` : ex.needs ? `<div class="meal-item-macro" style="margin-top:2px;">Shows up once the low pulley is checked in Settings → Equipment</div>` : ""}
          ` : ex.accessory ? `
            <div style="display:flex; gap:6px; align-items:flex-end; margin-top:4px;">
              <div class="field" style="margin:0; flex:1;"><label style="font-size:10px;">Sets</label><input type="number" inputmode="numeric" data-action="setAccExerciseField" data-routine="${routine.id}" data-idx="${idx}" data-field="sets" value="${ex.accessory.sets}" style="padding:6px;"></div>
              <div class="field" style="margin:0; flex:1;"><label style="font-size:10px;">${ex.accessory.unit === "sec" ? "Seconds" : "Reps"}${ex.perSide ? " / side" : ""}</label><input type="number" inputmode="numeric" data-action="setAccExerciseField" data-routine="${routine.id}" data-idx="${idx}" data-field="reps" value="${ex.accessory.reps}" style="padding:6px;"></div>
            </div>
          ` : `
          <label style="display:flex; align-items:center; gap:5px; font-size:11px; color:var(--text-dim); margin-top:2px;">
            <input type="checkbox" data-action="toggleRoutineExerciseBarbell" data-routine="${routine.id}" data-idx="${idx}" ${ex.barbell ? "checked" : ""} style="width:auto;"> Barbell (plate calculator)
          </label>
          `}
        </div>
        <div style="display:flex; gap:6px;">
          <button class="icon-btn" data-action="moveRoutineExercise" data-routine="${routine.id}" data-idx="${idx}" data-dir="-1" ${idx === 0 ? "disabled" : ""}>↑</button>
          <button class="icon-btn" data-action="moveRoutineExercise" data-routine="${routine.id}" data-idx="${idx}" data-dir="1" ${idx === routine.exercises.length - 1 ? "disabled" : ""}>↓</button>
          <button class="remove-set" data-action="removeRoutineExercise" data-routine="${routine.id}" data-idx="${idx}">✕</button>
        </div>
      </div>
    `).join("") : `<div class="empty-state">No exercises yet — add one below</div>`;

    return `
      <div class="exercise-block">
        <div class="row">
          <h3 style="margin:0;">${routine.name}</h3>
          <button class="btn ${routine.active ? "" : "secondary"}" data-action="toggleRoutineActive" data-routine="${routine.id}">${routine.active ? "Active ✓" : "Inactive"}</button>
        </div>
        <div class="field" style="margin-top:10px;"><label>Routine name</label><input type="text" data-action="setRoutineField" data-routine="${routine.id}" data-field="name" value="${routine.name}"></div>
        ${isBlock(routine) ? `
          <div class="meal-item-macro" style="margin-bottom:10px;">Part of the 6-week home block — rotates with the other block days. Each exercise has its own sets, rep range and rest; weights go up once every set reaches the top of the range.</div>
        ` : isAccessoryDay(routine) ? `
          <div class="meal-item-macro" style="margin-bottom:10px;">Optional day on top of A/B — pick <strong>Accessory</strong> at the top of a lifting day. Not part of the A/B rotation. Each exercise opens at what you did last time; the sets and reps below are where it starts. Inactive hides the button.</div>
        ` : isStrongLifts(routine) ? `
          <div class="meal-item-macro" style="margin-bottom:10px;">Sets, reps and the jump per session are set per lift below. Rest is automatic: ${formatRest(restTimes().clean)} after a clean set, ${formatRest(restTimes().grind)} one rep short, ${formatRest(restTimes().missed)} after a miss (change these in Settings → Lifting).</div>
        ` : `
        <div class="two-col">
          <div class="field"><label>Sets (min)</label><input type="number" inputmode="numeric" data-action="setRoutineField" data-routine="${routine.id}" data-field="setMin" value="${routine.setTarget.min}"></div>
          <div class="field"><label>Sets (max)</label><input type="number" inputmode="numeric" data-action="setRoutineField" data-routine="${routine.id}" data-field="setMax" value="${routine.setTarget.max}"></div>
        </div>
        <div class="two-col">
          <div class="field"><label>Reps (min)</label><input type="number" inputmode="numeric" data-action="setRoutineField" data-routine="${routine.id}" data-field="repMin" value="${routine.repTarget.min}"></div>
          <div class="field"><label>Reps (max)</label><input type="number" inputmode="numeric" data-action="setRoutineField" data-routine="${routine.id}" data-field="repMax" value="${routine.repTarget.max}"></div>
        </div>
        <div class="two-col">
          <div class="field"><label>Weight step (${state.weightUnit})</label><input type="number" inputmode="decimal" step="0.5" data-action="setRoutineField" data-routine="${routine.id}" data-field="weightStep" value="${toDisplayWeight(routine.weightStepKg)}"></div>
          <div class="field"><label>Rest between sets (sec)</label><input type="number" inputmode="numeric" step="5" data-action="setRoutineField" data-routine="${routine.id}" data-field="restSeconds" value="${routine.restSeconds}"></div>
        </div>
        `}
        <h3 style="margin-top:10px;">Exercises</h3>
        ${exRows}
        <div class="add-item-row">
          <div style="display:flex; gap:8px;">
            <input type="text" id="new-exercise-${routine.id}" placeholder="Add exercise…" style="flex:1;">
            <button class="btn secondary" data-action="addRoutineExercise" data-routine="${routine.id}">Add</button>
          </div>
          <label style="display:flex; align-items:center; gap:6px; margin-top:6px; font-size:12px; color:var(--text-dim);">
            <input type="checkbox" id="new-exercise-barbell-${routine.id}" style="width:auto;"> Barbell lift (adds plate calculator)
          </label>
        </div>
        ${canDelete ? `<button class="btn secondary" data-action="deleteRoutine" data-routine="${routine.id}" style="width:100%; margin-top:10px;">Delete routine</button>` : ""}
      </div>
    `;
  }).join("");

  const hasStrongLifts = state.routines.some(isStrongLifts);

  return `
    ${renderBlockProgramCard()}
    ${renderStrongLiftsProgramCard()}
    <div class="card">
      <div class="row">
        <h2 style="margin:0;">Workout routines</h2>
        <div class="toggle-pill" style="width:auto;">
          <button data-action="setWeightUnit" data-unit="kg" class="${state.weightUnit === "kg" ? "active" : ""}">kg</button>
          <button data-action="setWeightUnit" data-unit="lb" class="${state.weightUnit === "lb" ? "active" : ""}">lb</button>
        </div>
      </div>
      <div class="meal-item-macro" style="margin:8px 0 10px;">Only <strong>Active</strong> routines rotate on resistance days — one routine repeats every time, two or more alternate by session (A/B/A/B…), not by weekday. Inactive routines sit ready to switch to later.</div>
      ${routineBlocks}
      <div class="add-item-row" style="display:flex; gap:8px; margin-top:4px;">
        <input type="text" id="new-routine-name" placeholder="New routine name…" style="flex:1;">
        <button class="btn secondary" data-action="addRoutine">+ Add routine</button>
      </div>
      ${hasStrongLifts ? "" : `
        <button class="btn secondary" data-action="addStrongLiftsPreset" style="width:100%; margin-top:8px;">+ Set up StrongLifts 5×5 (A/B)</button>
      `}
    </div>
  `;
}

// Epley formula estimate; weight/output stay in whatever unit the input weight is (kg internally).
function estimated1RM(weight, reps) {
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

// Highest estimated 1RM ever logged for this exercise strictly before today — the bar a
// set logged today needs to clear to count as a new PR.
function priorBestEst1RM(name) {
  return collectExerciseHistory(name)
    .filter(r => r.dateKey < viewDate)
    .reduce((max, r) => Math.max(max, estimated1RM(r.weight, r.reps)), 0);
}

function isSetPR(weightKg, reps, priorBest) {
  const w = Number(weightKg) || 0;
  const r = Number(reps) || 0;
  if (!w || !r) return false;
  return estimated1RM(w, r) > priorBest;
}

function renderExerciseProgressionCard(name) {
  const rows = collectExerciseHistory(name);
  const recent = rows.slice(-8).reverse();
  const weightPoints = rows.map(r => ({ x: r.dateKey, y: r.weight }));
  const oneRMPoints = rows.map(r => ({ x: r.dateKey, y: estimated1RM(r.weight, r.reps) }));
  const chart = rows.length > 1 ? lineChartSVG([weightPoints, oneRMPoints], ["#8fb4d9", "#EF9F27"]) : "";
  const latest1RM = rows.length ? oneRMPoints[oneRMPoints.length - 1].y : null;
  return `
    <div class="card" data-exercise-name="${name.toLowerCase()}">
      <h3>${name}</h3>
      ${chart ? `<div class="meal-item-macro" style="margin-bottom:4px;">Top set (blue) vs. estimated 1RM (orange)${latest1RM != null ? ` — currently ~${formatKgLb(latest1RM)}` : ""}</div><div class="chart-wrap">${chart}</div>` : ""}
      ${recent.length ? `
        <table class="hist-table">
          <tr><th>Date</th><th>Top set</th><th>Sets</th></tr>
          ${recent.map(r => `<tr><td>${niceDate(r.dateKey)}</td><td>${formatKgLb(r.weight)} × ${r.reps}</td><td>${r.sets}</td></tr>`).join("")}
        </table>
      ` : `<div class="empty-state">No sets logged yet</div>`}
    </div>
  `;
}

function renderResistanceProgression() {
  const currentExerciseNames = new Set();
  state.routines.forEach(r => r.exercises.forEach(ex => currentExerciseNames.add(ex.name)));

  const loggedNames = new Set();
  for (const day of Object.values(state.days)) {
    if (day.workout.type !== "resistance") continue;
    for (const ex of day.workout.exercises) {
      if (loggedSets(ex).length > 0) loggedNames.add(ex.name);
    }
  }

  const routineSections = state.routines.map(routine => `
    <div class="card"><h3 style="margin:0;">${routine.name || "Routine"}</h3></div>
    ${routine.exercises.length
      ? routine.exercises.map(ex => renderExerciseProgressionCard(ex.name)).join("")
      : `<div class="card"><div class="empty-state">No exercises in this routine yet — add some in Workout Routines above</div></div>`}
  `).join("");

  const otherNames = [...loggedNames].filter(name => !currentExerciseNames.has(name)).sort();
  const otherSection = otherNames.length ? `
    <div class="card"><h3 style="margin:0;">Other (from past routines)</h3></div>
    ${otherNames.map(renderExerciseProgressionCard).join("")}
  ` : "";

  return routineSections + otherSection;
}

function renderWorkouts() {
  const cardioRows = Object.entries(state.days)
    .filter(([, d]) => d.completed && (d.workout.type === "run" || d.workout.type === "boulder"))
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 15);

  const cardioTable = cardioRows.length ? `
    <table class="hist-table">
      <tr><th>Date</th><th>Type</th><th>Detail</th></tr>
      ${cardioRows.map(([k, d]) => `
        <tr>
          <td>${niceDate(k)}</td>
          <td>${activityLabel(d.workout.type)}</td>
          <td>${d.workout.type === "run"
            ? `${d.workout.run.miles || 0} mi / ${formatRunTime(d.workout.run)}${d.workout.core && d.workout.core.length ? ` + core (${d.workout.core.filter(ex => ex.sets.length > 0).length}/${d.workout.core.length})` : ""}`
            : `${d.workout.boulder.sessionType ? `${d.workout.boulder.sessionType} · ` : ""}${d.workout.boulder.minutes || 0} min${d.workout.boulder.climbs && d.workout.boulder.climbs.length ? ` · ${d.workout.boulder.climbs.length} climb${d.workout.boulder.climbs.length === 1 ? "" : "s"}` : ""}`}</td>
        </tr>
      `).join("")}
    </table>
  ` : `<div class="empty-state">No cardio sessions logged yet</div>`;

  if (workoutsPage === "routines") {
    return `
      <button class="back-link" data-action="workoutsPage" data-page="program">‹ Program</button>
      ${renderRoutineManager()}
      ${renderUpcomingSchedule(14)}`;
  }
  const tabs = [["program", "Program"], ["history", "History"], ["lifts", "Lifts"], ["library", "Library"]];
  const seg = `<div class="seg">${tabs.map(([id, label]) => `<button class="${workoutsPage === id ? "active" : ""}" data-action="workoutsPage" data-page="${id}">${label}</button>`).join("")}</div>`;
  if (workoutsPage === "history") return seg + renderSessionHistory() + `<div class="card"><h2>Run / boulder log</h2>${cardioTable}</div>`;
  if (workoutsPage === "lifts") return seg + renderLiftList() + renderTonnageChart();
  if (workoutsPage === "library") return seg + renderLibrary();
  return seg + renderDeloadReminder() + renderBlockProgramCard() + renderProgramSessions() + `
    <button class="list-row" data-action="workoutsPage" data-page="routines">
      <span><strong>Edit routines & exercises</strong><span class="list-sub">Sets, reps, jumps per session, StrongLifts and Accessory Day, the weekly schedule</span></span>${CHEVRON_SVG}
    </button>`;
}

// The active program's sessions, each opening to its exercises.
function renderProgramSessions() {
  const pool = routinePool();
  if (!pool.length) return "";
  const next = nextRoutineFor(addDays(formatDateKey(new Date()), 1));
  return `<div class="card list-card"><h2 style="padding:0 2px;">Sessions</h2>${pool.map(r => {
    const exs = routineExercisesForDay(r);
    const open = programOpen === r.id;
    return `
      <button class="list-row ${open ? "open" : ""}" data-action="toggleProgramSession" data-id="${r.id}">
        <span><strong>${r.name}</strong>${next && next.id === r.id ? ` <span class="next-badge">Next</span>` : ""}<span class="list-sub">${exs.length} exercise${exs.length === 1 ? "" : "s"} · about ${estimateRoutineMinutes(r)} min</span></span>${CHEVRON_SVG}
      </button>
      ${open ? `<div class="program-exercises">${exs.map(e => {
        const cfg = isBlock(r) ? blockConfig(r, e.name) : null;
        const scheme = cfg ? (isCardioKind(cfg.kind) ? blockSchemeLabel(cfg, {}) : `${cfg.sets}×${cfg.reps[0] === cfg.reps[1] ? cfg.reps[0] : `${cfg.reps[0]}–${cfg.reps[1]}`}`) : "";
        return `<div class="program-ex"><span>${e.name}${cfg && cfg.superset ? ` <span class="recurring-tag">superset ${cfg.superset}</span>` : ""}${cfg && cfg.swapFor ? ` <span class="recurring-tag">for ${cfg.swapFor}</span>` : ""}</span><span class="list-sub">${scheme}</span></div>`;
      }).join("")}</div>` : ""}`;
  }).join("")}</div>`;
}

// Every session, newest first — tap one to open that day.
function renderSessionHistory() {
  const entries = [];
  for (const [k, d] of Object.entries(state.days)) {
    if (d.workout && d.workout.type === "resistance" && dayHasLoggedSets(d)) entries.push([k, d, null]);
    (d.activities || []).forEach(a => entries.push([k, d, a]));
  }
  const rows = entries.sort(([a], [b]) => b.localeCompare(a)).slice(0, historyLimit);
  if (!rows.length) return `<div class="card"><div class="empty-state">No sessions logged yet</div></div>`;
  return `<div class="card list-card"><h2 style="padding:0 2px;">Sessions</h2>${rows.map(([k, d, act]) => {
    if (act) return `<button class="list-row" data-action="openDay" data-date="${k}">
      <span><strong>${escapeHtml(act.name)} <span class="recurring-tag">other</span></strong><span class="list-sub">${niceDate(k)}${activitySummary(act) ? ` · ${activitySummary(act)}` : ""}</span></span>${CHEVRON_SVG}
    </button>`;
    const r = routineForDay(d);
    const exs = d.workout.exercises.filter(e => loggedSets(e).length);
    const sets = exs.reduce((n, e) => n + loggedSets(e).length, 0);
    return `<button class="list-row" data-action="openDay" data-date="${k}">
      <span><strong>${r && r.name ? r.name : "Workout"}</strong><span class="list-sub">${niceDate(k)} · ${exs.length} exercise${exs.length === 1 ? "" : "s"} · ${sets} sets${d.workout.durationMinutes ? ` · ${Math.round(d.workout.durationMinutes)} min` : ""}</span></span>${CHEVRON_SVG}
    </button>`;
  }).join("")}
  ${rows.length === historyLimit ? `<button class="text-link" data-action="historyMore">Show more</button>` : ""}</div>`;
}

function sparklineSVG(values) {
  if (values.length < 2) return "";
  const w = 72, h = 26, min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1) * w).toFixed(1)},${(h - 3 - (v - min) / span * (h - 6)).toFixed(1)}`).join(" ");
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

// Every lift you've logged, the current program's first: latest top set, estimated 1RM and a
// sparkline of it; tap for the chart and history.
function renderLiftList() {
  const programNames = [];
  routinePool().forEach(r => routineExercisesForDay(r).forEach(e => { if (!programNames.includes(e.name)) programNames.push(e.name); }));
  const lastDone = {};
  for (const [k, d] of Object.entries(state.days)) {
    if (!d.workout || d.workout.type !== "resistance") continue;
    for (const ex of d.workout.exercises) if (loggedSets(ex).length && (!lastDone[ex.name] || k > lastDone[ex.name])) lastDone[ex.name] = k;
  }
  const names = Object.keys(lastDone).sort((a, b) => {
    const pa = programNames.indexOf(a), pb = programNames.indexOf(b);
    if (pa !== -1 || pb !== -1) return (pa === -1 ? 999 : pa) - (pb === -1 ? 999 : pb);
    return lastDone[b].localeCompare(lastDone[a]);
  });
  const query = liftFilter.toLowerCase();
  const shown = names.filter(n => !query || n.toLowerCase().includes(query));
  return `
    <input type="text" class="search-input" placeholder="Search lifts…" data-action="filterLifts" value="${liftFilter}">
    <div class="card list-card">${shown.length ? shown.map(name => {
      const rows = collectExerciseHistory(name);
      const e1 = rows.map(r => estimated1RM(r.weight, r.reps));
      const last = rows[rows.length - 1];
      const open = liftOpen === name;
      const trend = e1.length > 1 ? e1[e1.length - 1] - e1[Math.max(0, e1.length - 4)] : 0;
      return `
        <button class="list-row lift-row ${open ? "open" : ""}" data-action="toggleLift" data-name="${name}">
          <span><strong>${name}</strong><span class="list-sub">${last.weight ? `${toDisplayWeight(last.weight)} ${state.weightUnit}` : "bodyweight"} × ${last.reps} · ${niceDate(last.dateKey)}${programNames.includes(name) ? "" : " · not in the program"}</span></span>
          <span class="lift-right ${trend > 0 ? "up" : ""}">${sparklineSVG(e1)}${CHEVRON_SVG}</span>
        </button>
        ${open ? renderExerciseProgressionCard(name) : ""}`;
    }).join("") : `<div class="empty-state">No lifts${query ? " match" : " logged yet"}</div>`}</div>`;
}

// ---------- Progress tab ----------

function renderGoalCard() {
  const g = state.goal;
  const latestWeight = latestKnownWeight();

  if (!g || goalFormOpen) {
    const d = g || {};
    const sex = goalFormSex || d.sex || "male";
    return `
      <div class="card">
        <h2>Calorie & weight goal</h2>
        <div class="toggle-pill">
          <button data-action="setGoalSex" data-sex="male" class="${sex === "male" ? "active" : ""}">Male</button>
          <button data-action="setGoalSex" data-sex="female" class="${sex === "female" ? "active" : ""}">Female</button>
        </div>
        <div class="two-col" style="margin-top:10px;">
          <div class="field"><label>Height (in)</label><input type="number" inputmode="decimal" step="0.1" id="goal-height" value="${d.heightIn ?? ""}"></div>
          <div class="field"><label>Age</label><input type="number" inputmode="numeric" id="goal-age" value="${d.age ?? ""}"></div>
        </div>
        <div class="two-col">
          <div class="field"><label>Starting weight (lb)</label><input type="number" inputmode="decimal" step="0.1" id="goal-start" value="${d.startWeight ?? latestWeight ?? ""}"></div>
          <div class="field"><label>Goal weight (lb)</label><input type="number" inputmode="decimal" step="0.1" id="goal-target" value="${d.goalWeight ?? ""}"></div>
        </div>
        <div class="field"><label>Weeks to reach goal</label><input type="number" inputmode="decimal" step="0.5" id="goal-weeks" value="${d.weeks ?? ""}"></div>
        <div class="row" style="gap:8px;">
          <button class="btn" data-action="submitGoal" style="flex:1;">Save goal</button>
          ${g ? `<button class="btn secondary" data-action="toggleGoalForm" style="flex:1;">Cancel</button>` : ""}
        </div>
      </div>
    `;
  }

  const weeklyRate = (g.goalWeight - g.startWeight) / g.weeks;
  const elapsedWeeks = Math.max(0, Math.floor((Date.parse(formatDateKey(new Date())) - Date.parse(g.startDate)) / (7 * 86400000)));
  const weeksLeft = Math.max(0, g.weeks - elapsedWeeks);
  const today = getOrCreateDay(formatDateKey(new Date()));
  const todayTarget = calorieTargetFor(today);
  const todayMacros = macroTargetsFor(today, todayTarget);
  const rateWarning = Math.abs(weeklyRate) > 2 ? `<div class="meal-item-macro" style="color:var(--warn); margin-top:6px;">⚠ ${Math.abs(weeklyRate).toFixed(1)} lb/week is an aggressive rate — consider a longer timeframe.</div>` : "";
  const pace = goalPaceStatus();
  const paceLine = !pace
    ? `<div class="meal-item-macro">Log your weight on the Today tab to see pace vs. plan.</div>`
    : Math.abs(pace.aheadBy) < 1
      ? `<div class="meal-item-macro">On pace — expected ~${pace.expected} lb today, you're at ${pace.actual} lb.</div>`
      : pace.aheadBy > 0
        ? `<div class="meal-item-macro" style="color:var(--good);">${pace.aheadBy.toFixed(1)} lb ahead of pace (expected ~${pace.expected} lb, you're at ${pace.actual} lb).</div>`
        : `<div class="meal-item-macro" style="color:var(--warn);">${Math.abs(pace.aheadBy).toFixed(1)} lb behind pace (expected ~${pace.expected} lb, you're at ${pace.actual} lb).</div>`;

  return `
    <div class="card">
      <div class="row"><h2 style="margin:0;">Weight Goal</h2><button class="icon-btn" data-action="toggleGoalForm">✎</button></div>
      <div class="meal-item-macro">${g.startWeight} → ${g.goalWeight} lb over ${g.weeks} weeks (${weeklyRate >= 0 ? "+" : ""}${weeklyRate.toFixed(1)} lb/week)</div>
      <div class="meal-item-macro">${weeksLeft} of ${g.weeks} weeks left</div>
      ${paceLine}
      <div class="meal-item-macro" style="margin-top:6px;">Today's target: <strong style="color:var(--text);">${todayTarget} cal</strong> · ${todayMacros.protein}g protein · ${todayMacros.carbs}g carbs · ${todayMacros.fat}g fat</div>
      ${rateWarning}
      <div class="row" style="margin-top:10px;">
        <button class="btn secondary" data-action="clearGoal" style="width:100%;">Clear goal</button>
      </div>
    </div>
  `;
}

function daysSinceLastExport() {
  if (!state.lastExportAt) return null;
  return Math.floor((Date.now() - Date.parse(state.lastExportAt)) / 86400000);
}

function renderBackupStatus() {
  const daysSince = daysSinceLastExport();
  if (daysSince === null) {
    return `<div class="meal-item-macro" style="color:var(--warn); margin-bottom:8px;">⚠ You haven't exported a backup yet — everything lives only in this browser.</div>`;
  }
  if (daysSince > 14) {
    return `<div class="meal-item-macro" style="color:var(--warn); margin-bottom:8px;">⚠ Last backup was ${daysSince} days ago — consider exporting again.</div>`;
  }
  return `<div class="meal-item-macro" style="margin-bottom:8px;">Last backup: ${daysSince === 0 ? "today" : `${daysSince} day${daysSince === 1 ? "" : "s"} ago`}.</div>`;
}

function weeklyHardestGradeSeries() {
  const all = allClimbsHistory();
  const weekOf = (dateKey) => {
    const d = parseKey(dateKey);
    const diffToMonday = (d.getDay() + 6) % 7; // days since most recent Monday
    const monday = new Date(d);
    monday.setDate(d.getDate() - diffToMonday);
    return formatDateKey(monday);
  };
  const weekMax = {};
  for (const c of all) {
    const wk = weekOf(c.dateKey);
    const idx = CLIMBING_GRADES.indexOf(c.grade);
    if (weekMax[wk] === undefined || idx > weekMax[wk]) weekMax[wk] = idx;
  }
  return Object.entries(weekMax).map(([x, y]) => ({ x, y })).sort((a, b) => a.x.localeCompare(b.x));
}

function renderClimbingProgressChart() {
  const series = weeklyHardestGradeSeries();
  if (series.length < 2) {
    return `<div class="card"><h2>Climbing progress</h2><div class="empty-state">Log climbs across at least 2 weeks to see a trend</div></div>`;
  }
  const latest = series[series.length - 1];
  return `
    <div class="card">
      <h2>Climbing progress</h2>
      <div class="meal-item-macro" style="margin-bottom:8px;">Hardest grade per week — currently ${CLIMBING_GRADES[latest.y]}</div>
      <div class="chart-wrap">${lineChartSVG([series], ["#8fb4d9"])}</div>
    </div>
  `;
}

function sessionTonnage(day) {
  let tonnage = 0;
  for (const ex of day.workout.exercises) {
    for (const s of ex.sets) {
      tonnage += (toDisplayWeight(s.weight) || 0) * (Number(s.reps) || 0);
    }
  }
  return Math.round(tonnage);
}

function tonnageSeries() {
  return Object.entries(state.days)
    .filter(([, d]) => d.workout.type === "resistance")
    .map(([k, d]) => ({ x: k, y: sessionTonnage(d) }))
    .filter(p => p.y > 0)
    .sort((a, b) => a.x.localeCompare(b.x));
}

// Weeks since the last marked deload (or since the plan started, if never marked).
// Manual rather than auto-detected from tonnage — inferring "lightness" from noisy
// session-to-session tonnage swings would be unreliable; a one-tap marker is honest.
function weeksSinceDeload() {
  const base = state.lastDeloadDate || state.meta.startDate;
  const days = Math.floor((Date.now() - parseKey(base).getTime()) / 86400000);
  return Math.floor(days / 7);
}

function renderDeloadWeekCard() {
  const week = deloadWeekFor(formatDateKey(new Date()));
  if (!week) return "";
  return `
    <div class="card">
      <h2>Deload week</h2>
      <div class="meal-item-macro" style="margin-bottom:8px;">Through ${niceDate(week.end)}: every StrongLifts lift is at ${Math.round(DELOAD_WEEK_FACTOR * 100)}%, and these sessions don't count as hits or misses. After the week each lift picks up right where it left off.</div>
      <button class="btn secondary" data-action="endDeloadWeek" style="width:100%;">End the deload week early</button>
    </div>
  `;
}

function renderDeloadReminder() {
  if (deloadWeekFor(formatDateKey(new Date()))) return renderDeloadWeekCard();
  const weeks = weeksSinceDeload();
  if (weeks < 6) return "";
  return `
    <div class="card">
      <h2>Deload check-in</h2>
      <div class="meal-item-macro" style="margin-bottom:8px;">It's been ${weeks} weeks since your last lighter week — a deload roughly every 4-8 weeks helps avoid chronic under-recovery.</div>
      <button class="btn secondary" data-action="markDeload" style="width:100%;">Take a deload week (7 days at ${Math.round(DELOAD_WEEK_FACTOR * 100)}%)</button>
    </div>
  `;
}

function renderTonnageChart() {
  const series = tonnageSeries();
  if (series.length < 2) {
    return `<div class="card"><h2>Training volume</h2><div class="empty-state">Log at least 2 resistance sessions to see a trend</div></div>`;
  }
  const latest = series[series.length - 1];
  return `
    <div class="card">
      <h2>Training volume</h2>
      <div class="meal-item-macro" style="margin-bottom:8px;">Total weight × reps per session (${state.weightUnit}) — latest: ${latest.y.toLocaleString()}</div>
      <div class="chart-wrap">${lineChartSVG([series], ["#378ADD"])}</div>
    </div>
  `;
}

// ---------- Progress: headline numbers, strength, sets per muscle ----------

function liftingDayKeys() {
  return Object.keys(state.days).filter(k => dayTrained(state.days[k])).sort();
}

// Weeks in a row (Mon–Sun) with at least one session; this week counts once it has one.
function weekStreak() {
  const trained = new Set(liftingDayKeys().map(weekStartKey));
  let wk = weekStartKey(formatDateKey(new Date()));
  if (!trained.has(wk)) wk = addDays(wk, -7);
  let n = 0;
  while (trained.has(wk)) { n++; wk = addDays(wk, -7); }
  return n;
}

// Logged sets per muscle from fromKey to toKey (inclusive): 1 per set for the main target,
// half for a secondary.
function setsPerMuscle(fromKey, toKey) {
  const out = Object.fromEntries(MUSCLE_GROUPS.map(g => [g, 0]));
  for (const [k, d] of Object.entries(state.days)) {
    if (k < fromKey || k > toKey) continue;
    for (const a of d.activities || []) {
      for (const x of a.exercises || []) {
        const m = EXERCISE_MUSCLES[x.name];
        if (m) for (const [g, w] of Object.entries(m)) out[g] += (Number(x.sets) || 1) * w;
      }
    }
    if (!d.workout || d.workout.type !== "resistance") continue;
    for (const ex of d.workout.exercises) {
      const m = EXERCISE_MUSCLES[ex.name] || (ex.muscle ? { [ex.muscle]: 1 } : null);
      if (!m) continue;
      const n = loggedSets(ex).length;
      for (const [g, w] of Object.entries(m)) out[g] += n * w;
    }
  }
  return out;
}

// Estimated 1RM for the program's main lifts: now, and the change over the last ~4 weeks.
const KEY_LIFTS = ["Squat", "Bench Press", "Overhead Press", "Romanian Deadlift", "Weighted Pull-Up", "Chin-Up", "Incline Dumbbell Press", "One-Arm Dumbbell Row"];
function keyLiftStats() {
  const today = formatDateKey(new Date());
  const monthAgo = addDays(today, -28);
  return KEY_LIFTS.map(name => {
    const rows = collectExerciseHistory(name).filter(r => r.weight > 0);
    if (!rows.length) return null;
    const e1 = rows.map(r => ({ x: r.dateKey, y: estimated1RM(r.weight, r.reps) }));
    const now = e1[e1.length - 1];
    // Compare against ~4 weeks ago, but never across more than 8 weeks: an old entry from
    // another program (or another implement under the same name) isn't a trend.
    const recent = e1.filter(p => p.x >= addDays(today, -56));
    const before = [...recent].reverse().find(p => p.x <= monthAgo) || recent[0];
    const change = before && before.x < now.x ? now.y - before.y : null;
    return { name, now: now.y, change, since: before ? before.x : null, spark: e1.slice(-12).map(p => p.y), last: rows[rows.length - 1] };
  }).filter(Boolean);
}

function renderProgressShell() {
  const today = formatDateKey(new Date());
  const monthStart = today.slice(0, 8) + "01";
  const sessionsThisMonth = liftingDayKeys().filter(k => k >= monthStart).length;
  const streak = weekStreak();
  const series = weightSeries();
  const avg = series.length ? rollingAverageSeries(series, 7) : [];
  const bw = avg.length ? avg[avg.length - 1].y : null;
  const wk = weekStartKey(today);
  const muscles = setsPerMuscle(wk, today);
  const weekSets = Object.values(state.days).length ? Object.entries(state.days).filter(([k, d]) => k >= wk && k <= today && d.workout && d.workout.type === "resistance").reduce((n, [, d]) => n + d.workout.exercises.reduce((m, e) => m + loggedSets(e).length, 0), 0) : 0;
  const lifts = keyLiftStats();
  const maxBar = Math.max(20, ...Object.values(muscles));
  const hasWaist = waistSeries().length > 1;
  return `
    <div class="stat-grid">
      <div class="stat-tile"><div class="tile-num">${sessionsThisMonth}</div><div class="tile-label">sessions this month</div></div>
      <div class="stat-tile"><div class="tile-num">${streak}</div><div class="tile-label">week streak</div></div>
      <div class="stat-tile"><div class="tile-num">${bw != null ? bw.toFixed(1) : "—"}</div><div class="tile-label">lb, 7-day avg</div></div>
      <div class="stat-tile"><div class="tile-num">${weekSets}</div><div class="tile-label">sets this week</div></div>
    </div>

    <div class="card">
      <h2>Strength</h2>
      <div class="meal-item-macro" style="margin:-4px 0 6px;">Estimated 1-rep max from your best set each session, and the change over about 4 weeks.</div>
      ${lifts.length ? lifts.map(l => `
        <button class="list-row" data-action="openLift" data-name="${l.name}">
          <span><strong>${l.name}</strong><span class="list-sub">~${Math.round(toDisplayWeight(l.now))} ${state.weightUnit} · best set ${toDisplayWeight(l.last.weight)} × ${l.last.reps}</span></span>
          <span class="lift-right ${l.change > 0.5 ? "up" : ""}">${sparklineSVG(l.spark)}<span class="delta ${l.change > 0.5 ? "up" : l.change < -0.5 ? "down" : ""}">${l.change == null ? "new" : `${l.change > 0.5 ? "+" : ""}${Math.round(toDisplayWeight(l.change))}`}</span></span>
        </button>`).join("") : `<div class="empty-state">Log a few sessions to see strength trends</div>`}
    </div>

    <div class="card">
      <h2>Sets per muscle this week</h2>
      <div class="meal-item-macro" style="margin:-4px 0 10px;">Since Monday. Around 10–20 hard sets a week per muscle is the range most growth research lands on; secondary muscles count half.</div>
      ${MUSCLE_GROUPS.map(g => {
        const v = Math.round(muscles[g] * 2) / 2;
        return `<div class="muscle-row"><span class="muscle-name">${g}</span><div class="muscle-bar"><div class="muscle-target" style="left:${10 / maxBar * 100}%; width:${10 / maxBar * 100}%"></div><div class="muscle-fill ${v >= 10 && v <= 20 ? "in" : v > 20 ? "over" : ""}" style="width:${Math.min(100, v / maxBar * 100)}%"></div></div><span class="muscle-num">${v}</span></div>`;
      }).join("")}
    </div>

    <div class="card">
      <h2>Bodyweight</h2>
      <div id="weight-trend-summary" class="meal-item-macro" style="margin-bottom:8px;"></div>
      <div id="weight-chart-slot" class="chart-wrap"><div class="empty-state">Loading…</div></div>
    </div>
    ${hasWaist ? `<div class="card">
      <h2>Waist</h2>
      <div id="waist-trend-summary" class="meal-item-macro" style="margin-bottom:8px;"></div>
      <div id="waist-chart-slot" class="chart-wrap"><div class="empty-state">Loading…</div></div>
    </div>` : ""}
    <div class="card">
      <h2>Photos</h2>
      <label class="btn secondary upload-btn">Add a progress photo<input type="file" accept="image/*" capture="environment" data-action="addPhoto" hidden></label>
      <div id="photo-grid-slot" class="photo-grid" style="margin-top:10px;"></div>
      <div style="margin-top:12px;">
        <button class="btn secondary" data-action="toggleComparePhotos" style="width:100%;">${comparePhotosOpen ? "Close comparison" : "Compare photos"}</button>
        ${comparePhotosOpen ? `<div id="compare-photos-slot" style="margin-top:10px;"><div class="empty-state">Loading…</div></div>` : ""}
      </div>
    </div>
    <button class="list-row ${progressGoalOpen ? "open" : ""}" data-action="toggleProgressGoal">
      <span><strong>Calorie & weight goal</strong><span class="list-sub">For a cut or a bulk — sets the daily calorie targets</span></span>${CHEVRON_SVG}
    </button>
    ${progressGoalOpen ? renderGoalCard() : ""}
  `;
}

// Settings: a short menu, each section on its own page.
const SETTINGS_SUBS = {
  "Appearance": "Dark, light or automatic",
  "Today screen": "Food and water, steps, stretching — on or off",
  "Nutrition": "Daily calorie and macro targets",
  "Weekly schedule": "Which days are lifting, cardio or rest",
  "Lifting": "Units, rest times, the rest alarm",
  "Where you train": "Home, Work, Mesa Rim — gear and dumbbells",
  "Plates": "The plates you own, for the plate math",
  "Backup": "Export and import your data",
  "Storage": "How much space Ledge is using",
};
function renderSettings() {
  const cards = renderSettingsCards().split(/\n    (?=<div class="card">)/).filter(c => c.includes('<div class="card">'));
  const sections = cards.map(html => ({ title: ((html.match(/<h2>(.*?)<\/h2>/) || [])[1] || "").trim(), html }));
  const open = sections.find(x => x.title === settingsPage);
  if (open) return `<button class="back-link" data-action="settingsPage" data-page="">‹ Settings</button>${open.html}`;
  return `
    <button class="back-link" data-action="backFromSettings">‹ Back</button>
    <div class="card list-card">${sections.map(x => `
      <button class="list-row" data-action="settingsPage" data-page="${x.title}">
        <span><strong>${x.title}</strong><span class="list-sub">${SETTINGS_SUBS[x.title] || ""}</span></span>${CHEVRON_SVG}
      </button>`).join("")}
    </div>`;
}

function renderSettingsCards() {
  return `
    <div class="card">
      <h2>Appearance</h2>
      <div class="toggle-pill">
        <button data-action="setTheme" data-theme="dark" class="${state.theme === "dark" ? "active" : ""}">Dark</button>
        <button data-action="setTheme" data-theme="light" class="${state.theme === "light" ? "active" : ""}">Light</button>
      </div>
    </div>
    <div class="card">
      <h2>Today screen</h2>
      <label class="check-row"><input type="checkbox" data-action="toggleNutrition" ${nutritionOn() ? "checked" : ""}><span>Food and water</span></label>
      <label class="check-row"><input type="checkbox" data-action="toggleTodayCard" data-card="steps" ${todayCardOn("steps") ? "checked" : ""}><span>Steps</span></label>
      <label class="check-row"><input type="checkbox" data-action="toggleTodayCard" data-card="stretching" ${todayCardOn("stretching") ? "checked" : ""}><span>Stretching</span></label>
      <div class="meal-item-macro" style="margin-top:6px;">What shows on Today. Switching something off only hides it — nothing logged is deleted, and switching it back on brings it all back.</div>
    </div>
    <div class="card">
      <h2>Nutrition</h2>
      <div class="meal-item-macro" style="margin-top:4px;">Targets: ${state.targets.calRest.toLocaleString()} cal rest days · ${state.targets.calTrain.toLocaleString()} training days · ${state.targets.protein} g protein · ${state.targets.fat} g fat · carbs fill the rest.</div>
    </div>
    <div class="card">
      <h2>Weekly schedule</h2>
      <label style="display:flex; align-items:flex-start; gap:8px; margin-bottom:12px; font-size:13px;">
        <input type="checkbox" data-action="toggleLiftingOnly" ${state.liftingOnly ? "checked" : ""} style="width:auto; margin-top:2px;">
        <span><strong>Lifting only for now</strong> — run and climbing days come up as open days instead of sessions to log. Your schedule below and all your history stay as they are; switch this off to bring them back.</span>
      </label>
      <div class="meal-item-macro" style="margin-bottom:10px;">Sets the recurring weekly pattern going forward. Days you've already logged won't change.</div>
      ${renderScheduleEditor()}
    </div>
    <div class="card">
      <h2>Lifting</h2>
      <div class="meal-item-macro" style="margin-bottom:10px;">Rest timer after each StrongLifts work set, in minutes — it picks one based on how the set went. Heavy sets near your limit do best with 3–5 min. Pull-ups and curls always get ${formatRest(ACCESSORY_REST_SECONDS)}.</div>
      <div class="two-col">
        ${[["clean", "All reps"], ["grind", "One rep short"], ["missed", "Missed reps"], ["warmup", "After a warm-up set"]].map(([kind, label]) => `
          <div class="field"><label>${label}</label><input type="number" inputmode="decimal" min="0.5" step="0.5" data-action="setRestTime" data-kind="${kind}" value="${restTimes()[kind] / 60}"></div>
        `).join("")}
      </div>
      <label class="check-row">
        <input type="checkbox" data-action="toggleRestAlarmSound" ${state.restAlarmSound !== false ? "checked" : ""}>
        <span><strong>Alarm sound when rest ends</strong> — repeats until you tap the screen (up to ${REST_ALARM_MAX_SECONDS}s), with a beep ${REST_WARNING_SECONDS}s before. The screen flashes either way.</span>
      </label>
      <label class="check-row">
        <input type="checkbox" data-action="toggleRestAlarmIgnoreSilent" ${state.restAlarmIgnoreSilent ? "checked" : ""}>
        <span><strong>Cut through my music and the silent switch</strong> — pauses your music when the alarm goes off (hit play again after). Turn this on if you listen with headphones or keep the phone on silent; otherwise the alarm plays quietly mixed under your music, or not at all on silent.</span>
      </label>
      <button class="btn secondary" data-action="testRestAlarm" style="width:100%; margin-top:10px;">Test the alarm</button>
      <div class="meal-item-macro" id="audio-status" style="margin-top:8px;">${audioReady() ? "Sound: ready ✓" : "Sound: not ready yet — tap Test the alarm once to turn it on."}</div>
      <div class="meal-item-macro" style="margin-top:8px;">Keep Ledge on screen during rest (it stays awake). If you switch to your music app or lock the phone, iPhone pauses Ledge and the alarm can't go off until you come back to it.</div>
    </div>
    <div class="card">
      <h2>Where you train</h2>
      <div class="meal-item-macro" style="margin-bottom:10px;">Each place keeps its own gear and dumbbells. Lifts the place can't do swap to the closest thing it can; "Have extra time?" only suggests what's there.</div>
      ${renderGymPicker()}
      <div style="margin-top:12px;">
      ${EQUIPMENT_OPTIONS.map(o => `
        <label class="check-row">
          <input type="checkbox" data-action="toggleEquipment" data-id="${o.id}" ${ownsEquipment(o.id) ? "checked" : ""}>
          <span>${o.label}</span>
        </label>
      `).join("")}
      </div>
      <h3 style="margin-top:14px;">Dumbbells at ${activeGym().name}</h3>
      <div class="meal-item-macro" style="margin-bottom:8px;">Per hand. Progression only lands on weights in this range and stops at the top.</div>
      <div class="two-col">
        ${["min", "max", "step"].map(k => `<div class="field"><label>${{ min: "Lightest (lb)", max: "Heaviest (lb)", step: "Steps of (lb)" }[k]}</label><input type="number" inputmode="decimal" data-action="setDumbbellRack" data-field="${k}" value="${dumbbellRack()[k]}"></div>`).join("")}
      </div>
    </div>
    <div class="card">
      <h2>Plates</h2>
      <div class="meal-item-macro" style="margin-bottom:10px;">Pairs you own (one plate per side). The plate calculator only uses what's here, and warns when a weight can't be made exactly. Bar: ${BAR_WEIGHT[state.weightUnit]} ${state.weightUnit}.</div>
      <div class="plate-inventory">
        ${PLATE_DENOMS[state.weightUnit].map(size => `
          <div class="field" style="margin:0;">
            <label>${size} ${state.weightUnit}</label>
            <input type="number" inputmode="numeric" min="0" step="1" data-action="setPlatePairs" data-size="${size}" value="${platePairs()[size] || 0}">
          </div>
        `).join("")}
      </div>
      <div class="meal-item-macro" style="margin-top:8px;">Heaviest you can load: ${maxLoadable()} ${state.weightUnit}</div>
    </div>
    <div class="card">
      <h2>Backup</h2>
      ${renderBackupStatus()}
      <div class="row">
        <button class="btn secondary" data-action="exportData">Export JSON</button>
        <label class="btn secondary" style="text-align:center;">
          Import JSON
          <input type="file" accept="application/json" data-action="importData" style="display:none;">
        </label>
      </div>
      <button class="btn secondary" data-action="exportCSV" style="width:100%; margin-top:8px;">Export CSV (weight/nutrition history)</button>
      <button class="btn secondary" data-action="exportDataNoPhotos" style="width:100%; margin-top:8px;">Export JSON without photos (small, not a full backup)</button>
    </div>
    <div class="card">
      <h2>Storage</h2>
      ${renderStorageHealth()}
    </div>
  `;
}

function storageStats() {
  const json = JSON.stringify(state);
  return { sizeKB: Math.round((json.length / 1024) * 10) / 10, dayCount: Object.keys(state.days).length };
}

function oldDayKeys(monthsBack = 6) {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - monthsBack);
  const cutoffKey = formatDateKey(cutoff);
  return Object.keys(state.days).filter(k => k < cutoffKey);
}

function renderStorageHealth() {
  const stats = storageStats();
  const oldKeys = oldDayKeys(6);
  return `
    <div class="meal-item-macro" style="margin-bottom:8px;">Storing ${stats.dayCount} day${stats.dayCount === 1 ? "" : "s"} of history (~${stats.sizeKB} KB).</div>
    ${oldKeys.length
      ? `<button class="btn secondary" data-action="archiveOldDays" style="width:100%;">Archive & remove ${oldKeys.length} day${oldKeys.length === 1 ? "" : "s"} older than 6 months</button>`
      : `<div class="meal-item-macro">No data older than 6 months yet.</div>`}
  `;
}

function archiveOldDays() {
  const oldKeys = oldDayKeys(6);
  if (!oldKeys.length) return;
  const archive = {};
  oldKeys.forEach(k => { archive[k] = state.days[k]; });
  const blob = new Blob([JSON.stringify(archive)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ledge-archive-${formatDateKey(new Date())}.json`;
  a.click();
  oldKeys.forEach(k => delete state.days[k]);
  saveState();
  render();
}

// ---------- Climbing history aggregation (grade pyramid, hardest send, progress chart) ----------

let _climbsHistoryCache = null;
let _climbsHistoryCacheVersion = -1;

// Scans every logged day, so it's cached against dataVersion — grade pyramid, hardest
// send, the weekly progress chart, and the weekly report card all call this, and it
// would otherwise re-scan full history from scratch on every single render.
function allClimbsHistory() {
  if (_climbsHistoryCacheVersion === dataVersion) return _climbsHistoryCache;
  const entries = [];
  for (const [dateKey, d] of Object.entries(state.days)) {
    const climbs = d.workout && d.workout.boulder && d.workout.boulder.climbs;
    if (climbs) for (const c of climbs) entries.push({ dateKey, grade: c.grade, outcome: c.outcome });
  }
  entries.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  _climbsHistoryCache = entries;
  _climbsHistoryCacheVersion = dataVersion;
  return entries;
}

function hardestSend() {
  const all = allClimbsHistory();
  let best = null, bestIdx = -1;
  for (const c of all) {
    const idx = CLIMBING_GRADES.indexOf(c.grade);
    if (idx > bestIdx) { bestIdx = idx; best = c; }
  }
  return best;
}

let _sessionTypeCountsCache = new Map(); // days -> { version, value }

// Counts of completed boulder sessions by session type within the trailing window
// (default 28 days / 4 weeks) — used for the balance readout and the adaptive suggestion.
// Cached per (days, dataVersion) since it's called multiple times per render.
function recentSessionTypeCounts(days = 28) {
  const cached = _sessionTypeCountsCache.get(days);
  if (cached && cached.version === dataVersion) return cached.value;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffKey = formatDateKey(cutoff);
  const counts = {};
  BOULDER_SESSION_TYPES.forEach(t => counts[t] = 0);
  for (const [dateKey, d] of Object.entries(state.days)) {
    if (dateKey < cutoffKey) continue;
    if (d.completed && d.workout.type === "boulder" && d.workout.boulder.sessionType) {
      counts[d.workout.boulder.sessionType]++;
    }
  }
  _sessionTypeCountsCache.set(days, { version: dataVersion, value: counts });
  return counts;
}

let _climbingStreaksCache = null;
let _climbingStreaksCacheVersion = -1;

// Current/longest streak of hitting scheduled boulder days (per the weekly schedule),
// walked from the plan's start date through today. Cached against dataVersion — the
// date-rolls-over-past-midnight-mid-session edge case is accepted for simplicity.
function climbingStreaks() {
  if (_climbingStreaksCacheVersion === dataVersion) return _climbingStreaksCache;
  const startDate = parseKey(state.meta.startDate);
  const today = new Date();
  today.setHours(12, 0, 0, 0); // match parseKey's noon convention so today isn't excluded by a time-of-day mismatch
  const scheduledDates = [];
  for (let d = new Date(startDate); d <= today; d.setDate(d.getDate() + 1)) {
    if (state.weeklySchedule[d.getDay()] === "boulder") scheduledDates.push(formatDateKey(d));
  }
  const hits = scheduledDates.map(key => {
    const day = state.days[key];
    return !!(day && day.completed && day.workout.type === "boulder");
  });
  let longest = 0, running = 0;
  for (const h of hits) {
    if (h) { running++; longest = Math.max(longest, running); }
    else running = 0;
  }
  let current = 0;
  for (let i = hits.length - 1; i >= 0; i--) {
    if (hits[i]) current++; else break;
  }
  _climbingStreaksCache = { current, longest };
  _climbingStreaksCacheVersion = dataVersion;
  return _climbingStreaksCache;
}

// Recap of the current week (Monday through today): climbs, hardest grade, average
// session rating, and how many scheduled training days were actually closed out.
function weeklyReportCard() {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const diffToMonday = (today.getDay() + 6) % 7;
  const monday = new Date(today);
  monday.setDate(today.getDate() - diffToMonday);
  const mondayKey = formatDateKey(monday);
  const todayKey = formatDateKey(today);

  const weekClimbs = allClimbsHistory().filter(c => c.dateKey >= mondayKey && c.dateKey <= todayKey);
  let hardestIdx = -1;
  for (const c of weekClimbs) {
    const idx = CLIMBING_GRADES.indexOf(c.grade);
    if (idx > hardestIdx) hardestIdx = idx;
  }

  const ratings = [];
  let scheduledCount = 0, trainedCount = 0;
  for (let d = new Date(monday); d <= today; d.setDate(d.getDate() + 1)) {
    const key = formatDateKey(d);
    if (state.weeklySchedule[d.getDay()]) scheduledCount++;
    const day = state.days[key];
    if (day && day.completed) {
      trainedCount++;
      if (day.workout.type === "boulder" && day.workout.boulder.rating != null) ratings.push(day.workout.boulder.rating);
    }
  }
  const avgRating = ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null;

  return { totalClimbs: weekClimbs.length, hardestGrade: hardestIdx >= 0 ? CLIMBING_GRADES[hardestIdx] : null, avgRating, trainedCount, scheduledCount };
}

function renderWeeklyReportCard() {
  const r = weeklyReportCard();
  return `
    <div class="card">
      <h2>This week</h2>
      <div class="meal-item-macro">${r.totalClimbs} climb${r.totalClimbs === 1 ? "" : "s"}${r.hardestGrade ? ` — hardest ${r.hardestGrade}` : ""}</div>
      <div class="meal-item-macro">${r.trainedCount}/${r.scheduledCount} scheduled days trained</div>
      ${r.avgRating != null ? `<div class="meal-item-macro">Avg session rating: ${r.avgRating}/5</div>` : ""}
    </div>
  `;
}

function isCompletedBoulderSession(d) {
  return d.workout && d.workout.type === "boulder" && (Number(d.workout.boulder.minutes) > 0 || d.workout.boulder.climbs.length > 0);
}

// Position in the session-count-based periodization cycle (see CLIMBING_PHASE_PLAN) as of
// asOfKey — counts completed sessions strictly before that date, so "today" is whatever
// session comes next in the cycle, however long it's actually been since the last one.
function climbingPhaseInfoAsOf(asOfKey) {
  const priorSessions = Object.entries(state.days).filter(([k, d]) => k < asOfKey && isCompletedBoulderSession(d)).length;
  const sessionNumber = (priorSessions % CLIMBING_CYCLE_LENGTH) + 1;
  let cumulative = 0;
  for (const p of CLIMBING_PHASE_PLAN) {
    cumulative += p.sessions;
    if (sessionNumber <= cumulative) return { sessionNumber, cycleLength: CLIMBING_CYCLE_LENGTH, phase: p };
  }
  return { sessionNumber, cycleLength: CLIMBING_CYCLE_LENGTH, phase: CLIMBING_PHASE_PLAN[CLIMBING_PHASE_PLAN.length - 1] };
}

// Suggests which session type to train next — primarily driven by where today's session
// falls in the periodization cycle; the least-done-in-4-weeks balance only kicks in during
// Deload sessions (no forced type) as a tiebreaker for variety. Still gated on finger
// recovery so it never nudges toward more climbing before that's safe.
function suggestNextSessionType() {
  if (daysSinceFingerLoad() < FINGER_RECOVERY_DAYS) return null;
  const { phase } = climbingPhaseInfoAsOf(viewDate);
  if (phase.sessionType) return phase.sessionType;
  const counts = recentSessionTypeCounts(28);
  let best = BOULDER_SESSION_TYPES[0];
  for (const t of BOULDER_SESSION_TYPES) if (counts[t] < counts[best]) best = t;
  return best;
}

// One-line phase note shown on boulder days — what this session's focus is, and (during the
// harder Strength/Power-Endurance stretches) a reminder not to stress about the scale.
function renderClimbingPhaseNote(day) {
  if (daysSinceFingerLoad() < FINGER_RECOVERY_DAYS) return "";
  const { sessionNumber, cycleLength, phase } = climbingPhaseInfoAsOf(viewDate);
  const cutNote = (phase.phase === "Strength" || phase.phase === "Power-Endurance")
    ? " Don't sweat the scale this stretch — this phase is about performance, not the deficit."
    : "";
  const typeHint = day.workout.boulder.sessionType
    ? ""
    : phase.sessionType
      ? ` Select <strong style="color:var(--text);">${phase.sessionType}</strong> below.`
      : " Pick whichever session type below sounds good — this one's about easing off, not hitting a target.";
  return `<div class="meal-item-macro" style="margin-bottom:6px;">Session ${sessionNumber}/${cycleLength} — <strong style="color:var(--text);">${phase.phase}</strong> phase: ${phase.note}${typeHint}${cutNote}</div>`;
}

// Standard finger-strength benchmark history: same edge every time, heaviest added (or
// lightest assisted, negative) weight held for a target time — the climbing equivalent of
// the estimated-1RM chart already tracked for lifting.
function maxHangTestHistory() {
  return Object.entries(state.days)
    .filter(([, d]) => d.maxHangTest && d.maxHangTest.edgeMM > 0 && d.maxHangTest.holdSeconds > 0)
    .map(([k, d]) => ({ dateKey: k, ...d.maxHangTest }))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

function renderMaxHangTestCard(day) {
  const test = day.maxHangTest;
  const history = maxHangTestHistory();
  const chart = history.length > 1 ? lineChartSVG([history.map(h => ({ x: h.dateKey, y: h.addedWeightLb }))], ["#8fb4d9"]) : "";
  return `
    <div class="card">
      <h2>Max hang test</h2>
      <div class="meal-item-macro" style="margin-bottom:8px;">Same edge every time — heaviest added (or lightest assisted) weight you can hold for the target time. Test every few weeks, not every session.</div>
      <div class="two-col">
        <div class="field"><label>Edge (mm)</label><input type="number" inputmode="numeric" data-action="setMaxHangField" data-field="edgeMM" value="${test?.edgeMM ?? 20}"></div>
        <div class="field"><label>Added weight (lb)</label><input type="number" inputmode="decimal" step="0.5" data-action="setMaxHangField" data-field="addedWeightLb" value="${test?.addedWeightLb ?? ""}"></div>
      </div>
      <div class="field"><label>Hold time (sec)</label><input type="number" inputmode="numeric" data-action="setMaxHangField" data-field="holdSeconds" value="${test?.holdSeconds ?? 7}"></div>
      ${history.length > 1 ? `<div class="chart-wrap" style="margin-top:10px;">${chart}</div>`
        : history.length === 1 ? `<div class="empty-state" style="margin-top:10px;">Log another test in a few weeks to see a trend</div>` : ""}
    </div>
  `;
}

function renderGradePyramid() {
  const all = allClimbsHistory();
  const typeCounts = recentSessionTypeCounts(28);
  const typeBalanceLine = `<div class="meal-item-macro" style="margin-top:10px;">Last 4 weeks: ${BOULDER_SESSION_TYPES.map(t => `${t} ×${typeCounts[t]}`).join(", ")}</div>`;
  const streaks = climbingStreaks();
  const streakLine = `<div class="meal-item-macro" style="margin-top:4px;">Streak: ${streaks.current} current · ${streaks.longest} longest</div>`;
  if (!all.length) {
    return `<div class="card"><h2>Grade pyramid</h2><div class="empty-state">No climbs logged yet</div>${typeBalanceLine}${streakLine}</div>`;
  }
  const best = hardestSend();
  const bestIdx = CLIMBING_GRADES.indexOf(best.grade);
  const counts = CLIMBING_GRADES.map((g, i) => ({ grade: g, count: all.filter(c => c.grade === g).length, idx: i }));
  const maxCount = Math.max(...counts.map(c => c.count), 1);
  const visible = counts.filter(c => c.idx <= bestIdx).slice().reverse();
  return `
    <div class="card">
      <h2>Grade pyramid</h2>
      <div class="meal-item-macro" style="margin-bottom:10px;">Hardest send: <strong style="color:var(--text);">${best.grade}</strong> (${niceDate(best.dateKey)})</div>
      ${visible.map(c => `
        <div class="pyramid-row">
          <div class="pyramid-label">${c.grade}</div>
          <div class="pyramid-bar-track"><div class="pyramid-bar" style="width:${Math.max(4, c.count / maxCount * 100)}%"></div></div>
          <div class="pyramid-count">${c.count}</div>
        </div>
      `).join("")}
      ${typeBalanceLine}
      ${streakLine}
    </div>
  `;
}

// The AM (fasted) reading is the primary tracked value for charts/goal math, since it's the
// most comparable day-to-day; falls back to PM on days only one reading was logged.
function trackedWeightForDay(d) {
  const v = d.weightAM ?? d.weightPM;
  return v != null && v !== "" ? Number(v) : null;
}

function weightSeries() {
  return Object.entries(state.days)
    .map(([k, d]) => ({ x: k, y: trackedWeightForDay(d) }))
    .filter(p => p.y != null)
    .sort((a, b) => a.x.localeCompare(b.x));
}

// Waist circumference over time — a steadier, more direct read on visible fat loss than
// scale weight, which bounces with water/sodium/glycogen day to day.
function waistSeries() {
  return Object.entries(state.days)
    .filter(([, d]) => d.waist != null && d.waist !== "")
    .map(([k, d]) => ({ x: k, y: Number(d.waist) }))
    .sort((a, b) => a.x.localeCompare(b.x));
}

// ---------- goal-based calorie targeting ----------

function latestKnownWeight() {
  const series = weightSeries();
  if (series.length) return series[series.length - 1].y;
  return state.goal ? state.goal.startWeight : null;
}

function bmr(weightLb, heightIn, age, sex) {
  const kg = weightLb / KG_TO_LB;
  const cm = heightIn * 2.54;
  const base = 10 * kg + 6.25 * cm - 5 * age;
  return sex === "female" ? base - 161 : base + 5;
}

function requiredDailyDeltaKcal(goal) {
  if (!goal || !goal.weeks) return 0;
  const totalChangeLb = goal.goalWeight - goal.startWeight;
  return (totalChangeLb * KCAL_PER_LB) / (goal.weeks * 7);
}

// Standard kcal/min for a given MET and bodyweight: MET x 3.5 x kg / 200.
function kcalFromMET(met, weightKg, minutes) {
  if (!minutes || minutes <= 0) return 0;
  return met * 3.5 * weightKg / 200 * minutes;
}

// ACSM running metabolic equation, scaled by actual pace instead of a flat per-session
// number — VO2(ml/kg/min) = 0.2 x speed(m/min) + 3.5, MET = VO2 / 3.5.
function runningMET(paceMph) {
  if (!paceMph || paceMph <= 0) return 0;
  const speedMPerMin = paceMph * 26.8224;
  const vo2 = 0.2 * speedMPerMin + 3.5;
  return vo2 / 3.5;
}

// Sets with reps logged — placeholder rows the user added (or the app pre-filled) but hasn't
// done yet shouldn't count toward the calorie estimate. Weight can be blank: pull-ups.
function loggedResistanceSetCount(day) {
  return day.workout.exercises.reduce((count, ex) => count + loggedSets(ex).length, 0);
}

// Exercise calorie bonus via MET x bodyweight x time, using whatever's actually been
// logged today (sets, minutes, pace) rather than a flat number the instant a workout
// type is picked — so the allowance grows as the session is logged, not all at once.
function workoutCalorieBonus(day, weightLb) {
  return planWorkoutCalories(day, weightLb) + activitiesCalories(day, weightLb / KG_TO_LB);
}

function planWorkoutCalories(day, weightLb) {
  const weightKg = weightLb / KG_TO_LB;
  const w = day.workout;
  if (w.type === "resistance") {
    const minutes = w.durationMinutes ?? (loggedResistanceSetCount(day) * MINUTES_PER_SET_ESTIMATE);
    return kcalFromMET(RESISTANCE_MET, weightKg, minutes);
  }
  if (w.type === "run") {
    const miles = Number(w.run.miles) || 0;
    const minutes = runTotalMinutes(w.run);
    const paceMph = minutes > 0 ? miles / (minutes / 60) : 0;
    return kcalFromMET(runningMET(paceMph), weightKg, minutes);
  }
  if (w.type === "boulder") {
    return kcalFromMET(BOULDER_MET, weightKg, Number(w.boulder.minutes) || 0);
  }
  return 0;
}

// Returns a whole-number calorie target for the day if a goal is set, else null
// (callers fall back to the manual calRest/calTrain targets).
function calorieTargetFor(day) {
  const goal = state.goal;
  if (!goal) return null;
  const weight = latestKnownWeight() ?? goal.startWeight;
  const base = bmr(weight, goal.heightIn, goal.age, goal.sex) * GOAL_ACTIVITY_MULTIPLIER;
  const exerciseBonus = workoutCalorieBonus(day, weight);
  const stepsBonus = kcalFromMET(WALK_MET, weight / KG_TO_LB, (day.steps || 0) / STEPS_PER_MINUTE_WALKING);
  const delta = requiredDailyDeltaKcal(goal);
  return Math.round(base + exerciseBonus + stepsBonus + delta);
}

// Protein/fat/carbs targets for the day. Scales with bodyweight + the dynamic calorie
// target when a goal is set; otherwise falls back to the manual state.targets grams.
function macroTargetsFor(day, calTarget) {
  const goal = state.goal;
  if (!goal) {
    // No goal: protein and fat as set; carbs fill the rest of the day's calories, so they're
    // higher on training days than rest days.
    const { protein, fat } = state.targets;
    const carbs = calTarget ? Math.max(0, Math.round((calTarget - protein * 4 - fat * 9) / 4)) : state.targets.carbs;
    return { protein, fat, carbs };
  }
  const weight = latestKnownWeight() ?? goal.startWeight;
  const protein = Math.round(weight * PROTEIN_PER_LB_GOAL);
  const fat = Math.round(weight * FAT_PER_LB_GOAL);
  const remainingCals = Math.max(0, calTarget - protein * 4 - fat * 9);
  const carbs = Math.round(remainingCals / 4);
  return { protein, fat, carbs };
}

// Compares your actual logged weight to the straight-line pace needed to hit the goal
// on schedule. Returns null if there's no goal or no logged weight yet to compare against
// (falling back to the goal's own startWeight would just always show "on pace").
function goalPaceStatus() {
  const g = state.goal;
  if (!g) return null;
  const series = weightSeries();
  if (!series.length) return null;
  const actual = series[series.length - 1].y;
  const totalDays = g.weeks * 7;
  const elapsedDays = Math.min(totalDays, Math.max(0, (Date.parse(formatDateKey(new Date())) - Date.parse(g.startDate)) / 86400000));
  const expected = g.startWeight + (g.goalWeight - g.startWeight) * (elapsedDays / totalDays);
  const diff = actual - expected;
  const losing = g.goalWeight < g.startWeight;
  const aheadBy = losing ? -diff : diff; // positive = ahead of schedule toward the goal
  return { actual, expected: Math.round(expected * 10) / 10, aheadBy: Math.round(aheadBy * 10) / 10 };
}

// Trailing average over the last windowDays calendar days (not the last N entries): after a
// gap in logging, readings from months ago must not leak into this week's average.
function rollingAverageSeries(series, windowDays) {
  const out = [];
  for (let i = 0; i < series.length; i++) {
    const end = Date.parse(series[i].x);
    const slice = series.slice(0, i + 1).filter(p => (end - Date.parse(p.x)) / 86400000 < windowDays);
    const avg = slice.reduce((s, p) => s + p.y, 0) / slice.length;
    out.push({ x: series[i].x, y: avg });
  }
  return out;
}

// Actual observed rate of change per week (whatever unit the series is in — lb, inches, etc.),
// read off the smoothed (rolling-average) series rather than any target rate — this is "what's
// really happening," not "what's planned." Looks back 7 days where available, or falls back to
// the full span if less history exists yet.
function trendRatePerWeek(avgSeries) {
  if (avgSeries.length < 2) return null;
  const last = avgSeries[avgSeries.length - 1];
  const lastDate = Date.parse(last.x);
  let ref = avgSeries[0];
  for (let i = avgSeries.length - 1; i >= 0; i--) {
    if ((lastDate - Date.parse(avgSeries[i].x)) / 86400000 >= 7) { ref = avgSeries[i]; break; }
  }
  const days = (lastDate - Date.parse(ref.x)) / 86400000;
  if (days < 5) return null; // a couple of days apart is water, not a trend
  // Only the stretch since the last long gap counts: a jump across weeks of no logging isn't a rate.
  if (avgSeries.some((p, i) => i > 0 && p.x > ref.x && p.x <= last.x && (Date.parse(p.x) - Date.parse(avgSeries[i - 1].x)) / 86400000 > 14)) return null;
  return ((last.y - ref.y) / days) * 7;
}

// Clips a series (and a matching 7-day rolling average computed over its FULL history, so the
// average at the window's left edge is still a real trailing average) to the last windowDays
// ending at the most recent entry. Falls back to the unclipped series if that leaves too little
// to plot (e.g. all logging happened further back than the window).
function trailingTrendWindow(series, windowDays) {
  const avgFull = rollingAverageSeries(series, 7);
  const cutoff = formatDateKey(new Date(Date.parse(series[series.length - 1].x) - (windowDays - 1) * 86400000));
  let windowed = series.filter(p => p.x >= cutoff);
  let avgWindowed = avgFull.filter(p => p.x >= cutoff);
  if (windowed.length < 2) { windowed = series; avgWindowed = avgFull; }
  return { windowed, avgWindowed };
}

function hydrateProgress() {
  const series = weightSeries();
  const slot = document.getElementById("weight-chart-slot");
  const summarySlot = document.getElementById("weight-trend-summary");
  if (series.length < 2) {
    slot.innerHTML = `<div class="empty-state">Log at least 2 days of weight to see a trend</div>`;
    if (summarySlot) summarySlot.innerHTML = "";
  } else {
    const { windowed, avgWindowed } = trailingTrendWindow(series, TREND_CHART_WINDOW_DAYS);
    const goalWeight = state.goal ? state.goal.goalWeight : null;
    slot.innerHTML = trendChartSVG(windowed, avgWindowed, goalWeight) + renderTrendLegend("Daily weight", goalWeight);
    const current = avgWindowed[avgWindowed.length - 1].y;
    const rate = trendRatePerWeek(avgWindowed);
    if (summarySlot) {
      const rateText = rate == null ? "" : ` · ${rate >= 0 ? "+" : ""}${rate.toFixed(1)} lb/wk`;
      summarySlot.innerHTML = `<strong style="color:var(--text);">${current.toFixed(1)} lb</strong> 7-day avg${rateText} · last ${TREND_CHART_WINDOW_DAYS} days`;
    }
  }

  const waistSlot = document.getElementById("waist-chart-slot");
  const waistSummarySlot = document.getElementById("waist-trend-summary");
  if (waistSlot) {
    const wSeries = waistSeries();
    if (wSeries.length < 2) {
      waistSlot.innerHTML = `<div class="empty-state">Log at least 2 days of waist measurement to see a trend</div>`;
      if (waistSummarySlot) waistSummarySlot.innerHTML = "";
    } else {
      const { windowed, avgWindowed } = trailingTrendWindow(wSeries, TREND_CHART_WINDOW_DAYS);
      waistSlot.innerHTML = trendChartSVG(windowed, avgWindowed, null) + renderTrendLegend("Daily waist", null);
      const current = avgWindowed[avgWindowed.length - 1].y;
      const rate = trendRatePerWeek(avgWindowed);
      if (waistSummarySlot) {
        const rateText = rate == null ? "" : ` · ${rate >= 0 ? "+" : ""}${rate.toFixed(2)} in/wk`;
        waistSummarySlot.innerHTML = `<strong style="color:var(--text);">${current.toFixed(1)} in</strong> 7-day avg${rateText} · last ${TREND_CHART_WINDOW_DAYS} days`;
      }
    }
  }

  getAllPhotos().then(photos => {
    const grid = document.getElementById("photo-grid-slot");
    if (!photos.length) { grid.innerHTML = `<div class="empty-state">No photos yet</div>`; return; }
    grid.innerHTML = photos.map(p => `<img src="${URL.createObjectURL(p.blob)}" alt="${p.id}" title="${p.id}">`).join("");
  });

  if (comparePhotosOpen) {
    const slot = document.getElementById("compare-photos-slot");
    getAllPhotos().then(photos => {
      if (!slot) return;
      const bodyPhotos = photos.filter(p => /^\d{4}-\d{2}-\d{2}$/.test(p.id)).sort((a, b) => a.id.localeCompare(b.id));
      if (bodyPhotos.length < 2) {
        slot.innerHTML = `<div class="empty-state">Need at least 2 dated progress photos to compare</div>`;
        return;
      }
      if (!bodyPhotos.some(p => p.id === compareBeforeId)) compareBeforeId = bodyPhotos[0].id;
      if (!bodyPhotos.some(p => p.id === compareAfterId)) compareAfterId = bodyPhotos[bodyPhotos.length - 1].id;
      const beforePhoto = bodyPhotos.find(p => p.id === compareBeforeId);
      const afterPhoto = bodyPhotos.find(p => p.id === compareAfterId);
      const options = list => list.map(p => `<option value="${p.id}">${niceDate(p.id)}</option>`).join("");
      slot.innerHTML = `
        <div class="two-col">
          <div class="field"><label>Before</label>
            <select data-action="setComparePhoto" data-slot="before">${options(bodyPhotos)}</select>
          </div>
          <div class="field"><label>After</label>
            <select data-action="setComparePhoto" data-slot="after">${options(bodyPhotos)}</select>
          </div>
        </div>
        <div class="compare-photos-grid">
          <div><img src="${URL.createObjectURL(beforePhoto.blob)}" alt="Before"><div class="meal-item-macro" style="text-align:center; margin-top:4px;">${niceDate(beforePhoto.id)}</div></div>
          <div><img src="${URL.createObjectURL(afterPhoto.blob)}" alt="After"><div class="meal-item-macro" style="text-align:center; margin-top:4px;">${niceDate(afterPhoto.id)}</div></div>
        </div>
      `;
      slot.querySelector('[data-slot="before"]').value = compareBeforeId;
      slot.querySelector('[data-slot="after"]').value = compareAfterId;
    });
  }
}

// simple multi-series SVG line chart, x = date-string categories, y = numeric
function lineChartSVG(seriesList, colors) {
  const W = 600, H = 180, PAD = 24;
  const allPoints = seriesList.flat();
  if (!allPoints.length) return "";
  const xs = [...new Set(allPoints.map(p => p.x))].sort();
  const ys = allPoints.map(p => p.y);
  const yMin = Math.min(...ys), yMax = Math.max(...ys);
  const yRange = yMax - yMin || 1;

  const xPos = x => PAD + (xs.indexOf(x) / Math.max(1, xs.length - 1)) * (W - PAD * 2);
  const yPos = y => H - PAD - ((y - yMin) / yRange) * (H - PAD * 2);

  const polylines = seriesList.map((series, i) => {
    const pts = series.map(p => `${xPos(p.x)},${yPos(p.y)}`).join(" ");
    return `<polyline points="${pts}" fill="none" stroke="${colors[i]}" stroke-width="2" />`;
  }).join("");

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${polylines}</svg>`;
}

// Weight and waist trend get their own chart (rather than reusing the generic lineChartSVG
// used by training volume) because they're worth annotating: an optional dashed goal reference
// line plus labeled start/current points, so it reads as "where am I vs. the plan" at a glance
// instead of just being an unlabeled shape. goalWeight is null for waist (no goal tracked there).
function trendChartSVG(rawSeries, avgSeries, goalWeight) {
  const W = 600, H = 200, PAD_L = 8, PAD_R = 8, PAD_TOP = 22, PAD_BOTTOM = 26;
  const xs = rawSeries.map(p => p.x);
  const allY = rawSeries.map(p => p.y).concat(avgSeries.map(p => p.y));
  if (goalWeight != null) allY.push(goalWeight);
  const yMinRaw = Math.min(...allY), yMaxRaw = Math.max(...allY);
  const yPad = (yMaxRaw - yMinRaw) * 0.12 || 2;
  const yLo = yMinRaw - yPad, yHi = yMaxRaw + yPad;
  const yRange = yHi - yLo || 1;

  const xPos = x => PAD_L + (xs.indexOf(x) / Math.max(1, xs.length - 1)) * (W - PAD_L - PAD_R);
  const yPos = y => H - PAD_BOTTOM - ((y - yLo) / yRange) * (H - PAD_TOP - PAD_BOTTOM);

  const rawLine = `<polyline points="${rawSeries.map(p => `${xPos(p.x)},${yPos(p.y)}`).join(" ")}" fill="none" stroke="var(--text-dim)" stroke-width="1.5" opacity="0.5" />`;
  const avgLine = `<polyline points="${avgSeries.map(p => `${xPos(p.x)},${yPos(p.y)}`).join(" ")}" fill="none" stroke="var(--good)" stroke-width="2.5" />`;

  const goalLine = goalWeight != null ? `
    <line x1="${PAD_L}" y1="${yPos(goalWeight)}" x2="${W - PAD_R}" y2="${yPos(goalWeight)}" stroke="var(--warn)" stroke-width="1.5" stroke-dasharray="5,4" />
    <text x="${PAD_L + 4}" y="${yPos(goalWeight) - 6}" font-size="12" fill="var(--warn)">Goal ${goalWeight} lb</text>
  ` : "";

  const currentPoint = avgSeries[avgSeries.length - 1];
  const currentIsNearTop = yPos(currentPoint.y) < PAD_TOP + 16;

  // Date axis: a handful of evenly-spaced ticks (not just the endpoints) so any point along
  // the line can be tied back to roughly which day it is, not just "somewhere in the window."
  const tickCount = Math.min(5, xs.length);
  const tickIndices = [...new Set(Array.from({ length: tickCount }, (_, i) =>
    Math.round(i * (xs.length - 1) / Math.max(1, tickCount - 1))))];
  const dateAxis = tickIndices.map((i, idx) => {
    const x = xPos(xs[i]);
    const anchor = idx === 0 ? "start" : idx === tickIndices.length - 1 ? "end" : "middle";
    return `
      <line x1="${x}" y1="${PAD_TOP}" x2="${x}" y2="${H - PAD_BOTTOM}" stroke="var(--border)" stroke-width="1" />
      <line x1="${x}" y1="${H - PAD_BOTTOM}" x2="${x}" y2="${H - PAD_BOTTOM + 4}" stroke="var(--text-dim)" stroke-width="1" />
      <text x="${x}" y="${H - 8}" text-anchor="${anchor}" font-size="10.5" fill="var(--text-dim)">${shortDate(xs[i])}</text>
    `;
  }).join("");

  const currentLabel = `
    <circle cx="${xPos(currentPoint.x)}" cy="${yPos(currentPoint.y)}" r="3.5" fill="var(--good)" />
    <text x="${xPos(currentPoint.x) - 6}" y="${yPos(currentPoint.y) + (currentIsNearTop ? 16 : -8)}" text-anchor="end" font-size="13" font-weight="600" fill="var(--text)">${currentPoint.y.toFixed(1)}</text>
  `;

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${dateAxis}${goalLine}${rawLine}${avgLine}${currentLabel}</svg>`;
}

function renderTrendLegend(rawLabel, goalWeight) {
  return `
    <div class="chart-legend">
      <span class="legend-item"><span class="legend-swatch" style="border-color:var(--text-dim);"></span>${rawLabel}</span>
      <span class="legend-item"><span class="legend-swatch" style="border-color:var(--good);"></span>7-day avg</span>
      ${goalWeight != null ? `<span class="legend-item"><span class="legend-swatch dashed" style="border-color:var(--warn);"></span>Goal</span>` : ""}
    </div>
  `;
}

// ---------- IndexedDB photo storage ----------

function openPhotoDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PHOTO_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(PHOTO_STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function savePhoto(id, blob) {
  const db = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE, "readwrite");
    tx.objectStore(PHOTO_STORE).put({ id, blob });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllPhotos() {
  const db = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE, "readonly");
    const req = tx.objectStore(PHOTO_STORE).getAll();
    req.onsuccess = () => resolve(req.result.sort((a, b) => b.id.localeCompare(a.id)));
    req.onerror = () => reject(req.error);
  });
}

async function getPhoto(id) {
  const db = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE, "readonly");
    const req = tx.objectStore(PHOTO_STORE).get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function deletePhoto(id) {
  const db = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE, "readwrite");
    tx.objectStore(PHOTO_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- Climbing / hangboard timer ----------

let climbingMode = "simple"; // "simple" | "presets"
let savePresetOpen = false;
let timerConfig = { sets: 1, reps: 8, work: 10, rest: 5, restBetweenSets: 60 };
let timerPhase = null; // null (idle) | "prep" | "work" | "rest" | "restBetweenSets" | "done"
let timerCurrentSet = 1;
let timerCurrentRep = 1;
let timerRemaining = 0;
let timerPhaseEndAt = 0; // absolute Date.now() target for the current phase — see restTimerEndAt for why
let timerIntervalId = null;
// What started the hangboard timer from a workout, so it can log what it finishes:
// { kind: "fingerStep", dateKey, stepIdx } or { kind: "repeaters", dateKey, exIdx, firstSet }.
// null when it was started from the Climb tab.
let timerContext = null;
let wakeLockSentinel = null;
let audioCtx = null;
const PREP_SECONDS = 5;
let timerPrepReturn = null; // {phase, remaining} to resume into once the prep countdown finishes

function formatMMSS(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

function computeTotalSeconds(cfg) {
  const perSet = cfg.reps * cfg.work + Math.max(0, cfg.reps - 1) * cfg.rest;
  return cfg.sets * perSet + Math.max(0, cfg.sets - 1) * cfg.restBetweenSets;
}

// iOS only lets a page make sound from an AudioContext that was created or resumed inside a
// tap. The rest alarm fires from a timer, not a tap, so the context is created (and kept
// awake) on every tap instead — by the time the alarm goes off it's already allowed to play.
//
// Safari also has an "interrupted" state, which is where the context lands when another app's
// audio takes over (music changing tracks, the lock screen's play/pause, a call). Anything
// other than "running" gets a resume — and inside a tap, a context still stuck interrupted is
// thrown away and rebuilt, since a fresh one made during a tap is always allowed to play.
let audioOut = null; // compressor in front of the speakers, so the loud alarm doesn't clip

function newAudioContext() {
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  audioOut = audioCtx.createDynamicsCompressor();
  audioOut.connect(audioCtx.destination);
}

function ensureAudio(fromTap) {
  try {
    if (!audioCtx || audioCtx.state === "closed") newAudioContext();
    else if (fromTap && audioCtx.state === "interrupted") {
      audioCtx.close().catch(() => {});
      restKeepAlive = null;
      newAudioContext();
    }
    if (audioCtx.state !== "running") audioCtx.resume().catch(() => {});
  } catch (e) { /* Web Audio unavailable */ }
}

function unlockAudio() {
  ensureAudio(true);
}

function audioReady() {
  return !!audioCtx && audioCtx.state === "running";
}

// While a rest is running, a silent tone keeps Ledge's audio session live, so iOS has less
// reason to park the context before the alarm needs it. Started from the tap that logs a set.
let restKeepAlive = null;

function startRestKeepAlive() {
  try {
    ensureAudio(true);
    if (restKeepAlive) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(audioOut);
    osc.start();
    restKeepAlive = osc;
  } catch (e) { /* Web Audio unavailable */ }
}

function stopRestKeepAlive() {
  try { if (restKeepAlive) restKeepAlive.stop(); } catch (e) { /* already stopped */ }
  restKeepAlive = null;
}

function beep(freq, duration, volume = 0.25, wave = "sine") {
  try {
    ensureAudio(false);
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(audioOut);
    gain.gain.setValueAtTime(volume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration / 1000);
    osc.start();
    osc.stop(audioCtx.currentTime + duration / 1000);
  } catch (e) { /* Web Audio unavailable — fail silently */ }
}

async function requestWakeLock() {
  if (wakeLockSentinel && !wakeLockSentinel.released) return; // one lock, shared by timers and workout mode
  try {
    if ("wakeLock" in navigator) wakeLockSentinel = await navigator.wakeLock.request("screen");
  } catch (e) { /* not supported / denied — fail silently */ }
}

function releaseWakeLock(force) {
  if (!force && sessionView && !sessionView.summary) return; // workout mode keeps the screen on throughout
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(() => {});
    wakeLockSentinel = null;
  }
}

// ---------- Resistance rest timer ----------

let restTimerRemaining = 0; // seconds left; 0 = inactive
let restTimerEndAt = 0; // absolute Date.now() target — timers are resynced from this, not tick counts,
                         // since backgrounding the tab/app pauses setInterval and would otherwise freeze the countdown
let restTimerIntervalId = null;

let coreStopwatchKey = null; // `${exIdx}-${setIdx}` of the currently running stopwatch, or null
let coreStopwatchElapsed = 0;
let coreStopwatchStartedAt = 0;
let coreStopwatchIntervalId = null;

let workoutTimerIntervalId = null; // ticks the live clock while a resistance/boulder session is in progress

let stretchTimerId = null; // stretch id with its 60s countdown running, or null
let stretchTimerDay = null; // the day object it was started against
let stretchTimerRemaining = 0;
let stretchTimerEndAt = 0;
let stretchTimerIntervalId = null;

function resyncCoreStopwatch() {
  if (!coreStopwatchIntervalId) return;
  coreStopwatchElapsed = Math.round((Date.now() - coreStopwatchStartedAt) / 1000);
}

function resyncStretchTimer() {
  if (!stretchTimerIntervalId) return;
  stretchTimerRemaining = Math.round((stretchTimerEndAt - Date.now()) / 1000);
  if (stretchTimerRemaining <= 0) {
    clearInterval(stretchTimerIntervalId);
    stretchTimerIntervalId = null;
    stretchTimerRemaining = 0;
    if (stretchTimerDay && stretchTimerId) stretchTimerDay.stretchesDone[stretchTimerId] = true;
    stretchTimerId = null;
    stretchTimerDay = null;
    beep(880, 150);
    setTimeout(() => beep(880, 250), 200);
    saveState();
  }
}

// ---------- rest alarm ----------

let restAlarmIntervalId = null;
let restAlarmNoteTimeouts = [];
let restAlarmStopSoundAt = 0;
let restWarned = false;

// Safari's audio session. By default the alarm mixes in over your music, at whatever volume
// the music is — and it's muted by the ring/silent switch, even through headphones. "playback"
// is the only type that cuts through both, but it pauses the music (you hit play again after),
// so it's opt-in (Settings -> Lifting) and only switched on for the alarm itself.
function setAudioSession(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { /* unsupported */ }
}

function alarmBurst() {
  if (state.restAlarmSound === false) return;
  beep(988, 220, 1, "square");
  restAlarmNoteTimeouts = [
    setTimeout(() => beep(1319, 220, 1, "square"), 260),
    setTimeout(() => beep(1568, 450, 1, "square"), 520),
  ];
  try { if (navigator.vibrate) navigator.vibrate([250, 120, 250]); } catch (e) { /* iOS has none */ }
}

function startRestAlarm() {
  stopRestAlarm();
  if (state.restAlarmIgnoreSilent) setAudioSession("playback");
  requestWakeLock(); // keep the screen on until it's dismissed, so the flash is seen
  restAlarmStopSoundAt = Date.now() + REST_ALARM_MAX_SECONDS * 1000;
  alarmBurst();
  restAlarmIntervalId = setInterval(() => {
    if (Date.now() < restAlarmStopSoundAt) alarmBurst();
    else { clearInterval(restAlarmIntervalId); restAlarmIntervalId = null; setAudioSession("auto"); }
  }, REST_ALARM_REPEAT_MS);
  const overlay = document.createElement("div");
  overlay.id = "rest-alarm";
  overlay.className = "rest-alarm";
  overlay.innerHTML = `<div class="rest-alarm-title">Rest's over</div><div class="rest-alarm-sub">Next set — tap anywhere</div>`;
  overlay.addEventListener("click", () => { stopRestAlarm(); releaseWakeLock(); });
  document.body.appendChild(overlay);
}

function stopRestAlarm() {
  stopRestKeepAlive();
  if (restAlarmIntervalId) { clearInterval(restAlarmIntervalId); restAlarmIntervalId = null; }
  restAlarmNoteTimeouts.forEach(clearTimeout); // a dismissal mid-burst cuts the trailing notes too
  restAlarmNoteTimeouts = [];
  const overlay = document.getElementById("rest-alarm");
  if (overlay) overlay.remove();
  setAudioSession("auto");
}

function resyncRestTimer() {
  if (!restTimerIntervalId) return;
  restTimerRemaining = Math.round((restTimerEndAt - Date.now()) / 1000);
  if (!restWarned && restTimerRemaining > 0 && restTimerRemaining <= REST_WARNING_SECONDS) {
    restWarned = true;
    if (state.restAlarmSound !== false) beep(660, 150, 0.4);
  }
  if (restTimerRemaining <= 0) {
    clearInterval(restTimerIntervalId);
    restTimerIntervalId = null;
    // Only alarm if it ran out recently — coming back to the app 20 minutes later shouldn't
    // blast an alarm for a rest that ended long ago.
    const overdueSeconds = -restTimerRemaining;
    restTimerRemaining = 0;
    if (overdueSeconds <= REST_ALARM_MAX_SECONDS) startRestAlarm();
    else { stopRestKeepAlive(); releaseWakeLock(); }
  }
}

function startRestTimer(seconds) {
  if (!seconds || seconds <= 0) return;
  stopRestAlarm(); // logging the next set is the dismissal
  startRestKeepAlive();
  restWarned = seconds <= REST_WARNING_SECONDS;
  restTimerRemaining = seconds;
  restTimerTotal = seconds;
  restTimerEndAt = Date.now() + seconds * 1000;
  requestWakeLock();
  if (restTimerIntervalId) clearInterval(restTimerIntervalId);
  // Only the dock updates each tick — never a full re-render, so typing in a field on the
  // page doesn't lose focus every second.
  restTimerIntervalId = setInterval(() => {
    resyncRestTimer();
    renderRestDock();
  }, 1000);
  renderRestDock();
}

// The rest timer lives in a dock pinned just above the bottom tabs rather than at the top of
// the workout, so it's in view wherever you've scrolled to — next to the set you just logged.
// It sits outside view-root, so re-renders don't touch it; this keeps it in sync instead.
let restTimerTotal = 0;

function renderRestDock() {
  const dock = document.getElementById("rest-dock");
  if (!dock) return;
  if (!(restTimerRemaining > 0)) { dock.hidden = true; return; }
  if (dock.hidden || !dock.firstChild) {
    dock.innerHTML = `
      <div class="rest-dock-bar"><div class="rest-dock-fill" id="rest-dock-fill"></div></div>
      <div class="rest-dock-row">
        <div><div class="rest-dock-label">Resting</div><div class="rest-dock-clock" id="rest-timer-clock"></div></div>
        <div class="rest-dock-actions">
          <button class="btn secondary" data-dock="add30">+30s</button>
          <button class="btn secondary" data-dock="skip">Skip</button>
        </div>
      </div>`;
    dock.hidden = false;
  }
  document.getElementById("rest-timer-clock").textContent = formatMMSS(restTimerRemaining);
  let upNext = document.getElementById("rest-up-next");
  if (!upNext) {
    upNext = document.createElement("div");
    upNext.id = "rest-up-next";
    upNext.className = "rest-up-next";
    dock.appendChild(upNext);
  }
  const nxt = sessionView && !sessionView.summary ? nextSetUp(state.days[sessionView.dateKey]) : null;
  upNext.textContent = nxt ? `Up next: ${nxt}` : "";
  upNext.hidden = !nxt;
  const pct = restTimerTotal ? Math.max(0, Math.min(1, restTimerRemaining / restTimerTotal)) : 0;
  document.getElementById("rest-dock-fill").style.width = `${pct * 100}%`;
}

function addRestTime(seconds) {
  if (!restTimerIntervalId) return;
  restTimerEndAt += seconds * 1000;
  restTimerTotal += seconds;
  resyncRestTimer();
  renderRestDock();
}

function skipRestTimer() {
  if (restTimerIntervalId) { clearInterval(restTimerIntervalId); restTimerIntervalId = null; }
  stopRestAlarm(); // also ends the keep-alive tone
  releaseWakeLock();
  restTimerRemaining = 0;
  renderRestDock();
}

// Hang/rest cues have to be heard over music and across the room, like the rest alarm.
function hangBeep(freq, duration) {
  beep(freq, duration, 0.6);
}

function startTimer() {
  if (timerPhase === null || timerPhase === "done") {
    timerCurrentSet = 1;
    timerCurrentRep = 1;
    timerPrepReturn = { phase: "work", remaining: timerConfig.work };
    timerPhase = "prep";
    timerRemaining = PREP_SECONDS;
    hangBeep(880, 150);
  } else if (timerPhase !== "prep" && timerIntervalId === null) {
    // resuming after a pause mid-session — give a fresh prep countdown to get back set up
    timerPrepReturn = { phase: timerPhase, remaining: timerRemaining };
    timerPhase = "prep";
    timerRemaining = PREP_SECONDS;
    hangBeep(880, 150);
  }
  timerPhaseEndAt = Date.now() + timerRemaining * 1000;
  requestWakeLock();
  if (timerIntervalId) clearInterval(timerIntervalId);
  timerIntervalId = setInterval(tickTimer, 1000);
  render();
}

function pauseTimer() {
  if (timerIntervalId) { clearInterval(timerIntervalId); timerIntervalId = null; }
  releaseWakeLock();
  render();
}

function resetTimer() {
  if (timerIntervalId) { clearInterval(timerIntervalId); timerIntervalId = null; }
  releaseWakeLock();
  timerContext = null;
  timerPhase = null;
  timerCurrentSet = 1;
  timerCurrentRep = 1;
  timerRemaining = 0;
  timerPrepReturn = null;
  render();
}

function finishTimer() {
  clearInterval(timerIntervalId);
  timerIntervalId = null;
  releaseWakeLock();
  timerPhase = "done";
  hangBeep(660, 150);
  setTimeout(() => hangBeep(660, 150), 200);
  setTimeout(() => hangBeep(880, 250), 400);
  // Record finger load for today so resistance/run days know to hold off suggesting more pulling work.
  const today = getOrCreateDay(formatDateKey(new Date()));
  today.hangboardSessions = (today.hangboardSessions || 0) + 1;
  if (timerContext && timerContext.kind === "fingerStep") {
    const d = state.days[timerContext.dateKey];
    if (d) blockDayProgress(d).fingerDone[timerContext.stepIdx] = true;
  }
  if (timerContext && timerContext.kind === "sessionFinger") {
    const d = state.days[timerContext.dateKey];
    if (d) hangSession(d).fingerDone[timerContext.stepIdx] = true;
  }
  // A cardio session's length feeds the day's calorie estimate when the workout timer wasn't used.
  if (timerContext && timerContext.kind === "cardio") {
    const d = state.days[timerContext.dateKey];
    if (d && d.workout.durationMinutes == null && !d.workout.startedAt) {
      d.workout.durationMinutes = Math.round((timerConfig.reps * timerConfig.work + (timerConfig.reps - 1) * timerConfig.rest) / 60);
    }
  }
  timerContext = null;
  saveState();
  if (currentTab === "climbing" || currentTab === "today") render();
}

// Cardio from a workout: every finished work interval counts a round on that day's row.
function timerWorkDone() {
  if (!timerContext || timerContext.kind !== "cardio") return;
  const d = state.days[timerContext.dateKey];
  const ex = d && d.workout.exercises[timerContext.exIdx];
  if (!ex || !ex.sets[0]) return;
  const row = ex.sets[0];
  row.reps = Math.min(Number(row.target) || Infinity, (Number(row.reps) || 0) + 1);
  d.workout.routinePinned = true;
  saveState();
  if (currentTab === "today") render();
}

// A workout's repeaters: each finished set ticks the next open row on that day's hangboard
// exercise, so stopping halfway still leaves an honest log.
function hangSetCompleted() {
  if (timerContext && timerContext.kind === "sessionRepeaters") {
    const d = state.days[timerContext.dateKey];
    if (!d) return;
    const hs = hangSession(d);
    const i = hs.sets.findIndex(r => !(Number(r) > 0));
    if (i !== -1) hs.sets[i] = timerConfig.reps;
    saveState();
    if (currentTab === "climbing") render();
    return;
  }
  if (!timerContext || timerContext.kind !== "repeaters") return;
  const d = state.days[timerContext.dateKey];
  const ex = d && d.workout.exercises[timerContext.exIdx];
  if (!ex) return;
  const row = ex.sets.find(st => !(Number(st.reps) > 0));
  if (row) row.reps = timerConfig.reps;
  d.workout.routinePinned = true;
  saveState();
  if (currentTab === "today") render();
}

// Runs the shared hangboard timer for a workout step, with the rest dock out of the way.
function startHangTimer(config, context) {
  if (restTimerIntervalId) skipRestTimer();
  if (timerIntervalId) { clearInterval(timerIntervalId); timerIntervalId = null; }
  timerConfig = { sets: config.sets || 1, reps: config.reps, work: config.work, rest: config.rest, restBetweenSets: config.restBetweenSets || 0 };
  timerPhase = null;
  timerContext = context;
  startTimer();
}

// The hang dock: the same bottom bar as rest, while the hangboard timer runs outside the Climb
// tab (which has its own big display). Patched in place each tick, never a full re-render.
function renderHangDock() {
  const dock = document.getElementById("hang-dock");
  if (!dock) return;
  const active = timerPhase && timerPhase !== "done" && currentTab !== "climbing";
  if (!active) { dock.hidden = true; dock.innerHTML = ""; return; }
  const cardio = timerContext && timerContext.kind === "cardio";
  const station = cardio && timerContext.stations ? timerContext.stations[(timerContext.offset + timerCurrentRep - 1) % timerContext.stations.length] : null;
  const label = timerPhase === "prep" ? "Get ready"
    : timerPhase === "work" ? (cardio ? (station || timerContext.workLabel || "Go") : "Hang")
    : timerPhase === "restBetweenSets" ? "Rest between sets"
    : cardio ? (timerContext.stations
        ? `Switch → ${timerContext.stations[(timerContext.offset + timerCurrentRep) % timerContext.stations.length]}`
        : (timerContext.restLabel || "Easy"))
    : "Rest";
  const what = cardio ? "Cardio" : timerContext && (timerContext.kind === "fingerStep" || timerContext.kind === "sessionFinger") ? "Finger warm-up" : "Hangboard";
  const progress = cardio
    ? `Round ${timerContext.offset + timerCurrentRep}/${timerContext.offset + timerConfig.reps}`
    : timerConfig.sets > 1
    ? `Set ${timerCurrentSet}/${timerConfig.sets} · hang ${timerCurrentRep}/${timerConfig.reps}`
    : `Hang ${timerCurrentRep}/${timerConfig.reps}`;
  dock.className = timerPhase === "work" ? "hang-work" : "";
  dock.innerHTML = `
    <div class="rest-dock-row">
      <div><div class="rest-dock-label">${what} · ${label}</div><div class="rest-dock-clock">${formatMMSS(timerRemaining)}</div><div class="rest-dock-label">${progress}</div></div>
      <div class="rest-dock-actions">
        ${timerIntervalId ? `<button class="btn secondary" data-hang="pause">Pause</button>` : `<button class="btn secondary" data-hang="resume">Resume</button>`}
        <button class="btn secondary" data-hang="skip">Skip</button>
        <button class="btn secondary" data-hang="stop">Stop</button>
      </div>
    </div>`;
  dock.hidden = false;
}

// Advances exactly one phase transition (prep->work, work->rest, etc). Returns false once
// finishTimer() has been called (timer is done), true if a new phase is now active.
function advanceTimerPhase() {
  if (timerPhase === "prep") {
    timerPhase = timerPrepReturn.phase;
    timerRemaining = timerPrepReturn.remaining;
    timerPrepReturn = null;
    hangBeep(880, 150);
  } else if (timerPhase === "work") {
    timerWorkDone();
    if (timerCurrentRep < timerConfig.reps) {
      timerPhase = "rest";
      timerRemaining = timerConfig.rest;
      hangBeep(440, 150);
    } else if (timerCurrentSet < timerConfig.sets) {
      hangSetCompleted();
      timerPhase = "restBetweenSets";
      timerRemaining = timerConfig.restBetweenSets;
      hangBeep(440, 150);
    } else {
      hangSetCompleted();
      finishTimer();
      return false;
    }
  } else if (timerPhase === "rest") {
    timerCurrentRep += 1;
    timerPhase = "work";
    timerRemaining = timerConfig.work;
    hangBeep(880, 150);
  } else if (timerPhase === "restBetweenSets") {
    timerCurrentSet += 1;
    timerCurrentRep = 1;
    timerPhase = "work";
    timerRemaining = timerConfig.work;
    hangBeep(880, 150);
  }
  timerPhaseEndAt += timerRemaining * 1000;
  return true;
}

// Skip: ends the current phase now and moves to the next one, exactly as if it had run out —
// same beep, and a skipped hang or work interval counts as done (logs the set or round). Works
// paused too; the timer stays paused on the new phase.
function skipTimerPhase() {
  if (!timerPhase || timerPhase === "done") return;
  if (!advanceTimerPhase()) { renderHangDock(); return; } // that was the last phase — finishTimer ran
  // advanceTimerPhase adds the new phase onto the old end time; the old phase ended early, so
  // the new one starts counting from now.
  timerPhaseEndAt = Date.now() + timerRemaining * 1000;
  if (currentTab === "climbing") render();
  else renderHangDock();
}

// Catches up timerPhase/timerRemaining to the real elapsed wall-clock time, fast-forwarding
// through any number of phases that finished while the interval was throttled/suspended
// (e.g. the app was backgrounded through an entire rest period).
function advanceTimerToNow() {
  let guard = 0;
  while (guard++ < 1000) {
    const remaining = Math.round((timerPhaseEndAt - Date.now()) / 1000);
    if (remaining > 0) {
      timerRemaining = remaining;
      return;
    }
    if (!advanceTimerPhase()) return;
  }
}

function tickTimer() {
  advanceTimerToNow();
  if (currentTab === "climbing") render();
  else renderHangDock();
}

// ---------- Hangboard session (Climb tab) ----------
//
// The hangboard on its own: finger warm-up, then 7:3 repeaters on the shared timer, logged on
// the day as day.hangboard. Optional — run it before a lift, on a rest day, whenever.

function hangSession(day) {
  return day.hangboard || (day.hangboard = { fingerDone: [], sets: [] });
}

function hangSessionWeek(dateKey) {
  return blockRoutines().length ? blockWeek(dateKey) : 1;
}

function hangSessionSetCount(dateKey) {
  return hangSessionWeek(dateKey) === BLOCK_DELOAD_WEEK ? 2 : HANGBOARD_SESSION_SETS;
}

function renderHangboardSessionCard(day) {
  const hs = hangSession(day);
  const total = hangSessionSetCount(viewDate);
  while (hs.sets.length < total) hs.sets.push("");
  const sets = hs.sets.slice(0, Math.max(total, hs.sets.filter(r => Number(r) > 0).length));
  const done = sets.filter(r => Number(r) > 0).length;
  const week = hangSessionWeek(viewDate);
  const note = week === BLOCK_DELOAD_WEEK ? BLOCK_HANGBOARD_NOTES.deload : week >= 4 ? BLOCK_HANGBOARD_NOTES.late : BLOCK_HANGBOARD_NOTES.early;
  const ctx = timerContext && timerContext.dateKey === viewDate ? timerContext.kind : null;
  const running = (ctx === "sessionFinger" || ctx === "sessionRepeaters") && timerPhase && timerPhase !== "done";
  const fingersDone = FINGER_WARMUP_STEPS.every((_, i) => hs.fingerDone[i]);
  const live = running ? `
    <div class="hang-live">
      <div class="hang-live-read"><span class="rest-dock-label">${ctx === "sessionFinger" ? "Finger warm-up" : "Repeaters"} · ${timerPhase === "prep" ? "Get ready" : timerPhase === "work" ? "Hang" : timerPhase === "restBetweenSets" ? "Rest between sets" : "Rest"}</span>
        <div class="rest-dock-clock">${formatMMSS(timerRemaining)}</div>
        <span class="rest-dock-label">${timerConfig.sets > 1 ? `Set ${timerCurrentSet}/${timerConfig.sets} · ` : ""}hang ${timerCurrentRep}/${timerConfig.reps}</span></div>
      <div class="rest-dock-actions">
        ${timerIntervalId ? `<button class="btn secondary" data-action="pauseTimer">Pause</button>` : `<button class="btn secondary" data-action="startTimer">Resume</button>`}
        <button class="btn secondary" data-action="skipTimerPhase">Skip</button>
        <button class="btn secondary" data-action="resetTimer">Stop</button>
      </div>
    </div>` : "";
  return `
    <div class="card">
      <h2>Hangboard session</h2>
      <div class="meal-item-macro" style="margin:6px 0 10px;">Optional, about 16 min — before a lift, on a rest day, whenever. ${blockRoutines().length ? `Week ${Math.min(week, BLOCK_WEEKS)} of the home block.` : ""} Logged on this day.</div>
      ${live}
      <div class="flow-section ${fingersDone ? "done" : ""}">
        <div class="flow-title">Finger warm-up <span class="flow-sub">${fingersDone ? "done ✓" : "about 5 min — first, every time"}</span></div>
        ${FINGER_WARMUP_STEPS.map((st, i) => `
          <div class="flow-step ${hs.fingerDone[i] ? "done" : ""}">
            <label class="check-row flow-check ${hs.fingerDone[i] ? "done" : ""}">
              <input type="checkbox" data-action="toggleSessionFinger" data-idx="${i}" ${hs.fingerDone[i] ? "checked" : ""}>
              <span>${st.label}${st.hang ? ` — ${st.hang.reps} × ${st.hang.work} s, ${st.hang.rest} s rest` : ""}</span>
            </label>
            ${st.hang && !hs.fingerDone[i] ? `<button class="btn secondary flow-go" data-action="startSessionFinger" data-idx="${i}" ${running ? "disabled" : ""}>▶ Start</button>` : ""}
          </div>`).join("")}
      </div>
      <div class="flow-section">
        <div class="flow-title">Repeaters <span class="flow-sub">${done}/${sets.length} sets · ${BLOCK_REPEATERS.reps} hangs, ${BLOCK_REPEATERS.work} s on / ${BLOCK_REPEATERS.rest} s off, ${formatRest(BLOCK_REPEATERS.restBetweenSets)} between sets</span></div>
        <div class="meal-item-macro acc-cue">${note}</div>
        ${done < sets.length
          ? `<button class="btn" data-action="startSessionRepeaters" style="width:100%; margin:8px 0;" ${running ? "disabled" : ""}>▶ Start ${done ? `the last ${sets.length - done} set${sets.length - done === 1 ? "" : "s"}` : `repeaters (${sets.length} sets)`}</button>`
          : `<div class="meal-item-macro" style="margin:8px 0; color:var(--accent);">All sets done ✓</div>`}
        ${sets.map((r, i) => `
          <div class="set-row-flex">
            <div class="set-num">${i + 1}</div>
            <div class="hang-set-label">${BLOCK_REPEATERS.reps} hangs</div>
            <button class="btn ${Number(r) > 0 ? "" : "secondary"}" data-action="toggleSessionSet" data-idx="${i}" style="min-width:66px; padding:8px 10px;">✓</button>
          </div>`).join("")}
        ${renderMediaRow("Hangboard Repeaters", "hangboard repeaters 7 3")}
      </div>
    </div>
  `;
}

function renderClimbing() {
  const day = getOrCreateDay(viewDate);
  const isIdle = timerPhase === null;
  const isDone = timerPhase === "done";
  const showConfig = isIdle;
  const totalSeconds = computeTotalSeconds(timerConfig);
  const showSetsFields = climbingMode === "presets";

  const modeSwitcher = showConfig ? `
    <div class="toggle-pill">
      <button data-action="setClimbingMode" data-mode="simple" class="${climbingMode === "simple" ? "active" : ""}">Simple Timer</button>
      <button data-action="setClimbingMode" data-mode="presets" class="${climbingMode === "presets" ? "active" : ""}">Preset Protocols</button>
    </div>
  ` : "";

  const presetCard = (p, source, i, deletable) => `
    <div class="meal-item">
      <div>
        <div class="meal-item-label">${p.name}</div>
        ${p.description ? `<div class="meal-item-macro">${p.description}</div>` : ""}
        <div class="meal-item-macro">${p.sets} sets × ${p.reps} reps · ${p.work}s work / ${p.rest}s rest</div>
      </div>
      <div class="row" style="gap:6px;">
        ${deletable ? `<button class="icon-btn" data-action="deleteCustomPreset" data-idx="${i}">✕</button>` : ""}
        <button class="btn secondary" data-action="selectPreset" data-source="${source}" data-idx="${i}">Load</button>
      </div>
    </div>
  `;

  const presetList = (showConfig && climbingMode === "presets") ? `
    <div style="margin-top:12px;">
      ${HANGBOARD_PRESETS.map((p, i) => presetCard(p, "builtin", i, false)).join("")}
      ${state.customPresets.length ? `
        <div class="meal-item-macro" style="margin:10px 0 2px; text-transform:uppercase; letter-spacing:0.4px;">Your protocols</div>
        ${state.customPresets.map((p, i) => presetCard(p, "custom", i, true)).join("")}
      ` : ""}
    </div>
  ` : "";

  const savePresetForm = showConfig ? `
    <div style="margin-top:10px;">
      <button class="btn secondary" data-action="toggleSavePreset" style="width:100%;">${savePresetOpen ? "Cancel" : "+ Save current settings as preset"}</button>
      ${savePresetOpen ? `
        <div class="sheet-backdrop" data-action="toggleSavePreset"></div>
        <div class="quick-add-form sheet-panel">
          <div class="field"><label>Preset name</label><input type="text" id="save-preset-name" placeholder="e.g. My Repeaters"></div>
          <button class="btn" data-action="submitSavePreset" style="width:100%;">Save preset</button>
        </div>
      ` : ""}
    </div>
  ` : "";

  const sliderRow = (label, field, min, max, step, value, unit) => `
    <div class="field">
      <label>${label}: <span id="timer-val-${field}">${value}</span>${unit || ""}</label>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-action="setTimerField" data-field="${field}">
    </div>
  `;

  const configPanel = showConfig ? `
    <div style="margin-top:14px;">
      ${showSetsFields ? sliderRow("Sets", "sets", 1, 10, 1, timerConfig.sets, "") : ""}
      ${sliderRow("Reps", "reps", 1, 30, 1, timerConfig.reps, "")}
      ${sliderRow("Work time", "work", 1, 60, 1, timerConfig.work, "s")}
      ${sliderRow("Rest time", "rest", 0, 60, 1, timerConfig.rest, "s")}
      ${showSetsFields ? sliderRow("Rest between sets", "restBetweenSets", 0, 300, 5, timerConfig.restBetweenSets, "s") : ""}
    </div>
  ` : "";

  const phaseLabel = { prep: "Get Ready", work: "Work", rest: "Rest", restBetweenSets: "Rest (between sets)", done: "Done!" }[timerPhase] || "Ready";
  const displayTime = isIdle ? formatMMSS(totalSeconds) : isDone ? "Done!" : formatMMSS(timerRemaining);
  const phaseClass = timerPhase === "work" ? "work" : (timerPhase === "rest" || timerPhase === "restBetweenSets" || timerPhase === "prep") ? "rest" : timerPhase === "done" ? "done" : "";

  const fingerDaysSince = daysSinceFingerLoad();
  const fingerRecoveryNote = fingerDaysSince === Infinity
    ? "No finger sessions logged yet."
    : `Last finger session: ${fingerDaysSince} day${fingerDaysSince === 1 ? "" : "s"} ago.`;

  const climbTabs = [["session", "Session"], ["timer", "Timer"], ["progress", "Progress"]];
  const climbSeg = `<div class="seg">${climbTabs.map(([id, label]) => `<button class="${climbPage === id ? "active" : ""}" data-action="climbPage" data-page="${id}">${label}</button>`).join("")}</div>`;
  if (climbPage === "session") return climbSeg + renderHangboardSessionCard(day) + `<div class="meal-item-macro" style="margin:0 4px;">${fingerRecoveryNote}</div>`;
  if (climbPage === "progress") return climbSeg + renderWeeklyReportCard() + renderGradePyramid() + renderClimbingProgressChart();
  return climbSeg + `
    <div class="card">
      <h2>Hangboard timer</h2>
      <div class="meal-item-macro" style="margin-bottom:10px;">${fingerRecoveryNote}</div>
      ${modeSwitcher}
      ${presetList}
      ${configPanel}
      ${savePresetForm}
      <div class="timer-display ${phaseClass}">
        <div class="timer-phase">${isIdle ? "Total time" : phaseLabel}</div>
        <div class="timer-clock" id="timer-clock">${displayTime}</div>
        ${!isIdle && !isDone ? `<div class="timer-progress">Set ${timerCurrentSet} of ${timerConfig.sets} · Rep ${timerCurrentRep} of ${timerConfig.reps}</div>` : ""}
      </div>
      <div class="row" style="margin-top:14px; gap:8px;">
        ${isIdle || isDone
          ? `<button class="btn" data-action="startTimer" style="width:100%;">Start</button>`
          : timerIntervalId
            ? `<button class="btn secondary" data-action="pauseTimer" style="flex:1;">Pause</button><button class="btn secondary" data-action="skipTimerPhase" style="flex:1;">Skip</button><button class="btn secondary" data-action="resetTimer" style="flex:1;">Reset</button>`
            : `<button class="btn" data-action="startTimer" style="flex:1;">Resume</button><button class="btn secondary" data-action="skipTimerPhase" style="flex:1;">Skip</button><button class="btn secondary" data-action="resetTimer" style="flex:1;">Reset</button>`}
      </div>
    </div>
    ${renderMaxHangTestCard(day)}
  `;
}

// ---------- action dispatcher ----------

document.getElementById("bottom-nav").addEventListener("click", e => {
  const btn = e.target.closest(".nav-btn");
  if (!btn) return;
  currentTab = btn.dataset.tab;
  render();
});

document.getElementById("nav-start").addEventListener("click", () => {
  startSessionOn(formatDateKey(new Date()));
});

document.getElementById("settings-btn").addEventListener("click", () => {
  if (currentTab !== "settings") tabBeforeSettings = currentTab;
  currentTab = "settings";
  render();
});

// Backgrounding the tab/app pauses setInterval entirely (no ticks fire at all), so any
// running timer needs an explicit catch-up the moment the app is foregrounded again —
// otherwise it just looks frozen until the next tick happens to land.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  ensureAudio(false); // coming back from the music app is exactly when it's been interrupted
  let needsRender = false;
  if (restTimerIntervalId) { resyncRestTimer(); needsRender = true; }
  if (stretchTimerIntervalId) { resyncStretchTimer(); needsRender = true; }
  if (coreStopwatchIntervalId) { resyncCoreStopwatch(); needsRender = true; }
  if (timerIntervalId) { advanceTimerToNow(); needsRender = true; }
  if (workoutTimerIntervalId) needsRender = true;
  if (sessionView && !sessionView.summary && currentTab === "today") needsRender = true; // re-takes the screen lock iOS dropped while hidden
  if (needsRender) render();
});

// Any tap anywhere keeps the audio context unlocked for the rest alarm (see unlockAudio).
document.addEventListener("click", unlockAudio, true);

document.getElementById("hang-dock").addEventListener("click", e => {
  const btn = e.target.closest("[data-hang]");
  if (!btn) return;
  if (btn.dataset.hang === "pause") pauseTimer();
  else if (btn.dataset.hang === "resume") startTimer();
  else if (btn.dataset.hang === "skip") skipTimerPhase();
  else resetTimer();
});

document.getElementById("rest-dock").addEventListener("click", e => {
  const btn = e.target.closest("[data-dock]");
  if (!btn) return;
  if (btn.dataset.dock === "add30") addRestTime(30);
  else skipRestTimer();
});
document.addEventListener("touchend", unlockAudio, true);

// Workout mode: swipe left / right between pages. Only a clearly sideways swipe that didn't
// start on a field or button counts, so scrolling and typing are never hijacked.
(() => {
  let sx = 0, sy = 0, st = 0, ok = false;
  const root = document.getElementById("view-root");
  root.addEventListener("touchstart", e => {
    ok = !!(sessionView && !sessionView.summary && e.touches.length === 1 && !e.target.closest("input, textarea, select, button, a, label, .session-pills"));
    if (!ok) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
  }, { passive: true });
  root.addEventListener("touchend", e => {
    if (!ok || !sessionView) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - st > 700) return;
    const pages = sessionPages(state.days[sessionView.dateKey]);
    const next = (sessionView.page || 0) + (dx < 0 ? 1 : -1);
    if (next < 0 || next >= pages.length) return;
    sessionView.page = next;
    saveSessionView();
    swapExerciseIndex = null;
    render(); window.scrollTo(0, 0);
  }, { passive: true });
})();

// On #app, not #view-root, so the session's Back / Next in the bottom bar goes through it too.
document.getElementById("app").addEventListener("click", e => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const action = el.dataset.action;
  const day = getOrCreateDay(viewDate);

  if (action === "testRestAlarm") {
    startRestAlarm();
    setTimeout(() => {
      const status = document.getElementById("audio-status");
      if (status) status.textContent = audioReady() ? "Sound: ready ✓" : "Sound: blocked — check the volume and silent switch, then tap Test again.";
    }, 300);
    return;
  }
  if (action === "climbPage") { climbPage = el.dataset.page; render(); window.scrollTo(0, 0); return; }
  if (action === "settingsPage") { settingsPage = el.dataset.page || null; render(); window.scrollTo(0, 0); return; }
  if (action === "backFromSettings") {
    settingsPage = null;
    currentTab = tabBeforeSettings;
    render(); return;
  }
  if (action === "toggleCardCollapse") {
    const cardId = el.dataset.card;
    state.collapsedCards[cardId] = !state.collapsedCards[cardId];
    saveState(); render(); return;
  }
  if (action === "navDay") {
    viewDate = addDays(viewDate, Number(el.dataset.delta));
    mealTabIndex = 0;
    quickAddOpen = false;
    editDefaultsOpen = false;
    render(); return;
  }
  if (action === "pickDay" || action === "navWeek") {
    viewDate = action === "pickDay" ? el.dataset.date : addDays(viewDate, Number(el.dataset.delta));
    mealTabIndex = 0;
    quickAddOpen = false;
    editDefaultsOpen = false;
    render(); return;
  }
  if (action === "startSession") { startSessionOn(viewDate); return; }
  if (action === "startCardioSession") {
    const r = state.routines.find(x => x.id === el.dataset.routine);
    if (!r) return;
    if (dayHasLoggedSets(day) && !confirm(`Switch today to ${r.name}? The sets logged so far today are cleared.`)) return;
    day.workout.type = "resistance";
    const keep = day.workout.exercises.filter(e => e.quickAdd || e.extra);
    setDayRoutine(day, r, viewDate);
    day.workout.exercises.push(...keep);
    day.workout.routinePinned = true;
    startSessionOn(viewDate); return;
  }
  if (action === "actOpen") { activityDraft = { ...blankActivity(), dateKey: viewDate, index: null }; render(); return; }
  if (action === "actEdit") {
    const a = (day.activities || [])[Number(el.dataset.i)];
    if (!a) return;
    activityDraft = { ...JSON.parse(JSON.stringify(a)), run: { miles: "", minutes: "", ...(a.run || {}) }, exercises: (a.exercises || []).map(x => ({ ...x })), dateKey: viewDate, index: Number(el.dataset.i) };
    render(); return;
  }
  if (action === "actDelete") {
    const i = Number(el.dataset.i);
    const a = (day.activities || [])[i];
    if (!a || !confirm(`Delete "${a.name}"?`)) return;
    day.activities.splice(i, 1);
    saveState(); render(); return;
  }
  if (action === "actRepeat") {
    const src = (state.days[el.dataset.date].activities || []).find(a => a.name === el.dataset.name);
    if (!src) return;
    activityDraft = { ...JSON.parse(JSON.stringify(src)), run: { miles: "", minutes: "", ...(src.run || {}) }, dateKey: viewDate, index: null };
    render(); return;
  }
  if (action === "actEffort") { if (activityDraft) activityDraft.effort = el.dataset.effort; render(); return; }
  if (action === "actExUnit") { if (activityDraft) activityDraft.exercises[Number(el.dataset.i)].unit = el.dataset.unit; render(); return; }
  if (action === "actAddEx") { if (activityDraft) activityDraft.exercises.push({ name: "", sets: "", value: "", unit: "reps" }); render(); return; }
  if (action === "actRemoveEx") { if (activityDraft) activityDraft.exercises.splice(Number(el.dataset.i), 1); render(); return; }
  if (action === "actCancel") { activityDraft = null; render(); return; }
  if (action === "actSave") {
    if (!activityDraft) return;
    const d = state.days[activityDraft.dateKey] || getOrCreateDay(activityDraft.dateKey);
    d.activities = d.activities || [];
    const clean = cleanActivity(activityDraft);
    if (activityDraft.index == null) d.activities.push(clean); else d.activities[activityDraft.index] = clean;
    activityDraft = null;
    saveState(); render(); return;
  }
  if (action === "libraryPart") { libraryPart = el.dataset.part; libraryLimit = 50; render(); return; }
  if (action === "toggleLibraryItem") { libraryOpen = libraryOpen === el.dataset.id ? null : el.dataset.id; render(); return; }
  if (action === "libraryMore") { libraryLimit += 50; render(); return; }
  if (action === "libraryAddToday") {
    const e = libraryData && libraryData.exercises.find(x => x.id === el.dataset.id);
    if (!e) return;
    const key = formatDateKey(new Date());
    const d = getOrCreateDay(key);
    // On a rest day it's just this exercise — the program's next session isn't laid out with it.
    if (!d.workout.type || d.workout.type === "rest") { d.workout.type = "resistance"; d.workout.exercises = []; }
    if (!d.workout.exercises.some(x => x.name === e.n)) {
      d.workout.exercises.push({ name: e.n, barbell: e.eq === "barbell", sets: [{ weight: "", reps: "" }, { weight: "", reps: "" }, { weight: "", reps: "" }], quickAdd: true, muscle: LIBRARY_TARGET_GROUP[e.t] || null });
      d.workout.routinePinned = true;
    }
    saveState(); render(); return;
  }
  if (action === "toggleProgressGoal") { progressGoalOpen = !progressGoalOpen; render(); return; }
  if (action === "openLift") {
    currentTab = "workouts"; workoutsPage = "lifts"; liftOpen = el.dataset.name; liftFilter = "";
    render(); window.scrollTo(0, 0); return;
  }
  if (action === "workoutsPage") { workoutsPage = el.dataset.page; render(); window.scrollTo(0, 0); return; }
  if (action === "toggleProgramSession") { programOpen = programOpen === el.dataset.id ? null : el.dataset.id; render(); return; }
  if (action === "toggleLift") { liftOpen = liftOpen === el.dataset.name ? null : el.dataset.name; render(); return; }
  if (action === "historyMore") { historyLimit += 30; render(); return; }
  if (action === "openDay") {
    viewDate = el.dataset.date; currentTab = "today";
    render(); window.scrollTo(0, 0); return;
  }
  if (action === "setGym") {
    if (state.activeGymId === el.dataset.gym) return;
    state.activeGymId = el.dataset.gym;
    relayDayForGym(day);
    saveState(); render(); return;
  }
  if (action === "toggleBlockSwap") {
    const i = Number(el.dataset.ex);
    swapExerciseIndex = swapExerciseIndex === i ? null : i;
    render(); return;
  }
  if (action === "blockSwapTo") {
    const i = Number(el.dataset.ex);
    const ex = day.workout.exercises[i];
    const routine = routineForDay(day);
    const cfg = blockConfig(routine, el.dataset.name);
    if (!ex || !cfg) return;
    if (loggedSets(ex).length && !confirm(`Swap to ${el.dataset.name}? The ${loggedSets(ex).length} set(s) logged on ${ex.name} today are cleared.`)) return;
    day.workout.exercises[i] = { name: cfg.name, barbell: cfg.kind === "barbell", sets: blockRows(blockPrescription(cfg, viewDate)) };
    day.workout.routinePinned = true;
    swapExerciseIndex = null;
    saveState(); render(); return;
  }
  if (action === "sessionPage") {
    const n = Number(el.dataset.page);
    if (!sessionView || !(n >= 0)) return;
    sessionView.page = n;
    saveSessionView();
    swapExerciseIndex = null;
    render(); window.scrollTo(0, 0); return;
  }
  if (action === "sessionMinimize") { closeSession(); render(); window.scrollTo(0, 0); return; }
  if (action === "sessionFinish") {
    const d = state.days[sessionView.dateKey];
    if (!dayHasLoggedSets(d) && !confirm("Finish without logging any sets?")) return;
    finishSession(d); render(); window.scrollTo(0, 0); return;
  }
  if (action === "sessionDone") { closeSession(); render(); window.scrollTo(0, 0); return; }
  if (action === "sessionReopen") { sessionView = { dateKey: sessionView.dateKey, page: 0 }; saveSessionView(); render(); return; }
  if (action === "stepWeight") {
    const ex = day.workout.exercises[Number(el.dataset.ex)];
    const sIdx = Number(el.dataset.set);
    const st = ex && ex.sets[sIdx];
    if (!st) return;
    const step = Number(el.dataset.step) || 5;
    const cur = Number(toDisplayWeight(st.weight)) || 0;
    const next = Math.max(0, Math.round((cur + step * Number(el.dataset.dir)) / step) * step);
    st.weight = toStorageWeight(next);
    delete st.prescribed;
    fillWeightDown(ex, sIdx);
    day.workout.routinePinned = true;
    saveState(); render(); return;
  }
  if (action === "jumpToday") {
    viewDate = formatDateKey(new Date());
    mealTabIndex = 0;
    quickAddOpen = false;
    editDefaultsOpen = false;
    render(); return;
  }
  if (action === "setMealTab") {
    mealTabIndex = Number(el.dataset.idx);
    quickAddOpen = false;
    editDefaultsOpen = false;
    render(); return;
  }
  if (action === "closeDay") {
    day.completed = true;
    saveState();
    viewDate = addDays(viewDate, 1);
    render(); return;
  }
  if (action === "reopenDay") {
    day.completed = false;
    saveState(); render(); return;
  }
  if (action === "clearDay") {
    if (!confirm(`Clear all of ${niceDate(viewDate)}'s data? This can't be undone.`)) return;
    delete state.days[viewDate];
    saveState(); render(); return;
  }
  if (action === "mealQty") {
    const mealName = el.dataset.meal;
    const meal = day.meals[mealName];
    const id = el.dataset.item;
    const isTemplateItem = id in (state.mealTemplates[mealName] || {});
    const prevQty = meal[id] || 0;
    const next = prevQty + Number(el.dataset.delta);
    if (next <= 0) {
      if (isTemplateItem) meal[id] = 0;
      else {
        delete meal[id];
        recordUndo(`${itemDef(id).label} removed`, () => { meal[id] = prevQty; });
      }
    } else meal[id] = next;
    saveState(); render(); return;
  }
  if (action === "mealLogPlanned") {
    const mealName = el.dataset.meal;
    day.meals[mealName] = { ...day.meals[mealName], ...state.mealTemplates[mealName] };
    saveState(); render(); return;
  }
  if (action === "toggleQuickAdd") {
    quickAddOpen = !quickAddOpen;
    render(); return;
  }
  if (action === "undoLastDelete") { undoLastDelete(); return; }
  if (action === "markDeload") {
    startDeloadWeek();
    saveState(); render(); return; // render's resync re-prescribes today's untouched lifts
  }
  if (action === "endDeloadWeek") {
    if (!confirm("End the deload week now? Today goes back to your normal weights.")) return;
    endDeloadWeek();
    saveState(); render(); return;
  }
  if (action === "setTheme") {
    state.theme = el.dataset.theme;
    document.documentElement.setAttribute("data-theme", state.theme);
    saveState(); render(); return;
  }
  if (action === "toggleFoodPicker") {
    foodPickerOpen = !foodPickerOpen;
    render(); return;
  }
  if (action === "toggleFavoriteItem") {
    const id = el.dataset.id;
    if (!state.favoriteItems) state.favoriteItems = {};
    if (state.favoriteItems[id]) delete state.favoriteItems[id];
    else state.favoriteItems[id] = true;
    saveState(); render(); return;
  }
  if (action === "mealAddItem") {
    const id = el.dataset.id;
    day.meals[el.dataset.meal][id] = 1;
    bumpItemUsage(id);
    saveState(); render(); return;
  }
  if (action === "toggleEditDefaults") {
    editDefaultsOpen = !editDefaultsOpen;
    render(); return;
  }
  if (action === "templateQty") {
    const mealName = el.dataset.meal;
    const id = el.dataset.item;
    const template = state.mealTemplates[mealName];
    const next = (template[id] || 0) + Number(el.dataset.delta);
    if (next <= 0) delete template[id]; else template[id] = next;
    saveState(); render(); return;
  }
  if (action === "addTemplateItem") {
    const mealName = el.dataset.meal;
    const select = document.getElementById("template-add-" + mealName);
    const id = select.value;
    if (id) { state.mealTemplates[mealName][id] = 1; bumpItemUsage(id); saveState(); render(); }
    return;
  }
  if (action === "setClimbingMode") {
    climbingMode = el.dataset.mode;
    if (climbingMode === "simple") timerConfig.sets = 1;
    render(); return;
  }
  if (action === "selectPreset") {
    const list = el.dataset.source === "custom" ? state.customPresets : HANGBOARD_PRESETS;
    const p = list[Number(el.dataset.idx)];
    timerConfig = { sets: p.sets, reps: p.reps, work: p.work, rest: p.rest, restBetweenSets: p.restBetweenSets };
    render(); return;
  }
  if (action === "toggleSavePreset") {
    savePresetOpen = !savePresetOpen;
    render(); return;
  }
  if (action === "submitSavePreset") {
    const name = document.getElementById("save-preset-name").value.trim();
    if (!name) return;
    state.customPresets.push({ name, sets: timerConfig.sets, reps: timerConfig.reps, work: timerConfig.work, rest: timerConfig.rest, restBetweenSets: timerConfig.restBetweenSets });
    savePresetOpen = false;
    saveState(); render(); return;
  }
  if (action === "deleteCustomPreset") {
    state.customPresets.splice(Number(el.dataset.idx), 1);
    saveState(); render(); return;
  }
  if (action === "startTimer") { startTimer(); return; }
  if (action === "pauseTimer") { pauseTimer(); return; }
  if (action === "skipTimerPhase") { skipTimerPhase(); return; }
  if (action === "resetTimer") { resetTimer(); return; }
  if (action === "skipRestTimer") { skipRestTimer(); return; }
  if (action === "startWorkoutTimer") {
    if (day.workout.durationMinutes != null && !confirm("Start a new workout timer? This replaces the previous session's tracked time.")) return;
    if (workoutTimerIntervalId) { clearInterval(workoutTimerIntervalId); workoutTimerIntervalId = null; }
    day.workout.startedAt = Date.now();
    day.workout.durationMinutes = null;
    saveState(); render(); return;
  }
  if (action === "endWorkoutTimer") {
    if (workoutTimerIntervalId) { clearInterval(workoutTimerIntervalId); workoutTimerIntervalId = null; }
    if (day.workout.startedAt) {
      let minutes = (Date.now() - day.workout.startedAt) / 60000;
      if (minutes > WORKOUT_TIMER_SANITY_MINUTES) {
        const answer = prompt(`The timer ran ${Math.round(minutes)} min — probably left running. How many minutes did you actually train? (Cancel keeps ${Math.round(minutes)}.)`, "75");
        const fixed = Number(answer);
        if (answer !== null && fixed > 0) minutes = fixed;
      }
      day.workout.durationMinutes = Math.round(minutes * 10) / 10;
      day.workout.startedAt = null;
      if (day.workout.type === "boulder") day.workout.boulder.minutes = Math.round(minutes);
    }
    saveState(); render(); return;
  }
  if (action === "setWeightUnit") {
    state.weightUnit = el.dataset.unit;
    saveState(); render(); return;
  }
  if (action === "addRoutine") {
    const input = document.getElementById("new-routine-name");
    const name = input.value.trim();
    if (!name) return;
    state.routines.push({
      id: "routine_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      name,
      active: true,
      exercises: [],
      setTarget: { ...SET_TARGET },
      repTarget: { ...REP_TARGET },
      weightStepKg: WEIGHT_STEP_KG,
    });
    saveState(); render(); return;
  }
  if (action === "addStrongLiftsPreset") {
    if (!confirm("Add StrongLifts A and B and make them your active routines?\n\nYour other routines stay saved but stop coming up on resistance days — flip them back to Active any time.")) return;
    state.routines.forEach(r => { r.active = false; });
    state.routines.push(strongLiftsRoutine("A"), strongLiftsRoutine("B"));
    if (!state.routines.some(isAccessoryDay)) state.routines.push(accessoryDayRoutine());
    // Start the rotation on A, wherever the old routines happened to leave the index.
    state.nextRoutineIndex = 0;
    saveState(); render(); return;
  }
  if (action === "setStrongLiftsSchedule") {
    for (const dow of STRONGLIFTS_SCHEDULE_DAYS) state.weeklySchedule[dow] = "resistance";
    saveState(); render(); return;
  }
  if (action === "toggleRoutineActive") {
    const routine = state.routines.find(r => r.id === el.dataset.routine);
    if (routine.active && !isAccessoryDay(routine) && routinePool().filter(r => r.active).length <= 1) return;
    routine.active = !routine.active;
    saveState(); render(); return;
  }
  if (action === "deleteRoutine") {
    if (state.routines.length <= 1) return;
    state.routines = state.routines.filter(r => r.id !== el.dataset.routine);
    if (state.nextRoutineIndex >= state.routines.length) state.nextRoutineIndex = 0;
    saveState(); render(); return;
  }
  if (action === "addRoutineExercise") {
    const routine = state.routines.find(r => r.id === el.dataset.routine);
    const input = document.getElementById("new-exercise-" + el.dataset.routine);
    const barbellBox = document.getElementById("new-exercise-barbell-" + el.dataset.routine);
    const name = input.value.trim();
    if (!name) return;
    const entry = { name, barbell: !!(barbellBox && barbellBox.checked) };
    // On a program or accessory day, a new exercise behaves like the other accessories:
    // pre-filled from last time, one tap per set, outside the program's progression.
    if (isStrongLifts(routine) || isAccessoryDay(routine)) entry.accessory = { sets: 3, reps: 10 };
    if (isBlock(routine)) Object.assign(entry, { kind: entry.barbell ? "barbell" : "dumbbell", sets: 3, reps: [8, 12], rest: 90, start: null, increment: 5 });
    routine.exercises.push(entry);
    saveState(); render(); return;
  }
  if (action === "removeRoutineExercise") {
    const routine = state.routines.find(r => r.id === el.dataset.routine);
    routine.exercises.splice(Number(el.dataset.idx), 1);
    saveState(); render(); return;
  }
  if (action === "moveRoutineExercise") {
    const routine = state.routines.find(r => r.id === el.dataset.routine);
    const idx = Number(el.dataset.idx);
    const newIdx = idx + Number(el.dataset.dir);
    if (newIdx < 0 || newIdx >= routine.exercises.length) return;
    [routine.exercises[idx], routine.exercises[newIdx]] = [routine.exercises[newIdx], routine.exercises[idx]];
    saveState(); render(); return;
  }
  if (action === "submitQuickAdd") {
    const mealName = el.dataset.meal;
    const name = document.getElementById("quickadd-name").value.trim();
    const cal = Number(document.getElementById("quickadd-cal").value) || 0;
    const protein = Number(document.getElementById("quickadd-protein").value) || 0;
    const carbs = Number(document.getElementById("quickadd-carbs").value) || 0;
    const fat = Number(document.getElementById("quickadd-fat").value) || 0;
    if (!name) return;
    const id = "custom_food_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
    state.customItems[id] = { label: name, cal, protein, carbs, fat };
    day.meals[mealName][id] = 1;
    bumpItemUsage(id);
    quickAddOpen = false;
    saveState(); render(); return;
  }
  if (action === "waterAdd") {
    day.water.oz = Math.max(0, (day.water.oz || 0) + Number(el.dataset.oz));
    saveState(); render(); return;
  }
  if (action === "waterAddMl") {
    day.water.oz = Math.max(0, Math.round(((day.water.oz || 0) + Number(el.dataset.ml) / ML_PER_OZ) * 10) / 10);
    saveState(); render(); return;
  }
  if (action === "setWaterEntryUnit") {
    waterEntryUnit = el.dataset.unit;
    render(); return;
  }
  if (action === "setWorkoutType") {
    const type = el.dataset.type;
    day.workout.type = type;
    if (type === "resistance" && day.workout.exercises.length === 0) {
      populateResistanceExercises(day, viewDate);
    }
    if (type === "run" && (!day.workout.core || day.workout.core.length === 0)) {
      day.workout.core = CORE_EXERCISES.map(ce => ({ name: ce.name, type: ce.type, sets: [] }));
    }
    saveState(); render(); return;
  }
  // Picking A or B by hand: re-lays the day with that workout and pins it, so the automatic
  // rotation leaves it alone. Asks first if anything's already logged, since it starts over.
  if (action === "slPickRoutine") {
    const routine = state.routines.find(r => r.id === el.dataset.routine);
    if (!routine || routine.id === day.workout.routineId) return;
    if (dayHasLoggedSets(day) && !confirm(`Switch to ${routine.name}? The sets logged so far on this day will be cleared.`)) return;
    const quickAdds = day.workout.exercises.filter(e => e.quickAdd || e.extra);
    setDayRoutine(day, routine, viewDate);
    day.workout.exercises.push(...quickAdds);
    day.workout.routinePinned = true;
    saveState(); render(); return;
  }
  if (action === "toggleExtraPanel") {
    extraPanelOpen = !extraPanelOpen;
    render(); return;
  }
  if (action === "addExtra" || action === "addAllExtras" || action === "addExtrasMinutes") {
    const open = extraSuggestions(day, viewDate).filter(p => !p.done);
    const names = action === "addExtra" ? [el.dataset.name]
      : (action === "addExtrasMinutes" ? extrasWithin(open, Number(el.dataset.min)) : open).map(p => p.name);
    for (const name of names) {
      const cfg = extraConfig(name);
      if (cfg) day.workout.exercises.push({ name, barbell: false, sets: slAccessoryRows(cfg, viewDate), extra: true });
    }
    day.workout.routinePinned = true;
    saveState(); render(); return;
  }
  if (action === "removeExtra") {
    const exIdx = Number(el.dataset.ex);
    const removed = day.workout.exercises[exIdx];
    if (loggedSets(removed).length && !confirm(`Remove ${removed.name}? Its logged sets go too.`)) return;
    day.workout.exercises.splice(exIdx, 1);
    recordUndo(`${removed.name} removed`, () => { day.workout.exercises.splice(exIdx, 0, removed); });
    saveState(); render(); return;
  }
  // Block sets: ✓ fills the target reps (or clears a mis-tap) and starts the rest — after the
  // whole pair for a superset.
  if (action === "blockLogSet") {
    const exIdx = Number(el.dataset.ex);
    const ex = day.workout.exercises[exIdx];
    const cfg = blockConfig(routineForDay(day), ex.name);
    if (!cfg) return;
    const set = ex.sets[Number(el.dataset.set)];
    const wasDone = Number(set.reps) > 0;
    set.reps = wasDone ? "" : (Number(set.target) || (cfg.kind === "hangboard" ? BLOCK_REPEATERS.reps : isCardioKind(cfg.kind) ? cfg.rounds : cfg.reps[1]));
    if (!wasDone) setLoggedFeedback(`${el.dataset.ex}-${el.dataset.set}`);
    day.workout.routinePinned = true;
    saveState();
    if (!wasDone) startRestTimer(blockRestAfter(day, exIdx, cfg));
    render(); return;
  }
  if (action === "goHangboardSession") {
    currentTab = "climbing";
    window.scrollTo(0, 0);
    render(); return;
  }
  if (action === "startSessionFinger") {
    const idx = Number(el.dataset.idx);
    const step = FINGER_WARMUP_STEPS[idx];
    if (!step || !step.hang) return;
    startHangTimer({ sets: 1, reps: step.hang.reps, work: step.hang.work, rest: step.hang.rest }, { kind: "sessionFinger", dateKey: viewDate, stepIdx: idx });
    return;
  }
  if (action === "startSessionRepeaters") {
    const hs = hangSession(day);
    const total = hangSessionSetCount(viewDate);
    while (hs.sets.length < total) hs.sets.push("");
    const remaining = hs.sets.filter(r => !(Number(r) > 0)).length;
    if (!remaining) return;
    if (!FINGER_WARMUP_STEPS.every((_, i) => hs.fingerDone[i]) && !hs.sets.some(r => Number(r) > 0) && !confirm("Finger warm-up isn't ticked off yet. Start the repeaters anyway?")) return;
    startHangTimer({ sets: remaining, ...BLOCK_REPEATERS }, { kind: "sessionRepeaters", dateKey: viewDate });
    return;
  }
  if (action === "toggleSessionSet") {
    const hs = hangSession(day);
    const i = Number(el.dataset.idx);
    hs.sets[i] = Number(hs.sets[i]) > 0 ? "" : BLOCK_REPEATERS.reps;
    saveState(); render(); return;
  }
  if (action === "startFingerStep") {
    const idx = Number(el.dataset.idx);
    const step = FINGER_WARMUP_STEPS[idx];
    if (!step || !step.hang) return;
    day.workout.routinePinned = true;
    startHangTimer({ sets: 1, reps: step.hang.reps, work: step.hang.work, rest: step.hang.rest }, { kind: "fingerStep", dateKey: viewDate, stepIdx: idx });
    return;
  }
  if (action === "startCardio") {
    const exIdx = Number(el.dataset.ex);
    const ex = day.workout.exercises[exIdx];
    const cfg = blockConfig(routineForDay(day), ex.name);
    if (!cfg || !ex.sets[0]) return;
    const done = Number(ex.sets[0].reps) || 0;
    const remaining = cfg.rounds - done;
    if (remaining <= 0) return;
    day.workout.routinePinned = true;
    startHangTimer({ sets: 1, reps: remaining, work: cfg.work, rest: cfg.rest },
      { kind: "cardio", dateKey: viewDate, exIdx, offset: done, stations: cfg.stations || null, workLabel: cfg.workLabel, restLabel: cfg.restLabel });
    return;
  }
  if (action === "startRepeaters") {
    const exIdx = Number(el.dataset.ex);
    const ex = day.workout.exercises[exIdx];
    const remaining = ex.sets.filter(st => !(Number(st.reps) > 0)).length;
    if (!remaining) return;
    if (!fingerWarmupComplete(day) && !loggedSets(ex).length && !confirm("Finger warm-up isn't ticked off yet. Start the repeaters anyway?")) return;
    day.workout.routinePinned = true;
    startHangTimer({ sets: remaining, ...BLOCK_REPEATERS }, { kind: "repeaters", dateKey: viewDate, exIdx });
    return;
  }
  if (action === "toggleMedia") {
    const name = el.dataset.name;
    if (mediaOpen.has(name)) mediaOpen.delete(name); else mediaOpen.add(name);
    render(); return;
  }
  if (action === "switchProgram") {
    const kind = el.dataset.kind;
    const msg = kind === "block"
      ? "Switch to the 6-week home block? StrongLifts and Accessory Day stay saved — switch back any time."
      : "Switch back to StrongLifts? The home block stays saved with all its history — switch back any time.";
    if (!confirm(msg)) return;
    activateProgram(kind);
    saveState(); render(); return;
  }
  if (action === "accLogSet") {
    const ex = day.workout.exercises[Number(el.dataset.ex)];
    const set = ex.sets[Number(el.dataset.set)];
    const cfg = accessoryConfigFor(routineForDay(day), ex);
    const target = Number(set.target) || (cfg ? cfg.accessory.reps : 0);
    const wasDone = Number(set.reps) > 0;
    set.reps = wasDone ? "" : target;
    if (!wasDone) setLoggedFeedback(`${el.dataset.ex}-${el.dataset.set}`);
    saveState();
    if (!wasDone) startRestTimer(ACCESSORY_REST_SECONDS);
    render(); return;
  }
  if (action === "slLoadPrescribed") {
    const ex = day.workout.exercises[Number(el.dataset.ex)];
    const cfg = ex.quickAdd ? null : strongLiftsConfig(routineForDay(day), ex.name);
    if (!cfg) return;
    ex.sets = slPrescribedSetRows(slPrescription(cfg, viewDate));
    saveState(); render(); return;
  }
  // Tapping the check mark is the fast path: fills the target reps for that set, or clears
  // it again if it was already marked (mis-tap), and starts the rest clock either way.
  if (action === "slLogSet") {
    const ex = day.workout.exercises[Number(el.dataset.ex)];
    const cfg = ex.quickAdd ? null : strongLiftsConfig(routineForDay(day), ex.name);
    if (!cfg) return;
    const target = slScheme(cfg).reps;
    const set = ex.sets[Number(el.dataset.set)];
    const wasHit = Number(set.reps) >= target;
    set.reps = wasHit ? "" : target;
    saveState();
    if (!wasHit) startRestTimer(slRestSeconds(target, target));
    render(); return;
  }
  if (action === "addSet") {
    const ex = day.workout.exercises[Number(el.dataset.ex)];
    const routine = routineForDay(day);
    day.workout.routinePinned = true;
    const bCfg = ex.quickAdd || ex.extra ? null : blockConfig(routine, ex.name);
    if (bCfg) {
      const prev = ex.sets[ex.sets.length - 1];
      ex.sets.push({ weight: prev ? prev.weight : blockPrescription(bCfg, viewDate).weightKg, reps: "", target: prev ? prev.target : bCfg.reps[1] });
      saveState(); render(); return;
    }
    const slCfg = ex.quickAdd ? null : strongLiftsConfig(routine, ex.name);
    if (slCfg) {
      // Extra sets on a StrongLifts lift stay at the working weight — the program never
      // mixes weights inside one exercise.
      const current = ex.sets.reduce((max, s) => Math.max(max, Number(s.weight) || 0), 0);
      ex.sets.push({ weight: current || slPrescription(slCfg, viewDate).weightKg, reps: "" });
      saveState(); render(); return;
    }
    let suggestedWeight = "";
    if (ex.sets.length && ex.sets[ex.sets.length - 1].weight !== "") {
      suggestedWeight = ex.sets[ex.sets.length - 1].weight;
    } else {
      const last = lastSessionFor(ex.name, viewDate);
      if (last) suggestedWeight = last.reps >= routine.repTarget.max ? last.weight + routine.weightStepKg : last.weight;
    }
    ex.sets.push({ weight: suggestedWeight, reps: "" });
    saveState(); render(); return;
  }
  if (action === "repeatLastSet") {
    const ex = day.workout.exercises[Number(el.dataset.ex)];
    const last = ex.sets[ex.sets.length - 1];
    ex.sets.push({ weight: last.weight, reps: last.reps });
    saveState(); render(); return;
  }
  if (action === "fillFromLastSession") {
    const ex = day.workout.exercises[Number(el.dataset.ex)];
    const priorSets = lastFullSessionSets(ex.name, viewDate);
    if (!priorSets) return;
    if (ex.sets.length && !confirm(`Replace ${ex.sets.length} logged set(s) with last session's ${priorSets.length}?`)) return;
    ex.sets = priorSets.map(s => ({ weight: s.weight, reps: s.reps }));
    saveState(); render(); return;
  }
  if (action === "toggleQuickAddExercise") {
    quickAddExerciseOpen = !quickAddExerciseOpen;
    render(); return;
  }
  if (action === "selectQuickAddExerciseName") {
    const input = document.getElementById("quickadd-exercise-name");
    if (input) input.value = el.dataset.name;
    return;
  }
  if (action === "submitQuickAddExercise") {
    const name = document.getElementById("quickadd-exercise-name").value.trim();
    if (!name) return;
    const barbell = document.getElementById("quickadd-exercise-barbell").checked;
    day.workout.exercises.push({ name, barbell, sets: [], quickAdd: true });
    quickAddExerciseOpen = false;
    saveState(); render(); return;
  }
  if (action === "removeQuickAddExercise") {
    day.workout.exercises.splice(Number(el.dataset.ex), 1);
    saveState(); render(); return;
  }
  if (action === "toggleSwapExercise") {
    const exIdx = Number(el.dataset.ex);
    swapExerciseIndex = swapExerciseIndex === exIdx ? null : exIdx;
    render(); return;
  }
  if (action === "selectSwapExerciseName") {
    const input = document.getElementById("swap-exercise-name");
    if (input) input.value = el.dataset.name;
    return;
  }
  if (action === "submitSwapExercise") {
    const exIdx = Number(el.dataset.ex);
    const name = document.getElementById("swap-exercise-name").value.trim();
    if (!name) return;
    const barbell = document.getElementById("swap-exercise-barbell").checked;
    const ex = day.workout.exercises[exIdx];
    ex.name = name;
    ex.barbell = barbell;
    ex.sets = [];
    swapExerciseIndex = null;
    day.workout.routinePinned = true;
    saveState(); render(); return;
  }
  if (action === "toggleQuickAddCore") {
    quickAddCoreOpen = !quickAddCoreOpen;
    render(); return;
  }
  if (action === "submitQuickAddCore") {
    const name = document.getElementById("quickadd-core-name").value.trim();
    if (!name) return;
    const type = document.getElementById("quickadd-core-type").value;
    day.workout.core.push({ name, type, sets: [], quickAdd: true });
    quickAddCoreOpen = false;
    saveState(); render(); return;
  }
  if (action === "removeQuickAddCore") {
    day.workout.core.splice(Number(el.dataset.ex), 1);
    saveState(); render(); return;
  }
  if (action === "removeSet") {
    const exIdx = Number(el.dataset.ex), setIdx = Number(el.dataset.set);
    const ex = day.workout.exercises[exIdx];
    const removed = ex.sets[setIdx];
    ex.sets.splice(setIdx, 1);
    day.workout.routinePinned = true;
    recordUndo("Set removed", () => { ex.sets.splice(setIdx, 0, removed); });
    saveState(); render(); return;
  }
  if (action === "toggleWarmupStep") {
    const idx = Number(el.dataset.idx);
    const wasChecked = day.workout.boulder.warmupDone[idx];
    day.workout.boulder.warmupDone[idx] = !wasChecked;
    saveState();
    const restAfter = CLIMBING_WARMUP_STEPS[idx].restAfter;
    if (!wasChecked && restAfter > 0) startRestTimer(restAfter);
    else render();
    return;
  }
  if (action === "setBoulderSessionType") {
    const newType = el.dataset.type;
    if (day.workout.boulder.sessionType !== newType) {
      day.workout.boulder.sessionType = newType;
      const config = BOULDER_GRID_CONFIG[newType];
      day.workout.boulder.grid = config ? Array.from({ length: config.rows }, () => Array(config.cols).fill(null)) : [];
      saveState();
    }
    render(); return;
  }
  if (action === "addGridRow") {
    const config = BOULDER_GRID_CONFIG[day.workout.boulder.sessionType];
    if (config) day.workout.boulder.grid.push(Array(config.cols).fill(null));
    saveState(); render(); return;
  }
  if (action === "toggleGridCell") {
    const r = Number(el.dataset.row), c = Number(el.dataset.col);
    const grid = day.workout.boulder.grid;
    const cur = grid[r][c];
    const next = cur === null ? "done" : cur === "done" ? "fail" : null;
    grid[r][c] = next;
    saveState();
    const config = BOULDER_GRID_CONFIG[day.workout.boulder.sessionType];
    const shouldRest = next !== null && (config.restTrigger === "cell" || (config.restTrigger === "row" && grid[r].every(cell => cell !== null)));
    if (shouldRest) {
      startRestTimer(config.restSeconds);
    } else {
      // Highest-frequency tap in a climbing session — patch just this one cell instead
      // of re-rendering the whole tab (the rest banner already forces a full render above).
      el.className = "grid-cell" + (next ? ` ${next}` : "");
      el.textContent = next === "done" ? "✓" : next === "fail" ? "✕" : "";
    }
    return;
  }
  if (action === "setBoulderRating") {
    const val = Number(el.dataset.value);
    day.workout.boulder.rating = day.workout.boulder.rating === val ? null : val;
    saveState(); render(); return;
  }
  if (action === "logClimb") {
    day.workout.boulder.climbs.push({ grade: el.dataset.grade, outcome: "Send" });
    saveState(); render(); return;
  }
  if (action === "cycleClimbOutcome") {
    const c = day.workout.boulder.climbs[Number(el.dataset.idx)];
    const next = CLIMB_OUTCOMES[(CLIMB_OUTCOMES.indexOf(c.outcome) + 1) % CLIMB_OUTCOMES.length];
    c.outcome = next;
    saveState(); render(); return;
  }
  if (action === "removeClimb") {
    const idx = Number(el.dataset.idx);
    const climbs = day.workout.boulder.climbs;
    const removed = climbs[idx];
    if (removed.photoId) deletePhoto(removed.photoId);
    climbs.splice(idx, 1);
    recordUndo(`${removed.grade} climb removed`, () => { climbs.splice(idx, 0, { grade: removed.grade, outcome: removed.outcome }); });
    saveState(); render(); return;
  }
  if (action === "viewClimbPhoto") {
    const idx = Number(el.dataset.idx);
    const wrap = document.querySelector(`[data-climb-photo-view="${idx}"]`);
    if (wrap.dataset.expanded === "1") {
      wrap.innerHTML = "";
      wrap.dataset.expanded = "0";
      return;
    }
    getPhoto(day.workout.boulder.climbs[idx].photoId).then(p => {
      if (p) {
        wrap.innerHTML = `<img src="${URL.createObjectURL(p.blob)}" style="width:100%; border-radius:8px; margin-top:6px;">`;
        wrap.dataset.expanded = "1";
      }
    });
    return;
  }
  if (action === "addCoreSet") {
    const ex = day.workout.core[Number(el.dataset.ex)];
    const blank = {};
    for (const f of coreFieldsFor(ex.type)) blank[f.field] = "";
    ex.sets.push(blank);
    saveState(); render(); return;
  }
  if (action === "removeCoreSet") {
    day.workout.core[Number(el.dataset.ex)].sets.splice(Number(el.dataset.set), 1);
    saveState(); render(); return;
  }
  if (action === "startCoreStopwatch") {
    const exIdx = Number(el.dataset.ex), setIdx = Number(el.dataset.set);
    if (coreStopwatchIntervalId) clearInterval(coreStopwatchIntervalId);
    coreStopwatchKey = `${exIdx}-${setIdx}`;
    coreStopwatchElapsed = 0;
    coreStopwatchStartedAt = Date.now();
    coreStopwatchIntervalId = setInterval(() => {
      resyncCoreStopwatch();
      const clockEl = document.getElementById(`core-stopwatch-${exIdx}-${setIdx}`);
      if (clockEl) clockEl.textContent = formatMMSS(coreStopwatchElapsed);
    }, 1000);
    render(); return;
  }
  if (action === "stopCoreStopwatch") {
    const exIdx = Number(el.dataset.ex), setIdx = Number(el.dataset.set);
    if (coreStopwatchIntervalId) { clearInterval(coreStopwatchIntervalId); coreStopwatchIntervalId = null; }
    const ex = day.workout.core[exIdx];
    if (ex && ex.sets[setIdx]) ex.sets[setIdx].seconds = coreStopwatchElapsed;
    coreStopwatchKey = null;
    coreStopwatchElapsed = 0;
    saveState(); render(); return;
  }
  if (action === "toggleSupplement") {
    day.supplements[el.dataset.id] = !day.supplements[el.dataset.id];
    saveState(); render(); return;
  }
  if (action === "toggleStretchDone") {
    const id = el.dataset.id;
    day.stretchesDone[id] = !day.stretchesDone[id];
    saveState(); render(); return;
  }
  if (action === "startStretchTimer") {
    const id = el.dataset.id;
    if (stretchTimerIntervalId) clearInterval(stretchTimerIntervalId);
    stretchTimerId = id;
    stretchTimerDay = day;
    stretchTimerRemaining = STRETCH_HOLD_SECONDS;
    stretchTimerEndAt = Date.now() + STRETCH_HOLD_SECONDS * 1000;
    stretchTimerIntervalId = setInterval(() => {
      resyncStretchTimer();
      if (stretchTimerRemaining <= 0) {
        render();
      } else {
        const clockEl = document.getElementById(`stretch-clock-${id}`);
        if (clockEl) clockEl.textContent = `${stretchTimerRemaining}s`;
      }
    }, 1000);
    render(); return;
  }
  if (action === "addChecklistItem") { addChecklistItemFromInput(); return; }
  if (action === "removeChecklistItem") {
    const item = state.checklistItems.find(s => s.id === el.dataset.id);
    if (item && !confirm(`Delete "${item.label}" from your checklist?`)) return;
    state.checklistItems = state.checklistItems.filter(s => s.id !== el.dataset.id);
    saveState(); render(); return;
  }
  if (action === "completeOneTimeItem") {
    const item = state.checklistItems.find(s => s.id === el.dataset.id);
    if (item && !confirm(`Check off "${item.label}"? It's a one-time item and will be removed for good.`)) return;
    state.checklistItems = state.checklistItems.filter(s => s.id !== el.dataset.id);
    saveState(); render(); return;
  }
  if (action === "exportData") { exportData(); return; }
  if (action === "exportCSV") { exportCSV(); return; }
  if (action === "exportDataNoPhotos") { exportDataNoPhotos(); return; }
  if (action === "archiveOldDays") { archiveOldDays(); return; }
  if (action === "setBodyWeightEntryUnit") {
    bodyWeightEntryUnit = el.dataset.unit;
    render(); return;
  }
  if (action === "toggleGoalForm") {
    goalFormOpen = !goalFormOpen;
    goalFormSex = null;
    render(); return;
  }
  if (action === "setGoalSex") {
    goalFormSex = el.dataset.sex;
    render(); return;
  }
  if (action === "submitGoal") {
    const heightIn = Number(document.getElementById("goal-height").value);
    const age = Number(document.getElementById("goal-age").value);
    const startWeight = Number(document.getElementById("goal-start").value);
    const goalWeight = Number(document.getElementById("goal-target").value);
    const weeks = Number(document.getElementById("goal-weeks").value);
    if (!heightIn || !age || !startWeight || !goalWeight || !weeks) return;
    const sex = goalFormSex || (state.goal && state.goal.sex) || "male";
    state.goal = {
      sex, heightIn, age, startWeight, goalWeight, weeks,
      startDate: (state.goal && state.goal.startDate) || formatDateKey(new Date()),
    };
    goalFormOpen = false;
    goalFormSex = null;
    saveState(); render(); return;
  }
  if (action === "clearGoal") {
    state.goal = null;
    goalFormOpen = false;
    goalFormSex = null;
    saveState(); render(); return;
  }
  if (action === "toggleComparePhotos") {
    comparePhotosOpen = !comparePhotosOpen;
    render(); return;
  }
});

document.getElementById("view-root").addEventListener("input", e => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const action = el.dataset.action;
  const day = getOrCreateDay(viewDate);

  if (action === "setWeight") {
    const field = el.dataset.period === "pm" ? "weightPM" : "weightAM";
    day[field] = el.value === "" ? null : Number(el.value);
    saveState(); return;
  }
  if (action === "setSteps") { day.steps = el.value === "" ? null : Number(el.value); saveState(); return; }
  if (action === "setWaist") { day.waist = el.value === "" ? null : Number(el.value); saveState(); return; }
  if (action === "setMaxHangField") {
    if (!day.maxHangTest) day.maxHangTest = { edgeMM: 20, addedWeightLb: 0, holdSeconds: 7 };
    const field = el.dataset.field;
    day.maxHangTest[field] = el.value === "" ? (field === "addedWeightLb" ? 0 : null) : Number(el.value);
    saveState(); return;
  }
  if (action === "setWaterOz") { day.water.oz = el.value === "" ? 0 : Number(el.value); saveState(); return; }
  if (action === "setNotes") { day.notes = el.value; saveState(); return; }
  if (action === "setExerciseNote") { state.exerciseNotes[el.dataset.name] = el.value; saveState(); return; }
  if (action === "actField" && activityDraft) {
    const f = el.dataset.field;
    if (f === "runMiles") activityDraft.run.miles = el.value;
    else if (f === "runMinutes") activityDraft.run.minutes = el.value;
    else if (f === "runSeconds") activityDraft.run.seconds = el.value;
    else activityDraft[f] = el.value;
    return;
  }
  if (action === "actExField" && activityDraft) {
    const x = activityDraft.exercises[Number(el.dataset.i)];
    if (!x) return;
    x[el.dataset.field] = el.value;
    // holds are timed: picking "Plank" or "Wall Sit" switches the row to seconds
    if (el.dataset.field === "name" && /plank|wall sit|hold|hang/i.test(el.value) && x.unit !== "sec" && x.value === "") {
      x.unit = "sec";
      const unitBtns = el.closest(".act-ex") && el.closest(".act-ex").querySelectorAll('[data-action="actExUnit"]');
      if (unitBtns) unitBtns.forEach(b => b.classList.toggle("active", b.dataset.unit === "sec"));
      const valueInput = el.closest(".act-ex") && el.closest(".act-ex").querySelector('[data-field="value"]');
      if (valueInput) valueInput.placeholder = "sec";
    }
    return;
  }
  if (action === "filterLibrary") {
    libraryQuery = el.value; libraryLimit = 50;
    const pos = el.selectionStart;
    render();
    const again = document.querySelector('[data-action="filterLibrary"]');
    if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) {} }
    return;
  }
  if (action === "filterLifts") {
    liftFilter = el.value;
    const pos = el.selectionStart;
    render();
    const again = document.querySelector('[data-action="filterLifts"]');
    if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) {} }
    return;
  }
  if (action === "filterExerciseList") {
    const query = el.value.toLowerCase();
    document.querySelectorAll("[data-exercise-name]").forEach(card => {
      card.style.display = card.dataset.exerciseName.includes(query) ? "" : "none";
    });
    return;
  }
  if (action === "filterFoodList") {
    const query = el.value.toLowerCase();
    const list = document.getElementById("food-pick-list-" + el.dataset.meal);
    if (list) list.querySelectorAll(".food-pick-row").forEach(row => {
      row.style.display = row.dataset.foodLabel.includes(query) ? "" : "none";
    });
    return;
  }
  if (action === "filterExercisePickList") {
    const query = el.value.toLowerCase();
    const list = document.getElementById("quickadd-exercise-pick-list");
    if (list) list.querySelectorAll(".food-pick-row").forEach(row => {
      row.style.display = row.dataset.exerciseLabel.includes(query) ? "" : "none";
    });
    return;
  }
  if (action === "filterSwapExercisePickList") {
    const query = el.value.toLowerCase();
    const list = document.getElementById("swap-exercise-pick-list");
    if (list) list.querySelectorAll(".food-pick-row").forEach(row => {
      row.style.display = row.dataset.exerciseLabel.includes(query) ? "" : "none";
    });
    return;
  }
  if (action === "setTimerField") {
    const field = el.dataset.field;
    timerConfig[field] = Number(el.value);
    const valSpan = document.getElementById("timer-val-" + field);
    if (valSpan) valSpan.textContent = el.value;
    const clockEl = document.getElementById("timer-clock");
    if (clockEl && timerPhase === null) clockEl.textContent = formatMMSS(computeTotalSeconds(timerConfig));
    return;
  }
  if (action === "setRoutineField") {
    const routine = state.routines.find(r => r.id === el.dataset.routine);
    const field = el.dataset.field;
    if (field === "name") routine.name = el.value;
    else if (field === "setMin") routine.setTarget.min = Number(el.value) || 0;
    else if (field === "setMax") routine.setTarget.max = Number(el.value) || 0;
    else if (field === "repMin") routine.repTarget.min = Number(el.value) || 0;
    else if (field === "repMax") routine.repTarget.max = Number(el.value) || 0;
    else if (field === "weightStep") routine.weightStepKg = toStorageWeight(el.value) || 0;
    else if (field === "restSeconds") routine.restSeconds = Number(el.value) || 0;
    saveState();
    return;
  }
  if (action === "setBlockExerciseField") {
    const routine = state.routines.find(r => r.id === el.dataset.routine);
    const ex = routine && routine.exercises[Number(el.dataset.idx)];
    if (!ex || !ex.kind || el.value === "") return;
    const value = Math.max(1, Math.floor(Number(el.value) || 0));
    const field = el.dataset.field;
    if (field === "sets") ex.sets = value;
    else if (field === "rounds") ex.rounds = value;
    else if (field === "rest") ex.rest = value;
    else if (field === "repMin") ex.reps = [value, Math.max(value, ex.reps[1])];
    else if (field === "repMax") ex.reps = [Math.min(ex.reps[0], value), value];
    saveState();
    return;
  }
  if (action === "setAccExerciseField") {
    const routine = state.routines.find(r => r.id === el.dataset.routine);
    const ex = routine && routine.exercises[Number(el.dataset.idx)];
    if (!ex || !ex.accessory) return;
    const value = Math.max(1, Math.floor(Number(el.value) || 0));
    if (el.value !== "") ex.accessory[el.dataset.field] = value;
    saveState();
    return;
  }
  if (action === "setSlExerciseField") {
    const routine = state.routines.find(r => r.id === el.dataset.routine);
    const ex = routine && routine.exercises[Number(el.dataset.idx)];
    if (!ex || !ex.scheme) return;
    const field = el.dataset.field;
    const value = Number(el.value);
    if (field === "sets") ex.scheme.sets = Math.max(1, value || 1);
    else if (field === "reps") ex.scheme.reps = Math.max(1, value || 1);
    else if (field === "increment") {
      if (!ex.increment) ex.increment = { lb: 5, kg: 2.5 };
      // Stored per unit, not converted: +5 lb and +2.5 kg are both "one pair of the
      // smallest plates," which is the jump that actually exists on a rack.
      ex.increment[state.weightUnit] = value || 0;
    }
    saveState();
    return;
  }
  if (action === "setPlatePairs") {
    const unit = state.weightUnit;
    if (!state.platePairs[unit]) state.platePairs[unit] = {};
    state.platePairs[unit][el.dataset.size] = Math.max(0, Math.floor(Number(el.value) || 0));
    saveState();
    return;
  }
  if (action === "slSetWorkWeight") {
    const exIdx = Number(el.dataset.ex);
    const ex = day.workout.exercises[exIdx];
    const weight = toStorageWeight(el.value);
    ex.sets.forEach(s => { s.weight = weight; delete s.prescribed; });
    day.workout.routinePinned = true;
    saveState();
    // Patched in place rather than re-rendered so the weight box keeps focus mid-typing.
    const wrap = document.querySelector(`[data-sl-plate-for="${exIdx}"]`);
    if (wrap) wrap.innerHTML = renderPlateCalc(weight);
    return;
  }
  if (action === "setField") {
    const exIdx = Number(el.dataset.ex);
    const setIdx = Number(el.dataset.set);
    const ex = day.workout.exercises[exIdx];
    const field = el.dataset.field;
    ex.sets[setIdx][field] = field === "weight" ? toStorageWeight(el.value) : (el.value === "" ? "" : Number(el.value));
    if (field === "weight") delete ex.sets[setIdx].prescribed; // typed by you now
    day.workout.routinePinned = true;
    saveState();
    if (field === "weight" && ex.barbell) {
      const wrap = document.querySelector(`[data-plate-for="${exIdx}-${setIdx}"]`);
      if (wrap) wrap.innerHTML = renderPlateCalc(ex.sets[setIdx].weight);
    }
    return;
  }
  if (action === "setCoreField") {
    const ex = day.workout.core[Number(el.dataset.ex)];
    const field = el.dataset.field;
    ex.sets[Number(el.dataset.set)][field] = field === "weight" ? toStorageWeight(el.value) : (el.value === "" ? "" : Number(el.value));
    saveState(); return;
  }
  if (action === "setRunField") { day.workout.run[el.dataset.field] = el.value === "" ? "" : Number(el.value); saveState(); return; }
  if (action === "setBoulderMinutes") { day.workout.boulder.minutes = el.value === "" ? "" : Number(el.value); saveState(); return; }
});

document.getElementById("view-root").addEventListener("change", e => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const action = el.dataset.action;

  if (action === "setComparePhoto") {
    if (el.dataset.slot === "before") compareBeforeId = el.value; else compareAfterId = el.value;
    hydrateProgress();
    return;
  }
  const day = getOrCreateDay(viewDate);

  if (action === "setWeight") {
    const field = el.dataset.period === "pm" ? "weightPM" : "weightAM";
    if (bodyWeightEntryUnit === "kg" && day[field] != null) {
      day[field] = Math.round(day[field] * KG_TO_LB * 10) / 10;
      saveState(); render();
    }
    return;
  }
  if (action === "setWaterOz") {
    if (waterEntryUnit === "ml") {
      day.water.oz = Math.round((day.water.oz / ML_PER_OZ) * 10) / 10;
      saveState(); render();
    }
    return;
  }
  if (action === "setField" && el.dataset.field === "weight" && el.value !== "") {
    // Type the weight once: later sets still blank (and not logged yet) take it too.
    const exIdx = Number(el.dataset.ex);
    const ex = day.workout.exercises[exIdx];
    const from = Number(el.dataset.set);
    const filled = ex ? fillWeightDown(ex, from) : [];
    if (filled.length) {
      saveState();
      for (const i of filled) {
        const input = document.querySelector(`[data-action="setField"][data-field="weight"][data-ex="${exIdx}"][data-set="${i}"]`);
        if (input) input.value = toDisplayWeight(ex.sets[i].weight);
      }
    }
    const repsInput = document.querySelector(`[data-action="setField"][data-field="reps"][data-ex="${el.dataset.ex}"][data-set="${el.dataset.set}"]`);
    if (repsInput) repsInput.focus();
    return;
  }
  if (action === "setField" && el.dataset.field === "reps" && el.value !== "") {
    const routine = routineForDay(day);
    const ex = day.workout.exercises[Number(el.dataset.ex)];
    const slCfg = ex && !ex.quickAdd ? strongLiftsConfig(routine, ex.name) : null;
    const accCfg = ex ? accessoryConfigFor(routine, ex) : null;
    const bCfg = ex && !ex.quickAdd && !ex.extra ? blockConfig(routine, ex.name) : null;
    if (bCfg) { startRestTimer(blockRestAfter(day, Number(el.dataset.ex), bCfg)); return; }
    startRestTimer(slCfg
      ? slRestSeconds(el.value, slScheme(slCfg).reps)
      : accCfg ? ACCESSORY_REST_SECONDS
      : (routine.restSeconds || DEFAULT_REST_SECONDS));
    return;
  }
  if (action === "setCoreField" && (el.dataset.field === "reps" || el.dataset.field === "seconds") && el.value !== "") {
    startRestTimer(CORE_REST_SECONDS);
    return;
  }
  // Warm-ups are checked off, not logged: ticking one starts the warm-up rest, unticking a
  // mis-tap just clears it. Pins the day so a routine re-sync can't wipe the ticks.
  if (action === "toggleSessionFinger") {
    hangSession(day).fingerDone[Number(el.dataset.idx)] = el.checked;
    saveState(); render(); return;
  }
  if (action === "toggleBlockWarmup" || action === "toggleFingerStep") {
    const prog = blockDayProgress(day);
    const list = action === "toggleBlockWarmup" ? prog.warmupDone : prog.fingerDone;
    list[Number(el.dataset.idx)] = el.checked;
    day.workout.routinePinned = true;
    saveState(); render(); return;
  }
  if (action === "slToggleWarmup") {
    const ex = day.workout.exercises[Number(el.dataset.ex)];
    if (!ex.warmupDone) ex.warmupDone = [];
    ex.warmupDone[Number(el.dataset.idx)] = el.checked;
    day.workout.routinePinned = true;
    saveState();
    if (el.checked) startRestTimer(restTimes().warmup);
    render(); return;
  }
  if (action === "setRestTime") {
    const minutes = Number(el.value);
    if (!(minutes > 0)) return;
    state.restTimes = { ...restTimes(), [el.dataset.kind]: Math.round(minutes * 60) };
    saveState(); return;
  }
  if (action === "toggleTodayCard") {
    const hidden = new Set(state.hiddenToday || []);
    if (el.checked) hidden.delete(el.dataset.card); else hidden.add(el.dataset.card);
    state.hiddenToday = [...hidden];
    saveState(); return;
  }
  if (action === "toggleNutrition") { state.trackNutrition = el.checked; saveState(); return; }
  if (action === "libraryGymOnly") { libraryGymOnly = el.checked; libraryLimit = 50; render(); return; }
  if (action === "setDumbbellRack") {
    if (el.value === "" || !(Number(el.value) > 0)) return;
    const gym = activeGym();
    const next = { ...dumbbellRack(), [el.dataset.field]: Number(el.value) };
    if (gym.id === "home") state.dumbbells = next; else gym.dumbbells = next;
    saveState(); return;
  }
  if (action === "toggleEquipment") {
    const gym = activeGym();
    const next = { ...DEFAULT_EQUIPMENT, ...gymEquipment(gym), [el.dataset.id]: el.checked };
    if (gym.id === "home") state.equipment = next; else gym.equipment = next;
    relayDayForGym(getOrCreateDay(viewDate));
    saveState(); return;
  }
  if (action === "toggleRestAlarmSound") { state.restAlarmSound = el.checked; saveState(); return; }
  if (action === "toggleRestAlarmIgnoreSilent") { state.restAlarmIgnoreSilent = el.checked; saveState(); return; }
  if (action === "slToggleShortSessions") {
    state.slShortSessions = el.checked;
    saveState(); render(); return; // render's resync re-lays today if nothing's logged yet
  }
  if (action === "toggleLiftingOnly") {
    state.liftingOnly = el.checked;
    if (state.liftingOnly) clearUntouchedCardioDays();
    saveState(); render(); return;
  }
  if (action === "toggleRoutineExerciseBarbell") {
    const routine = state.routines.find(r => r.id === el.dataset.routine);
    routine.exercises[Number(el.dataset.idx)].barbell = el.checked;
    saveState(); render();
    return;
  }
  if (action === "setScheduleDay") {
    const dow = Number(el.dataset.dow);
    state.weeklySchedule[dow] = el.value === "" ? null : el.value;
    saveState(); render(); return;
  }
  if (action === "addPhoto") {
    const file = el.files[0];
    if (file) savePhoto(viewDate, file).then(render);
    return;
  }
  if (action === "addClimbPhoto") {
    const file = el.files[0];
    const idx = Number(el.dataset.idx);
    if (file) {
      const photoId = "climb_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
      savePhoto(photoId, file).then(() => {
        day.workout.boulder.climbs[idx].photoId = photoId;
        saveState();
        render();
      });
    }
    return;
  }
  if (action === "importData") {
    const file = el.files[0];
    if (file) importData(file);
    return;
  }
});

document.getElementById("view-root").addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.id === "checklist-input") {
    e.preventDefault();
    addChecklistItemFromInput();
  }
});

// ---------- meal card swipe ----------

let swipeStartX = null;
let swipeStartY = null;

document.getElementById("view-root").addEventListener("touchstart", e => {
  if (!e.target.closest('[data-swipe="meal"]')) return;
  swipeStartX = e.touches[0].clientX;
  swipeStartY = e.touches[0].clientY;
}, { passive: true });

document.getElementById("view-root").addEventListener("touchend", e => {
  if (swipeStartX === null || !e.target.closest('[data-swipe="meal"]')) return;
  const dx = e.changedTouches[0].clientX - swipeStartX;
  const dy = e.changedTouches[0].clientY - swipeStartY;
  swipeStartX = null;
  if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return; // ignore short/vertical swipes
  if (dx < 0) mealTabIndex = Math.min(MEAL_ORDER.length - 1, mealTabIndex + 1);
  else mealTabIndex = Math.max(0, mealTabIndex - 1);
  quickAddOpen = false;
  editDefaultsOpen = false;
  render();
});

function addChecklistItemFromInput() {
  const input = document.getElementById("checklist-input");
  const recurringBox = document.getElementById("checklist-recurring-input");
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  const recurring = !!(recurringBox && recurringBox.checked);
  state.checklistItems.push({ id: "custom_" + Date.now() + "_" + Math.floor(Math.random() * 1000), label: text, recurring });
  saveState(); render();
}

// ---------- export / import ----------

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function exportData() {
  const photos = await getAllPhotos();
  const photosOut = [];
  for (const p of photos) photosOut.push({ id: p.id, dataURL: await blobToDataURL(p.blob) });
  state.lastExportAt = new Date().toISOString();
  saveState();
  const payload = { state, photos: photosOut, exportedAt: state.lastExportAt };
  const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ledge-backup-${formatDateKey(new Date())}.json`;
  a.click();
  if (currentTab === "progress") render();
}

// Same state as exportData() but with no photos, for a file small enough to share. Leaves
// lastExportAt alone since it isn't a full backup, and importing it keeps existing photos.
function exportDataNoPhotos() {
  const payload = { state, exportedAt: new Date().toISOString(), photosOmitted: true };
  const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ledge-data-${formatDateKey(new Date())}.json`;
  a.click();
}

function buildHistoryCSV() {
  const rows = [["Date", "Weight AM (lb)", "Weight PM (lb)", "Waist (in)", "Calories", "Protein (g)", "Carbs (g)", "Fat (g)", "Fiber (g)", "Steps", "Water (oz)", "Max Hang Edge (mm)", "Max Hang Weight (lb)", "Max Hang Hold (s)", "Completed"]];
  for (const key of Object.keys(state.days).sort()) {
    const d = state.days[key];
    const t = dayTotals(d);
    rows.push([
      key,
      d.weightAM ?? "",
      d.weightPM ?? "",
      d.waist ?? "",
      Math.round(t.cal),
      Math.round(t.protein),
      round1(t.carbs),
      round1(t.fat),
      round1(t.fiber),
      d.steps ?? "",
      d.water?.oz ?? "",
      d.maxHangTest?.edgeMM ?? "",
      d.maxHangTest?.addedWeightLb ?? "",
      d.maxHangTest?.holdSeconds ?? "",
      d.completed ? "yes" : "no",
    ]);
  }
  return rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}

function exportCSV() {
  const blob = new Blob([buildHistoryCSV()], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ledge-history-${formatDateKey(new Date())}.csv`;
  a.click();
}

async function importData(file) {
  const text = await file.text();
  const payload = JSON.parse(text);
  if (payload.state) {
    state = payload.state;
    saveState();
  }
  if (Array.isArray(payload.photos)) {
    for (const p of payload.photos) {
      const res = await fetch(p.dataURL);
      const blob = await res.blob();
      await savePhoto(p.id, blob);
    }
  }
  render();
}

// ---------- service worker ----------

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
  // When a newer service worker takes over (i.e. an update was pushed), reload once
  // so the already-open page picks up the fresh files instead of staying stale.
  let swRefreshed = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (swRefreshed) return;
    swRefreshed = true;
    location.reload();
  });
}

// ---------- init ----------

render();
