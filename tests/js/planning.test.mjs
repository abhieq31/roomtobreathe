// Checks that the offline browser planner matches the Python implementation.
// Run: node --test tests/js/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ASSUMPTIONS, DISCLAIMER, assessRisk, computeCapacity, explainCapacity } from "../../src/roomtobreathe/web/js/planning.js";

const vectors = JSON.parse(readFileSync(new URL("../vectors/planning.json", import.meta.url)));

for (const c of vectors.capacity) {
  test(`capacity: ${c.name}`, () => {
    const r = computeCapacity(c.area, c.exits, c.density, c.evac_s);
    delete r.findings;
    assert.deepEqual(r, c.expected);
  });
}

test("capacity arithmetic for 960 m² with exits of 3 m and 2.5 m", () => {
  const lines = explainCapacity(960, [{ width_m: 3 }, { width_m: 2.5 }]);
  assert.deepEqual(lines, [
    "Ground holds 1,920 people: 960 m² × 2 people/m², rounded down.",
    "Exit 1 (level, 3 m): 3 × 82 = 246 people/min.",
    "Exit 2 (level, 2.5 m): 2.5 × 82 = 205 people/min.",
    "All exits: 451 people/min × 8 min = 3,608 people.",
    "Largest flow left out (the exit that passes the most people per minute): 205 people/min × 8 min = 1,640 people.",
    "Safe capacity is 1,640, limited by exits (largest blocked).",
  ]);
});

test("a fractional flow is rounded down and a wider stair can carry less", () => {
  assert.ok(explainCapacity(10000, [{ width_m: 1.2 }]).some((l) => l.includes("rounded down to 787 people.")));
  const mixed = explainCapacity(10000, [{ width_m: 3, stairs: true }, { width_m: 2.5 }]);
  assert.ok(mixed.some((l) => l.includes("198 people/min × 8 min = 1,584 people.")));
});

test("the religious note cites incidents, not deaths", () => {
  const r = assessRisk({
    event_type: "religious", expected_attendance: 1000, safe_capacity: 5000,
    police: 5, marshals: 5, medical_posts: 1, ambulances: 1, exits: 2, fixed_start_or_end: false,
  });
  const text = r.factors.find((f) => f.code === "RELIGIOUS").finding;
  assert.match(text, /Illiyas/);
  assert.match(text, /79%/);
  assert.equal(text.toLowerCase().includes("death"), false);
  assert.equal(DISCLAIMER.startsWith("Decision support, not a permit"), true);
  assert.equal(ASSUMPTIONS.some((s) => s.startsWith("Exit flow.")), true);
});

for (const c of vectors.risk) {
  test(`risk: ${c.name}`, () => {
    const r = assessRisk(c.profile);
    assert.equal(r.score, c.expected.score);
    assert.equal(r.tier, c.expected.tier);
    assert.equal(r.approve, c.expected.approve);
    assert.equal(r.occupancy_ratio, c.expected.occupancy_ratio);
    assert.deepEqual(r.factors.map((f) => f.code), c.expected.codes);
  });
}
