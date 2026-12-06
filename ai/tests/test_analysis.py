"""Tests for the care analysis engine (per game, per ability, routine, inactivity, plan)."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.analysis.engine import analyse
from app.config import ML_API_KEY
from app.main import app
from app.schemas import AnalysisRequest, AnalysisReminder, AnalysisSession

client = TestClient(app)
TODAY = date(2026, 12, 6)


def d(offset: int) -> str:
    return (TODAY + timedelta(days=offset)).isoformat()


RANGE = [d(i) for i in range(-6, 1)]


def sessions(game: str, days, accuracy: float, sec: float, level: int = 2, hints: int = 0, minute: int = 10 * 60):
    return [
        AnalysisSession(gameId=game, level=level, accuracy=accuracy + (0.01 if i % 2 else -0.01), responseTimeMs=sec * 1000 + (i % 3) * 100,
                        hintsUsed=hints, rounds=6, durationMs=6 * 60000, date=day, minute=minute)
        for i, day in enumerate(days)
    ]


def base_request(**over) -> AnalysisRequest:
    earlier = [d(i) for i in range(-20, -7)]
    ss = (
        sessions("memory-match", earlier, 0.80, 5.0)
        + sessions("memory-match", RANGE, 0.90, 4.5, level=3)  # better than usual
        + sessions("who-is-this", earlier, 0.85, 4.0)
        + sessions("who-is-this", RANGE, 0.60, 4.2, hints=2)  # accuracy dropped, more hints
        + sessions("my-day", earlier, 0.80, 6.0, minute=16 * 60)
        + sessions("my-day", RANGE, 0.79, 9.5, minute=16 * 60)  # much slower
        # sounds-of-home: only earlier play, nothing in range
        + sessions("sounds-of-home", earlier, 0.80, 6.0)
    )
    reminders = []
    for day in RANGE:
        reminders.append(AnalysisReminder(title="Morning medicine", kind="MEDICINE", date=day, dueMinute=8 * 60, status="DONE", doneMinute=8 * 60 + 5, delayMinutes=5))
        reminders.append(AnalysisReminder(title="Evening medicine", kind="MEDICINE", date=day, dueMinute=20 * 60,
                                          status="MISSED" if day in RANGE[:3] else ("PENDING" if day == d(0) else "DONE"), doneMinute=20 * 60 + 30, delayMinutes=30))
    data = dict(patientId="p1", name="Bina", today=d(0), nowMinute=15 * 60, dates=RANGE, sessions=ss, reminders=reminders,
                minutesSinceLastActivity=60, activityBaselineMinutes=16)
    data.update(over)
    return AnalysisRequest(**data)


def game(res, gid):
    return next(g for g in res["games"] if g["gameId"] == gid)


def test_flags_weak_game_by_accuracy_drop_and_hints():
    res = analyse(base_request())
    g = game(res, "who-is-this")
    assert g["status"] == "needs_focus"
    assert "accuracy" in g["focusReasons"] and "hints" in g["focusReasons"]
    assert abs(g["usualAccuracy"] - 0.85) <= 0.011 and g["accuracy"] < 0.65
    assert g["ability"] == "recognition"


def test_flags_slower_than_usual_game():
    g = game(analyse(base_request()), "my-day")
    assert g["status"] == "needs_focus"
    assert g["focusReasons"] == ["speed"]
    assert g["slowerByPct"] >= 50
    assert any("slower than the usual" in f for f in g["findings"])


def test_strength_and_not_played():
    res = analyse(base_request())
    assert game(res, "memory-match")["status"] == "strong"
    assert game(res, "sounds-of-home")["status"] == "not_played"
    assert any("Memory Match" in s for s in res["strengths"])
    assert any(r.get("gameId") == "sounds-of-home" for r in res["recommendations"])


def test_establishing_without_baseline():
    req = base_request(sessions=sessions("memory-match", RANGE, 0.8, 5.0))
    g = game(analyse(req), "memory-match")
    assert g["status"] == "establishing"
    assert g["usualAccuracy"] is None


def test_abilities_include_daily_routine():
    res = analyse(base_request())
    abilities = {a["ability"]: a for a in res["abilities"]}
    assert abilities["recognition"]["status"] == "needs_focus"
    assert abilities["memory"]["status"] == "strong"
    assert abilities["daily_living"]["score"] is not None


def test_reminders_by_kind_and_most_missed():
    rem = analyse(base_request())["reminders"]
    med = next(k for k in rem["byKind"] if k["kind"] == "MEDICINE")
    assert med["missed"] == 3
    # Today's 8 PM reminder is not due yet at 3 PM, so it is not counted.
    assert med["due"] == 13
    assert rem["mostMissed"][0]["title"] == "Evening medicine"
    assert rem["missedByPeriod"] == {"evening": 3}


def test_days_timeline_and_today():
    res = analyse(base_request())
    assert [x["date"] for x in res["days"]] == RANGE
    day = res["days"][-1]
    assert day["sessions"] == 3 and day["minutes"] == 18
    assert set(day["minutesByGame"]) == {"memory-match", "who-is-this", "my-day"}
    kinds = [i["type"] for i in res["today"]]
    assert "game" in kinds and "reminder" in kinds
    assert [i["minute"] for i in res["today"]] == sorted(i["minute"] for i in res["today"])
    assert res["today"][-1]["status"] == "upcoming"


def test_inactivity_bands():
    assert analyse(base_request(minutesSinceLastActivity=30))["inactivity"]["status"] == "active"
    assert analyse(base_request(minutesSinceLastActivity=4 * 60))["inactivity"]["status"] == "quiet"
    inactive = analyse(base_request(minutesSinceLastActivity=7 * 60))
    assert inactive["inactivity"]["status"] == "inactive"
    assert inactive["recommendations"][0]["area"] == "activity"
    # Outside waking hours a long gap is only "quiet" (they may be asleep).
    assert analyse(base_request(minutesSinceLastActivity=9 * 60, nowMinute=23 * 60))["inactivity"]["status"] == "quiet"


def test_plan_warms_up_practises_weak_and_ends_on_a_win():
    plan = analyse(base_request())["plan"]
    steps = plan["steps"]
    assert steps[0]["gameId"] == "memory-match"
    assert steps[-1]["gameId"] == "memory-match"
    practised = {s["gameId"] for s in steps[1:-1]}
    assert practised & {"who-is-this", "my-day"}
    assert 10 <= plan["totalMinutes"] <= 30


def test_best_time_of_day():
    ss = sessions("memory-match", RANGE, 0.88, 5.0, minute=9 * 60) + sessions("memory-match", RANGE, 0.62, 6.0, minute=19 * 60)
    eng = analyse(base_request(sessions=ss))["engagement"]
    assert eng["bestPeriod"] == "morning"
    assert eng["gameDays"] == 7
    # Too little difference between periods -> no "best time" claim.
    flat = sessions("memory-match", RANGE, 0.80, 5.0, minute=9 * 60) + sessions("memory-match", RANGE, 0.79, 5.0, minute=19 * 60)
    assert analyse(base_request(sessions=flat))["engagement"]["bestPeriod"] is None


def test_empty_patient():
    res = analyse(AnalysisRequest(patientId="p", today=d(0), dates=RANGE))
    assert res["overall"]["trend"] == "no data"
    assert all(g["status"] == "not_played" for g in res["games"])
    assert res["plan"]["steps"]


def test_analysis_endpoint_requires_key_and_returns_report():
    body = base_request().model_dump()
    assert client.post("/analysis", json=body).status_code == 401
    res = client.post("/analysis", json=body, headers={"X-ML-Key": ML_API_KEY})
    assert res.status_code == 200
    data = res.json()
    assert {"games", "abilities", "days", "today", "strengths", "weakPoints", "recommendations", "plan"} <= set(data)
