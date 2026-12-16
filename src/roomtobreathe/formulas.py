"""The numbers Room to Breathe shows, written out and cited.

``compute_capacity`` is still the calculation. This module only explains it,
so a person on a phone can see which assumption produced the figure.

Nothing here is a permit, a measurement of a live crowd, or a legal standard.
"""

from __future__ import annotations

from typing import List, Sequence

from .physics import FLOW_LEVEL_PPM_PER_MIN, FLOW_STAIRS_PPM_PER_MIN
from .planning import DEFAULT_EVAC_TARGET_S, DEFAULT_PLANNING_DENSITY, compute_capacity

DISCLAIMER = (
    "Decision support, not a permit and not a measurement of the crowd in front of you. "
    "A person on the ground decides, and should walk the site before relying on a number."
)

# Each sentence is shown in the app and printed by ``roomtobreathe capacity``.
# tests/test_formulas.py checks that the browser copy is this same text.
ASSUMPTIONS: tuple = (
    "Density. The default is 2 people per square metre, which is 0.5 square metres per person, "
    "Fruin walkway level of service E (E is above 0.46 square metres per person). It is a planning "
    "choice. Loss of free movement is nearer 6 to 7 people per square metre, and the critical density "
    "used for a warning defaults to 6.5. Fruin, Pedestrian Planning and Design (1971).",
    "Exit flow. 82 people per metre of clear width per minute on the level, 66 on stairs, drained "
    "over 8 minutes. Guide to Safety at Sports Grounds (the Green Guide), 5th edition (2008) "
    "sections 10.6 and 10.7, taken from BS EN 13200-1. The Sports Grounds Safety Authority still "
    "publishes 82 and 66. These are design maxima for a clear width, not a count of a real queue.",
    "Largest flow left out. The egress limit ignores the exit that passes the most people per minute, "
    "so the number still holds if that opening is blocked. This is a conservative rule of this planner. "
    "It is not a quoted clause of the Green Guide. A single exit is not turned into a capacity of zero; "
    "the missing second exit is reported instead.",
    "Rounding. Area and exit capacities are rounded down to a whole person.",
    "Time to critical. (critical density minus current density) times area, divided by (people entering "
    "per second minus people leaving per second). Nothing is returned if the zone is not filling.",
    "Crowd pressure. Density times the variance of velocity, in 1/s². Helbing, Johansson and "
    "Al-Abideen, Physical Review E 75, 046109 (2007), who saw turbulence above about 0.02.",
    "Walking speed. Weidmann (1993): 1.34 times (1 minus exp(-1.913 times (1/density minus 1/jam "
    "density))) metres per second. Jam density here is 8 people per square metre, not the 5.4 in the "
    "original diagram, because crush crowds pack tighter. Safe capacity does not use this speed.",
    "Checklist. The permit points are not a statute. Religious gatherings were the venue for 79% of "
    "stampedes in Illiyas, Mani, Pradeepkumar and Mohan, International Journal of Disaster Risk "
    "Reduction 5 (2013) 10-18, a review of 34 incidents. That describes that record, not this event.",
)


def _count(n: float) -> str:
    if abs(n - round(n)) < 1e-6:
        return f"{int(round(n)):,}"
    return f"{n:,.1f}"


def explain_capacity(
    usable_area_m2: float,
    exits: Sequence,
    planning_density: float = DEFAULT_PLANNING_DENSITY,
    evac_target_s: float = DEFAULT_EVAC_TARGET_S,
) -> List[str]:
    """Plain arithmetic for one capacity result. The figures are the ones the formula used."""
    report = compute_capacity(usable_area_m2, exits, planning_density, evac_target_s)
    lines = [
        f"Ground holds {_count(report.area_capacity)} people: "
        f"{_count(report.usable_area_m2)} m² × {_count(report.planning_density)} people/m², rounded down."
    ]
    per_min = []
    for i, exit_ in enumerate(exits, 1):
        width = max(0.0, exit_.width_m)
        rate = FLOW_STAIRS_PPM_PER_MIN if exit_.stairs else FLOW_LEVEL_PPM_PER_MIN
        ppm = width * rate
        per_min.append(ppm)
        kind = "stairs" if exit_.stairs else "level"
        lines.append(
            f"Exit {i} ({kind}, {_count(width)} m): {_count(width)} × {_count(rate)} = {_count(ppm)} people/min."
        )
    minutes = evac_target_s / 60.0
    total_ppm = sum(per_min)
    raw = total_ppm * minutes
    shown = _count(report.egress_capacity)
    if abs(raw - report.egress_capacity) < 1e-6:
        lines.append(f"All exits: {_count(total_ppm)} people/min × {_count(minutes)} min = {shown} people.")
    else:
        lines.append(
            f"All exits: {_count(total_ppm)} people/min × {_count(minutes)} min = {_count(raw)}, "
            f"rounded down to {shown} people."
        )
    if not exits:
        lines.append("No exits are defined, so the egress capacity is 0.")
    elif len(exits) == 1:
        lines.append(
            "Only one exit, so leaving the largest flow out would mean nobody can leave. "
            "The figure uses that single exit, and it is flagged."
        )
    else:
        largest = max(per_min)
        kept = total_ppm - largest
        raw_kept = kept * minutes
        shown_kept = _count(report.egress_capacity_largest_blocked)
        if abs(raw_kept - report.egress_capacity_largest_blocked) < 1e-6:
            kept_txt = f"{shown_kept} people."
        else:
            kept_txt = f"{_count(raw_kept)}, rounded down to {shown_kept} people."
        lines.append(
            "Largest flow left out (the exit that passes the most people per minute): "
            f"{_count(kept)} people/min × {_count(minutes)} min = {kept_txt}"
        )
    lines.append(f"Safe capacity is {_count(report.safe_capacity)}, limited by {report.limiting_factor}.")
    return lines
