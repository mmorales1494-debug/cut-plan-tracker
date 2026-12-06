#!/usr/bin/env python3
"""Builds library.json, the exercise library's text, from the MIT-licensed exercises dataset
(github.com/hasaneyldrm/exercises-dataset, data/exercises.json — names, body parts, equipment,
muscles and instructions originating from ExerciseDB v1). Text only: the dataset's images and
animations are licensed separately and are deliberately left out.

    python3 scripts/build-library.py path/to/exercises-dataset/data/exercises.json
"""
import json, re, sys

EQUIPMENT_GEAR = {
    "body weight": [], "weighted": [], "dumbbell": ["dumbbells"], "cable": ["cable"],
    "barbell": ["barbell"], "olympic barbell": ["barbell"], "trap bar": ["barbell"],
    "ez barbell": ["ezBar"], "band": ["bands"], "resistance band": ["bands"],
    "leverage machine": ["machines"], "smith machine": ["machines"], "sled machine": ["machines"],
    "assisted": ["machines"],
}

def title(name):
    return re.sub(r"(^|[\s(/-])([a-z])", lambda m: m.group(1) + m.group(2).upper(), name)

def gear(ex):
    eq = ex["equipment"]
    g = list(EQUIPMENT_GEAR.get(eq, ["other:" + eq]))
    n = ex["name"].lower()
    if eq not in ("leverage machine", "smith machine", "sled machine", "assisted"):
        tilt = re.search(r"\b(incline|decline)\b", n) and not re.search(r"push-?up|plank|pushdown|walk|run|bike", n)
        if re.search(r"\bbench\b", n) or tilt: g.append("bench")
        if tilt: g.append("inclineBench")
        if re.search(r"pull-?up|chin-?up|hanging|muscle-?up", n): g.append("pullupBar")
        if re.search(r"\bdips?\b", n) and "bench" not in n: g.append("dipBars")
    return sorted(set(g))

def main(path):
    data = json.load(open(path, encoding="utf-8"))
    out = []
    for ex in data:
        steps = (ex.get("instruction_steps") or {}).get("en") or []
        out.append({
            "id": ex["id"], "n": title(ex["name"]), "bp": ex["body_part"], "eq": ex["equipment"],
            "t": ex.get("target") or "", "s": ex.get("secondary_muscles") or [], "g": gear(ex), "st": steps,
        })
    # A few names appear twice in the dataset; keep the first of each.
    seen, unique = set(), []
    for e in sorted(out, key=lambda e: (e["n"], e["id"])):
        if e["n"].lower() in seen: continue
        seen.add(e["n"].lower()); unique.append(e)
    out = unique
    with open("library.json", "w", encoding="utf-8") as f:
        json.dump({ "source": "exercises-dataset by Hasan Emir Yildirim (MIT), from ExerciseDB v1", "exercises": out }, f, ensure_ascii=False, separators=(",", ":"))
    print(len(out), "exercises")

if __name__ == "__main__":
    main(sys.argv[1])
