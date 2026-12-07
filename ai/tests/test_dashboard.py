"""Tests for the detailed analysis dashboard (series, trends, period comparison, risk level)."""

from fastapi.testclient import TestClient

from app.analysis.dashboard import build_dashboard
from app.config import ML_API_KEY
from app.main import app
from app.schemas import AnalysisRequest
from tests.test_analysis import RANGE, base_request, d, sessions

client = TestClient(app)


def test_series_has_one_point_per_day_for_every_game():
    res = build_dashboard(base_request())
    ids = [s["gameId"] for s in res["series"]]
    assert {"memory-match", "who-is-this", "my-day", "sounds-of-home"} <= set(ids)
    for s in res["series"]:
        assert [p["date"] for p in s["points"]] == RANGE
    mm = next(s for s in res["series"] if s["gameId"] == "memory-match")
    assert all(p["sessions"] == 1 and p["accuracy"] is not None for p in mm["points"])
    soh = next(s for s in res["series"] if s["gameId"] == "sounds-of-home")
    assert all(p["sessions"] == 0 and p["accuracy"] is None for p in soh["points"])


def test_ability_and_adherence_trends_cover_the_range():
    res = build_dashboard(base_request())
    assert {a["ability"] for a in res["abilityTrend"]} >= {"memory", "recognition"}
    assert all(len(a["points"]) == len(RANGE) for a in res["abilityTrend"])
    first = res["adherenceTrend"][0]
    assert first["date"] == RANGE[0] and first["due"] == 2 and first["missed"] == 1 and first["adherence"] == 0.5


def test_comparison_against_previous_period():
    res = build_dashboard(base_request())
    c = res["comparison"]
    assert c["days"] == 7 and c["previousTo"] == d(-7)
    assert c["current"]["sessions"] == 21  # three games played every day of the range
    assert c["previous"]["sessions"] > 0
    assert c["change"]["sessions"] == c["current"]["sessions"] - c["previous"]["sessions"]


def test_risk_needs_attention_when_several_games_need_focus():
    res = build_dashboard(base_request())
    assert res["risk"]["level"] == "attention"
    assert any("games need focus" in r for r in res["risk"]["reasons"])
    assert res["kpis"]["gamesNeedingFocus"] >= 2


def test_risk_stable_for_steady_play_and_full_adherence():
    earlier = [d(i) for i in range(-20, -7)]
    ss = sessions("memory-match", earlier, 0.80, 5.0) + sessions("memory-match", RANGE, 0.80, 5.0)
    res = build_dashboard(base_request(sessions=ss, reminders=[]))
    assert res["risk"]["level"] == "stable"
    assert res["risk"]["reasons"] == []


def test_dashboard_endpoint_needs_key_and_returns_extras():
    body = base_request().model_dump()
    assert client.post("/analysis/dashboard", json=body).status_code == 401
    res = client.post("/analysis/dashboard", json=body, headers={"X-ML-Key": ML_API_KEY})
    assert res.status_code == 200
    data = res.json()
    assert {"risk", "kpis", "series", "abilityTrend", "adherenceTrend", "comparison", "games", "plan"} <= set(data)


def test_empty_request_does_not_fail():
    res = build_dashboard(AnalysisRequest(patientId="p", today=d(0), dates=RANGE))
    assert res["kpis"]["sessions"] == 0
    assert res["risk"]["level"] in {"stable", "watch"}
