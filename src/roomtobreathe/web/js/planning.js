// Offline planning logic: a mirror of src/roomtobreathe/planning.py.
// Runs in the browser with no server, so a temple committee or district
// officer can plan on a phone with no internet. Both implementations are
// checked against tests/vectors/planning.json.

export const FLOW_LEVEL = 82; // persons per metre width per minute (Green Guide, 5th ed. §§10.6–10.7)
export const FLOW_STAIRS = 66;

// Same sentences as roomtobreathe.formulas. tests/test_formulas.py checks they match.
export const DISCLAIMER = "Decision support, not a permit and not a measurement of the crowd in front of you. A person on the ground decides, and should walk the site before relying on a number.";

export const ASSUMPTIONS = [
  "Density. The default is 2 people per square metre, which is 0.5 square metres per person, Fruin walkway level of service E (E is above 0.46 square metres per person). It is a planning choice. Loss of free movement is nearer 6 to 7 people per square metre, and the critical density used for a warning defaults to 6.5. Fruin, Pedestrian Planning and Design (1971).",
  "Exit flow. 82 people per metre of clear width per minute on the level, 66 on stairs, drained over 8 minutes. Guide to Safety at Sports Grounds (the Green Guide), 5th edition (2008) sections 10.6 and 10.7, taken from BS EN 13200-1. The Sports Grounds Safety Authority still publishes 82 and 66. These are design maxima for a clear width, not a count of a real queue.",
  "Largest flow left out. The egress limit ignores the exit that passes the most people per minute, so the number still holds if that opening is blocked. This is a conservative rule of this planner. It is not a quoted clause of the Green Guide. A single exit is not turned into a capacity of zero; the missing second exit is reported instead.",
  "Rounding. Area and exit capacities are rounded down to a whole person.",
  "Time to critical. (critical density minus current density) times area, divided by (people entering per second minus people leaving per second). Nothing is returned if the zone is not filling.",
  "Crowd pressure. Density times the variance of velocity, in 1/s². Helbing, Johansson and Al-Abideen, Physical Review E 75, 046109 (2007), who saw turbulence above about 0.02.",
  "Walking speed. Weidmann (1993): 1.34 times (1 minus exp(-1.913 times (1/density minus 1/jam density))) metres per second. Jam density here is 8 people per square metre, not the 5.4 in the original diagram, because crush crowds pack tighter. Safe capacity does not use this speed.",
  "Checklist. The permit points are not a statute. Religious gatherings were the venue for 79% of stampedes in Illiyas, Mani, Pradeepkumar and Mohan, International Journal of Disaster Risk Reduction 5 (2013) 10-18, a review of 34 incidents. That describes that record, not this event.",
];

export function countLabel(n) {
  if (!Number.isFinite(n)) return "-";
  if (Math.abs(n - Math.round(n)) < 1e-6) return Math.round(n).toLocaleString("en-US");
  return n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function explainCapacity(usableArea, exits, planningDensity = 2.0, evacTargetS = 480) {
  const cap = computeCapacity(usableArea, exits, planningDensity, evacTargetS);
  const lines = [
    `Ground holds ${countLabel(cap.area_capacity)} people: ${countLabel(cap.usable_area_m2)} m² × ${countLabel(cap.planning_density)} people/m², rounded down.`,
  ];
  const perMin = exits.map((e) => Math.max(0, e.width_m) * (e.stairs ? FLOW_STAIRS : FLOW_LEVEL));
  exits.forEach((e, i) => {
    const width = Math.max(0, e.width_m);
    const rate = e.stairs ? FLOW_STAIRS : FLOW_LEVEL;
    const kind = e.stairs ? "stairs" : "level";
    lines.push(`Exit ${i + 1} (${kind}, ${countLabel(width)} m): ${countLabel(width)} × ${countLabel(rate)} = ${countLabel(perMin[i])} people/min.`);
  });
  const total = perMin.reduce((a, b) => a + b, 0);
  const minutes = evacTargetS / 60;
  const raw = total * minutes;
  const shown = countLabel(cap.egress_capacity);
  lines.push(Math.abs(raw - cap.egress_capacity) < 1e-6
    ? `All exits: ${countLabel(total)} people/min × ${countLabel(minutes)} min = ${shown} people.`
    : `All exits: ${countLabel(total)} people/min × ${countLabel(minutes)} min = ${countLabel(raw)}, rounded down to ${shown} people.`);
  if (exits.length === 0) {
    lines.push("No exits are defined, so the egress capacity is 0.");
  } else if (exits.length === 1) {
    lines.push("Only one exit, so leaving the largest flow out would mean nobody can leave. The figure uses that single exit, and it is flagged.");
  } else {
    const largest = Math.max(...perMin);
    const kept = total - largest;
    const rawKept = kept * minutes;
    const shownKept = countLabel(cap.egress_capacity_largest_blocked);
    const keptTxt = Math.abs(rawKept - cap.egress_capacity_largest_blocked) < 1e-6
      ? `${shownKept} people.`
      : `${countLabel(rawKept)}, rounded down to ${shownKept} people.`;
    lines.push(`Largest flow left out (the exit that passes the most people per minute): ${countLabel(kept)} people/min × ${countLabel(minutes)} min = ${keptTxt}`);
  }
  lines.push(`Safe capacity is ${countLabel(cap.safe_capacity)}, limited by ${cap.limiting_factor}.`);
  return lines;
}

const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function disclaimerHtml() {
  return `<p class="disclaimer">${escHtml(DISCLAIMER)}</p>`;
}

export function workingsHtml(lines, assumptions = ASSUMPTIONS) {
  const items = (lines || []).map((l) => `<li>${escHtml(l)}</li>`).join("");
  const notes = (assumptions || []).map((l) => `<li>${escHtml(l)}</li>`).join("");
  return `<details class="workings"><summary>How this number was calculated</summary>
    <ol>${items}</ol>
    <ul class="assume">${notes}</ul></details>`;
}

const fmt = (n) => n.toLocaleString("en-US");

// Same rule as floor_people in planning.py: ignore float dust within a millionth of a person.
function floorPeople(value) {
  if (!(value > 0)) return 0;
  return Math.floor(value + 1e-6);
}

export function exitFlowPps(e) {
  return Math.max(0, e.width_m) * (e.stairs ? FLOW_STAIRS : FLOW_LEVEL) / 60;
}

export function computeCapacity(usableArea, exits, planningDensity = 2.0, evacTargetS = 480) {
  const findings = [];
  const areaCap = floorPeople(Math.max(0, usableArea) * planningDensity);
  const flows = exits.map(exitFlowPps).sort((a, b) => b - a);
  const totalFlow = flows.reduce((a, b) => a + b, 0);
  const egressCap = floorPeople(totalFlow * evacTargetS);
  const reduced = flows.length > 1 ? flows.slice(1).reduce((a, b) => a + b, 0) : 0;
  const egressBlocked = floorPeople(reduced * evacTargetS);

  if (exits.length === 0) findings.push("No exits defined: the venue cannot be evacuated.");
  else if (exits.length === 1)
    findings.push("Single exit: if it is blocked nobody can leave. Add at least one more " +
      "independent exit, on a different side of the venue.");

  const pick = (c) => c.reduce((m, x) => (x[0] < m[0] ? x : m));
  let [safe, limiting] = pick([[areaCap, "area"], [egressBlocked, "exits (largest blocked)"]]);
  if (exits.length === 1)
    [safe, limiting] = pick([[areaCap, "area"], [egressCap, "single exit (no redundancy)"]]);
  if (limiting.startsWith("exits") || limiting.startsWith("single"))
    findings.push(`Exits limit capacity to ${fmt(safe)} although the ground holds ${fmt(areaCap)}. ` +
      "Widening exits raises the safe capacity.");
  const evac = totalFlow > 0 ? Math.round((safe / totalFlow) * 10) / 10 : null;
  return {
    usable_area_m2: Math.round(usableArea * 100) / 100,
    planning_density: planningDensity,
    area_capacity: areaCap,
    egress_capacity: egressCap,
    egress_capacity_largest_blocked: egressBlocked,
    safe_capacity: safe,
    limiting_factor: limiting,
    evac_time_at_safe_capacity_s: evac,
    findings,
  };
}

const perThousand = (n, att) => (att > 0 ? (n * 1000) / att : Infinity);

export const PROFILE_DEFAULTS = {
  police: 0, marshals: 0, medical_posts: 0, ambulances: 0, exits: 1, night: false,
  weather: "clear", terrain: [], free_distribution: false, vip_or_celebrity: false,
  fixed_start_or_end: true, past_incidents_at_site: 0, elderly_or_children_share: 0,
  live_monitoring: false,
};

export function assessRisk(profile) {
  const p = { ...PROFILE_DEFAULTS, ...profile };
  const f = [];
  const add = (code, points, finding, recommendation) => f.push({ code, points, finding, recommendation });

  const ratio = p.safe_capacity > 0 ? p.expected_attendance / p.safe_capacity : Infinity;
  let blocker = false;
  if (ratio > 1.0) {
    blocker = true;
    add("OVER_CAPACITY", 40,
      `Expected attendance is ${ratio.toFixed(1)}x the safe capacity (${fmt(p.expected_attendance)} vs ${fmt(p.safe_capacity)}).`,
      "Reduce attendance with timed or ticketed entry, add a second venue or day, or enlarge the site and its exits. Do not approve at this size.");
  } else if (ratio > 0.85) {
    add("NEAR_CAPACITY", 15, `Expected attendance is ${Math.round(ratio * 100)}% of safe capacity.`,
      "Use entry counting with a hard stop at 100% and have overflow holding areas ready.");
  }
  const types = ["religious", "entertainment", "political", "sports", "other"];
  if (p.event_type === "religious")
    add("RELIGIOUS", 8, "Religious gatherings were the venue for 79% of stampedes in a review of India (Illiyas et al., 2013; 34 incidents). That is a record of past events, not a forecast for this one.",
      "Plan for long dwell times, mixed ages and sacred focal points.");
  else if (!types.includes(p.event_type))
    add("UNKNOWN_TYPE", 3, `Unknown event type '${p.event_type}'.`, "Classify the event.");

  const police = perThousand(p.police, p.expected_attendance);
  if (police < 1.0) add("LOW_POLICE", 12, `Only ${police.toFixed(2)} police per 1,000 attendees.`,
    "Increase deployment, or reduce attendance to match available personnel.");
  const marshals = perThousand(p.marshals, p.expected_attendance);
  if (marshals < 2.0) add("LOW_MARSHALS", 8, `Only ${marshals.toFixed(2)} trained marshals/volunteers per 1,000 attendees.`,
    "Recruit and brief volunteers, with at least one at every choke point and gate.");
  if (p.medical_posts === 0) add("NO_MEDICAL", 8, "No medical post planned.",
    "Set up first-aid posts with triage tags and a casualty register.");
  if (p.ambulances === 0 && p.expected_attendance >= 5000)
    add("NO_AMBULANCE", 5, "No ambulance on standby for a large crowd.",
      "Stage ambulances with clear, protected access routes.");
  if (p.exits <= 1) add("SINGLE_EXIT", 15, "Only one exit.",
    "Add independent exits on different sides, and keep them unlocked and staffed.");
  if (p.free_distribution) add("FREE_DISTRIBUTION", 12, "Free items (prasad, food, gifts) cause rushes and sudden surges.",
    "Distribute at several points, in queues, away from the main flow and away from exits.");
  if (p.vip_or_celebrity) add("VIP", 8, "VIP or celebrity arrival concentrates the crowd.",
    "Announce the schedule in advance, use barriers, and never change the route at short notice.");
  if (p.fixed_start_or_end) add("SURGE_TIMES", 5, "Everyone arrives or leaves at the same time.",
    "Stagger entry and exit, open all gates before the end, and hold back flow at entrances.");
  if (p.night) add("NIGHT", 4, "Night-time event.", "Provide lighting with backup power at all paths and exits.");
  if (p.weather === "rain" || p.weather === "storm")
    add("RAIN", 8, `Weather: ${p.weather}. Slips on mud and people crowding for shelter.`,
      "Lay matting or gravel, and plan for sheltering and slower walking speeds.");
  else if (p.weather === "heat") add("HEAT", 5, "Heat stress lowers tolerance to crowding.", "Provide water points and shade.");
  for (const t of p.terrain)
    if (["mud", "slope", "riverbank", "steps", "dead_end"].includes(t))
      add(`TERRAIN_${t.toUpperCase()}`, 5, `Hazardous terrain: ${t}.`,
        "Fix the ground, or remove that area from the usable area.");
  if (p.past_incidents_at_site > 0)
    add("HISTORY", Math.min(20, 10 * p.past_incidents_at_site),
      `${p.past_incidents_at_site} previous crowd incident(s) at this site.`,
      "Repeat incidents happen at the same sites. Review the earlier after-action reports.");
  if (p.elderly_or_children_share >= 0.3) add("VULNERABLE", 5, "Large share of elderly people or children.",
    "Use lower planning densities and give vulnerable groups separate queues.");
  if (!p.live_monitoring && p.expected_attendance >= 10000)
    add("NO_MONITORING", 6, "No live density monitoring for a large crowd.",
      "Deploy Room to Breathe live monitoring (Tier 1+) or at least gate counting (Tier 0).");

  const score = Math.min(100, f.reduce((s, x) => s + x.points, 0));
  const tier = score >= 60 ? "SEVERE" : score >= 40 ? "HIGH" : score >= 20 ? "MODERATE" : "LOW";
  const approve = blocker ? "do_not_approve"
    : (tier === "HIGH" || tier === "SEVERE") ? "approve_with_conditions" : "approve";
  f.sort((a, b) => b.points - a.points);
  return {
    score, tier, approve,
    occupancy_ratio: Number.isFinite(ratio) ? Math.round(ratio * 1000) / 1000 : -1,
    factors: f,
  };
}
