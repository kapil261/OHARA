"""Detailed analysis dashboard: the full care analysis plus the time series, trends and comparisons
that the dashboard draws as charts.

Everything is still compared with the elder's OWN earlier play. The risk level is a support signal
for the family and health worker, not a diagnosis.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Dict, List, Optional

from app.analysis.engine import _med, _sec_per_answer, analyse, session_score
from app.analysis.profiles import ABILITIES, GAMES, game_title
from app.schemas import AnalysisRequest, AnalysisSession

# Risk thresholds (support signals only).
ADHERENCE_WATCH = 0.85
ADHERENCE_ATTENTION = 0.70
SCORE_DROP_WATCH = 5  # points below the previous period
SCORE_DROP_ATTENTION = 10


def _shift(day: str, days: int) -> str:
    return (date.fromisoformat(day) + timedelta(days=days)).isoformat()


def _avg(values: List[float]) -> Optional[float]:
    return sum(values) / len(values) if values else None


def _round(x: Optional[float], nd: int = 0) -> Optional[float]:
    if x is None:
        return None
    return round(x, nd) if nd else round(x)


def game_series(req: AnalysisRequest, recent: List[AnalysisSession]) -> List[Dict[str, Any]]:
    """Day-by-day accuracy, speed and score for every game, one point per day in the range (None = not played)."""
    by_game_day: Dict[str, Dict[str, List[AnalysisSession]]] = defaultdict(lambda: defaultdict(list))
    for s in recent:
        by_game_day[s.gameId][s.date].append(s)
    out = []
    for gid in list(GAMES.keys()) + sorted(set(by_game_day) - set(GAMES)):
        days = by_game_day.get(gid, {})
        points = []
        for d in req.dates:
            ss = days.get(d, [])
            points.append(
                {
                    "date": d,
                    "sessions": len(ss),
                    "accuracy": _round(_avg([s.accuracy for s in ss]), 2),
                    "secPerAnswer": _round(_avg([_sec_per_answer(s) for s in ss]), 1),
                    "score": _round(_med([session_score(s) for s in ss])) if ss else None,
                }
            )
        out.append({"gameId": gid, "title": game_title(gid), "ability": GAMES.get(gid, {}).get("ability"), "points": points})
    return out


def ability_trend(req: AnalysisRequest, recent: List[AnalysisSession]) -> List[Dict[str, Any]]:
    """Day-by-day score for each ability (average of its games played that day)."""
    by_ability_day: Dict[str, Dict[str, List[float]]] = defaultdict(lambda: defaultdict(list))
    for s in recent:
        ability = GAMES.get(s.gameId, {}).get("ability")
        if ability:
            by_ability_day[ability][s.date].append(session_score(s))
    return [
        {
            "ability": key,
            "label": prof["label"],
            "points": [{"date": d, "score": _round(_avg(by_ability_day[key].get(d, [])))} for d in req.dates],
        }
        for key, prof in ABILITIES.items()
    ]


def adherence_trend(days: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Reminders due, done and missed per day, with the day's adherence."""
    return [
        {
            "date": d["date"],
            "due": d["remindersDue"],
            "done": d["remindersDone"],
            "missed": d["remindersMissed"],
            "adherence": round(d["remindersDone"] / d["remindersDue"], 2) if d["remindersDue"] else None,
        }
        for d in days
    ]


def _period_stats(sessions: List[AnalysisSession]) -> Dict[str, Any]:
    return {
        "sessions": len(sessions),
        "minutes": round(sum(s.durationMs for s in sessions) / 60000.0),
        "score": _round(_med([session_score(s) for s in sessions])) if sessions else None,
        "accuracy": _round(_avg([s.accuracy for s in sessions]), 2),
        "secPerAnswer": _round(_avg([_sec_per_answer(s) for s in sessions]), 1),
        "activeDays": len({s.date for s in sessions}),
    }


def compare_periods(req: AnalysisRequest, sessions: List[AnalysisSession]) -> Dict[str, Any]:
    """This period against the period of the same length just before it."""
    n = len(req.dates)
    start = req.dates[0] if req.dates else req.today
    prev_start = _shift(start, -n)
    current = [s for s in sessions if s.date in set(req.dates)]
    previous = [s for s in sessions if prev_start <= s.date < start]
    cur, prev = _period_stats(current), _period_stats(previous)

    def delta(key: str) -> Optional[float]:
        if cur[key] is None or prev[key] is None:
            return None
        return round(cur[key] - prev[key], 2)

    return {
        "days": n,
        "current": cur,
        "previous": prev,
        "previousFrom": prev_start,
        "previousTo": _shift(start, -1),
        "change": {k: delta(k) for k in ("sessions", "minutes", "score", "accuracy", "secPerAnswer", "activeDays")},
    }


def risk_level(analysis: Dict[str, Any], comparison: Dict[str, Any]) -> Dict[str, Any]:
    """Overall level (stable / watch / attention) with the reasons behind it."""
    attention: List[str] = []
    watch: List[str] = []

    focus = [g["title"] for g in analysis["games"] if g["status"] == "needs_focus"]
    if len(focus) >= 2:
        attention.append(f"{len(focus)} games need focus: {', '.join(focus)}.")
    elif focus:
        watch.append(f"{focus[0]} needs focus.")

    score_change = comparison["change"]["score"]
    if score_change is not None and score_change <= -SCORE_DROP_ATTENTION:
        attention.append(f"Game score fell {abs(round(score_change))} points compared with the previous {comparison['days']} days.")
    elif score_change is not None and score_change <= -SCORE_DROP_WATCH:
        watch.append(f"Game score is {abs(round(score_change))} points lower than the previous {comparison['days']} days.")

    adh = analysis["reminders"].get("adherence")
    if adh is not None and adh < ADHERENCE_ATTENTION:
        attention.append(f"Only {round(adh * 100)}% of reminders were done.")
    elif adh is not None and adh < ADHERENCE_WATCH:
        watch.append(f"{round(adh * 100)}% of reminders were done.")

    if analysis["inactivity"]["status"] == "inactive":
        attention.append("No activity for several hours today.")
    elif analysis["inactivity"]["status"] == "quiet":
        watch.append("Quieter than usual today.")

    if analysis["overall"]["trend"] == "down":
        watch.append("Overall game scores are below their own usual.")

    level = "attention" if attention else "watch" if watch else "stable"
    label = {"stable": "Stable", "watch": "Keep an eye on", "attention": "Needs attention"}[level]
    summary = {
        "stable": "Nothing unusual compared with their own usual.",
        "watch": "A few changes worth keeping an eye on.",
        "attention": "Some changes are worth discussing with the care team or a doctor.",
    }[level]
    return {"level": level, "label": label, "summary": summary, "reasons": attention + watch}


def build_dashboard(req: AnalysisRequest) -> Dict[str, Any]:
    """The full analysis plus the dashboard extras (series, trends, comparison, risk, key figures)."""
    analysis = analyse(req)
    sessions = sorted(req.sessions, key=lambda s: (s.date, s.minute))
    recent = [s for s in sessions if s.date in set(req.dates)]
    comparison = compare_periods(req, sessions)
    days = analysis["days"]
    active_days = sum(1 for d in days if d["active"])
    played = [g for g in analysis["games"] if g["score"] is not None]
    return {
        **analysis,
        "risk": risk_level(analysis, comparison),
        "kpis": {
            "score": analysis["overall"]["score"],
            "usualScore": analysis["overall"]["usualScore"],
            "adherence": analysis["reminders"].get("adherence"),
            "activeDays": active_days,
            "rangeDays": len(req.dates),
            "minutes": sum(d["minutes"] for d in days),
            "sessions": len(recent),
            "gamesPlayed": len(played),
            "gamesNeedingFocus": sum(1 for g in analysis["games"] if g["status"] == "needs_focus"),
        },
        "series": game_series(req, recent),
        "abilityTrend": ability_trend(req, recent),
        "adherenceTrend": adherence_trend(days),
        "comparison": comparison,
    }
