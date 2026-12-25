#!/usr/bin/env node
/**
 * Regression test for the Mini App's real program schedule parser.
 * Reads the published program seed and executes the exact parser from app.js.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(resolve(root, "miniapp/app.js"), "utf8");
const seed = readFileSync(resolve(root, "supabase/gym-programs-seed.sql"), "utf8");

const start = app.indexOf("function parseWeekDays(");
const end = app.indexOf("\nfunction loadPlannedExercise(", start);
assert.ok(start >= 0 && end > start, "parseWeekDays() must exist in miniapp/app.js");
const parserSource = app.slice(start, end);
const parseWeekDays = vm.runInNewContext(parserSource + "\nparseWeekDays;");


const normalizeStart = app.indexOf("function normalizePlannedExercises(");
const normalizeEnd = app.indexOf("\nfunction loadPlannedExercise(", normalizeStart);
assert.ok(normalizeStart >= 0 && normalizeEnd > normalizeStart,
  "normalizePlannedExercises() must exist before planned workout rendering");
const normalizePlannedExercises = vm.runInNewContext(
  app.slice(normalizeStart, normalizeEnd) + "\nnormalizePlannedExercises;"
);

const measurementStart = app.indexOf("function sanitizeMeasurements(");
const measurementEnd = app.indexOf("\\nfunction getValidMeasurements(", measurementStart);
assert.ok(measurementStart >= 0 && measurementEnd > measurementStart,
  "sanitizeMeasurements() must exist before profile measurement rendering");
const sanitizeMeasurements = vm.runInNewContext(
  app.slice(measurementStart, measurementEnd) + "\\nsanitizeMeasurements;"
);
assert.deepEqual(
  JSON.parse(JSON.stringify(sanitizeMeasurements([
    { date: "2026-01-01", weight_kg: 80, height_cm: 180 },
    { date: "2026-01-03", weight_kg: 81, height_cm: null },
    { date: "2026-01-02", weight_kg: 999, height_cm: 180 },
    { date: "not-a-date", weight_kg: 79, height_cm: 180 },
    { date: "2026-01-04", weight_kg: 79, height_cm: 280 },
  ]))),
  [
    { date: "2026-01-01", weight_kg: 80, height_cm: 180 },
    { date: "2026-01-03", weight_kg: 81, height_cm: null },
  ],
  "Measurement history must discard invalid records and sort valid entries chronologically"
);

const templateInput = [
  ["Приседания", 3, "10–12", 90],
  ["Планка", 2, "30 секунд", 45],
  null,
  ["Некорректный подход", 0, "10", 90],
];
assert.deepEqual(
  JSON.parse(JSON.stringify(normalizePlannedExercises(templateInput))),
  [
    { name: "Приседания", sets: 3, reps: "10–12", rest: 90 },
    { name: "Планка", sets: 2, reps: "30 секунд", rest: 45 },
  ],
  "Tuple-based workout templates must be normalized into the object shape used by planned exercise rendering"
);
assert.deepEqual(
  JSON.parse(JSON.stringify(normalizePlannedExercises([{ name: "Жим", sets: 3, reps: "8–10", rest: 60 }]))),
  [{ name: "Жим", sets: 3, reps: "8–10", rest: 60 }],
  "Saved custom plans must retain their object-based exercise shape"
);

const expected = {
  fat: { totalDays: 12, daysPerWeek: 3 },
  mass: { totalDays: 16, daysPerWeek: 4 },
  start: { totalDays: 12, daysPerWeek: 3 },
  strength: { totalDays: 12, daysPerWeek: 3 },
};
const rows = [...seed.matchAll(/\('([a-z]+)',\s*'(\{[\s\S]*?\})'::jsonb\)/g)];
assert.equal(rows.length, Object.keys(expected).length, "All four published program fixtures must be present");

const allowedDays = new Set(["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]);
const summary = [];

for (const [, slug, json] of rows) {
  assert.ok(expected[slug], `Unexpected program fixture: ${slug}`);
  const content = JSON.parse(json);
  assert.equal(content.weeks?.length, 4, `${slug}: expected four training weeks`);

  let totalDays = 0;
  let totalExercises = 0;
  for (const [weekIndex, week] of content.weeks.entries()) {
    const body = String(Array.isArray(week) ? week[1] : week?.content || "").replace(/\\n/g, "\n");
    const days = parseWeekDays(body);
    assert.equal(days.length, expected[slug].daysPerWeek,
      `${slug}, week ${weekIndex + 1}: parsed training-day count`);

    const seenDays = new Set();
    for (const day of days) {
      assert.ok(allowedDays.has(day.name), `${slug}: unsupported weekday ${day.name}`);
      assert.ok(!seenDays.has(day.name), `${slug}, week ${weekIndex + 1}: duplicate ${day.name}`);
      seenDays.add(day.name);
      assert.ok(day.exercises.length > 0, `${slug}, week ${weekIndex + 1}, ${day.name}: no exercises`);

      for (const exercise of day.exercises) {
        assert.ok(exercise.name, `${slug}: exercise name must not be empty`);
        assert.ok(exercise.sets >= 1, `${slug}: invalid set count for ${exercise.raw}`);
        assert.ok(exercise.reps, `${slug}: exercise was not parsed correctly: ${exercise.raw}`);
        assert.ok(exercise.rest > 0, `${slug}: invalid rest interval for ${exercise.raw}`);
        totalExercises += 1;
      }
      totalDays += 1;
    }
  }

  assert.equal(totalDays, expected[slug].totalDays, `${slug}: total training-day count`);
  summary.push(`${slug}: ${content.weeks.length} weeks, ${totalDays} days, ${totalExercises} exercises`);
}

assert.equal(new Set(rows.map(([, slug]) => slug)).size, Object.keys(expected).length,
  "Program slugs must be unique");
console.log("SASHA UP program parser checks: PASS");
for (const line of summary) console.log(" - " + line);
