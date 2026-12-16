# Room to Breathe

A phone can say whether a ground can hold the crowd you expect, and what to change before the gates open. People in a crush die because they cannot breathe. The number this tool gives is a planning estimate, not a permit.

**Try it:** [abhieq31.github.io/roomtobreathe](https://abhieq31.github.io/roomtobreathe/)

![Crowd routes, road closures and team posts around a stadium](docs/img/overview.jpg)

## Quickstart

In a browser, find the venue, type how many people are coming, and press **Check my event**. It runs on the phone. Nothing you draw is uploaded.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -e .
roomtobreathe capacity --area 960 --exit 3 --exit 2.5
```

That example is **1,640 people**. The ground holds 1,920 at 2 people/m². The two exits drain 3,608 people in 8 minutes, and 1,640 if the larger flow is left out. The exits set the limit. `tests/test_formulas.py` recomputes it.

![Phone screen of the permit check: safe capacity, and the control that opens the arithmetic](docs/img/capacity-phone.png)

Live cameras, when you run them on a computer at the venue, are in [docs/DEPLOY.md](docs/DEPLOY.md).

## How it works

Safe capacity is the lower of:

- usable area × planning density, default **2 people/m²**, rounded down
- exit flow × **8 minutes**, after leaving out the exit that passes the most people per minute

Exit flow is **82 people per metre of clear width per minute** on the level and **66 on stairs** (Guide to Safety at Sports Grounds, 5th edition §§10.6–10.7; the Sports Grounds Safety Authority still publishes these rates). The 8 minutes is that guide's normal egress time. Leaving an exit out is this planner's rule, so the figure still holds if that opening is blocked. It is not a quoted clause of the Green Guide.

Time until a critical density, default 6.5 people/m², is `(critical − now) × area / (people in per second − people out per second)`. Crowd pressure is density × variance of speed (Helbing, Johansson and Al-Abideen, Physical Review E, 2007). The permit checklist is a point list, not a statute.

The same sentences, with the arithmetic filled in, are under **How this number was calculated** in the app and in `roomtobreathe capacity`.

## Limitations

- Not a permit, not a measurement of the crowd in front of you, and not medical or legal advice. A person decides, after walking the site.
- 2 people/m² is a planning choice near Fruin walkway level of service E (0.5 m² per person). It is not a crush threshold. This tool treats about 6.5 people/m² as critical, and a venue can change that. Sources disagree.
- The flow rates assume a clear width and a crowd that can still walk, in conditions close to those the Green Guide was written for. Mud, darkness, children, and a crowd already at a standstill move less.
- One exit is flagged. It is not silently given a capacity of zero.
- The default camera model misses people in the densest scenes. The measured errors are in [docs/vision.md](docs/vision.md). Use a gate count as well. The gate counter counts taps on that phone.
- Street plans use OpenStreetMap and can be wrong. Check them on the ground.
- Religious gatherings were the venue for 79% of stampedes in Illiyas et al., *International Journal of Disaster Risk Reduction* (2013), a review of 34 incidents. That describes that record. It is not a forecast for your event.

## Develop

```bash
pip install -e ".[dev]"
pytest
node --test tests/js/*.test.mjs
ruff check src tests
```

Apache-2.0. What the project will not do is in [ETHICS.md](ETHICS.md).
