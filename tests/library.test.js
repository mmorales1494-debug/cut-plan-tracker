// Exercise library: search ranking, the gear filter, and the library file itself.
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
const lib = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "library.json"), "utf8"));
eq(lib.exercises.length > 1000, true, "over a thousand exercises");
eq(lib.exercises.every(e => e.n && e.bp && e.eq && Array.isArray(e.g) && Array.isArray(e.st)), true, "every entry has name, body part, equipment, gear and steps");
eq(new Set(lib.exercises.map(e => e.n.toLowerCase())).size, lib.exercises.length, "no duplicate names");
eq(JSON.stringify(lib).includes(".gif") || JSON.stringify(lib).includes(".jpg"), false, "text only: no media references");

ctx.libraryData = lib;
run(`libraryData = ${JSON.stringify({ exercises: [
  { id: "1", n: "Dumbbell Lunge With Bicep Curl", bp: "upper legs", eq: "dumbbell", t: "glutes", s: ["hamstrings"], g: ["dumbbells"], st: [] },
  { id: "2", n: "Lever Lying Leg Curl", bp: "upper legs", eq: "leverage machine", t: "hamstrings", s: [], g: ["machines"], st: [] },
  { id: "3", n: "Standing Single Leg Curl", bp: "upper legs", eq: "body weight", t: "hamstrings", s: [], g: [], st: [] },
  { id: "4", n: "Kettlebell Swing", bp: "upper legs", eq: "kettlebell", t: "glutes", s: [], g: ["other:kettlebell"], st: [] },
] })}`);
run(`state.activeGymId = "home"; state.equipment = { ...DEFAULT_EQUIPMENT, machines: false }; libraryGymOnly = true; libraryPart = "all"; libraryQuery = "hamstring curl"`);
eq(ctx.libraryMatches().map(e => e.id), ["3", "1"], "home: no machine, name matches first");
run(`libraryGymOnly = false`);
eq(ctx.libraryMatches().map(e => e.id), ["2", "3", "1"], "everything when the gear filter is off");
run(`libraryQuery = ""; libraryGymOnly = true`);
eq(ctx.libraryMatches().some(e => e.id === "4"), false, "kit nobody has (kettlebells) is filtered out");
run(`state.activeGymId = "work"; libraryQuery = "lying"`);
eq(ctx.libraryMatches().map(e => e.id), ["2"], "work has machines");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
