"""Care analysis engine: per-game and per-ability performance, daily routine, reminders and inactivity.

Every judgement compares the elder with their OWN earlier play (personal baseline), never with other people.
A game-specific reference pace is shown only as a secondary hint. Outputs are support signals for the
family and health worker; they are not a diagnosis.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from statistics import median
from typing import Any, Dict, List, Optional, Sequence

import numpy as np

from app.analysis.profiles import ABILITIES, GAMES, KIND_LABEL, game_title
from app.schemas import AnalysisRequest, AnalysisReminder, AnalysisSession

# A game needs this many earlier sessions before we compare it with its own usual.
MIN_GAME_BASELINE = 3
# Accuracy drop (absolute) and z-score that count as "needs focus".
ACC_DROP_FOCUS = 0.08
Z_FOCUS = 1.5
ACC_STD_FLOOR = 0.05
# Answering this much slower than usual counts as "slower than usual".
SLOWER_FOCUS = 0.25
RT_STD_FLOOR_MS = 500.0
# Absolute floors that need focus even before a baseline exists.
LOW_ACCURACY = 0.60
MANY_HINTS = 2.0
# Inactivity bands (waking hours without any interaction).
QUIET_MINUTES = 3 * 60
INACTIVE_MINUTES = 6 * 60

PERIODS = (("morning", 5 * 60, 12 * 60), ("afternoon", 12 * 60, 17 * 60), ("evening", 17 * 60, 22 * 60))


def _period(minute: int) -> str:
    for name, start, end in PERIODS:
        if start <= minute < end:
            return name
    return "night"


def _clock(minute: Optional[int]) -> Optional[str]:
    if minute is None:
        return None
    h, m = divmod(int(minute), 60)
    suffix = "AM" if h < 12 else "PM"
    return f"{(h % 12) or 12}:{m:02d} {suffix}"


def _med(values: Sequence[float]) -> Optional[float]:
    return float(median(values)) if values else None


def _std(values: Sequence[float]) -> float:
    return float(np.std(values, ddof=1)) if len(values) >= 2 else 0.0


def _pct(x: Optional[float]) -> Optional[int]:
    return None if x is None else int(round(x * 100))


def session_score(s: AnalysisSession) -> float:
    """Accuracy weighted by level (same formula as the backend): level 1 = 80% weight ... level 5 = 100%."""
    weight = 0.75 + 0.05 * min(5, max(1, s.level))
    return min(1.0, max(0.0, s.accuracy)) * weight * 100


def _sec_per_answer(s: AnalysisSession) -> float:
    return s.responseTimeMs / 1000.0


# --------------------------------------------------------------------------------------------
# Per game
# --------------------------------------------------------------------------------------------


def analyse_game(game_id: str, recent: List[AnalysisSession], earlier: List[AnalysisSession], days: int) -> Dict[str, Any]:
    prof = GAMES.get(game_id)
    ability = prof["ability"] if prof else "memory"
    ref_sec = prof["reference_sec_per_answer"] if prof else None
    out: Dict[str, Any] = {
        "gameId": game_id,
        "title": game_title(game_id),
        "ability": ability,
        "abilityLabel": ABILITIES[ability]["label"],
        "trains": prof["trains"] if prof else "",
        "sessions": len(recent),
        "minutes": round(sum(s.durationMs for s in recent) / 60000.0),
        "referenceSecPerAnswer": ref_sec,
        "findings": [],
    }
    if not recent:
        out.update(
            status="not_played",
            score=None,
            usualScore=round(_med([session_score(s) for s in earlier])) if len(earlier) >= MIN_GAME_BASELINE else None,
            accuracy=None,
            usualAccuracy=None,
            secPerAnswer=None,
            usualSecPerAnswer=None,
            slowerByPct=None,
            hintsPerSession=None,
            level=earlier[-1].level if earlier else None,
            levelChange=0,
        )
        out["findings"].append(f"Not played in the last {days} days.")
        return out

    acc = [s.accuracy for s in recent]
    sec = [_sec_per_answer(s) for s in recent]
    hints = [s.hintsUsed for s in recent]
    r_acc, r_sec, r_hints = _med(acc), _med(sec), float(np.mean(hints))
    score = _med([session_score(s) for s in recent])
    level_now = recent[-1].level
    has_base = len(earlier) >= MIN_GAME_BASELINE

    u_acc = u_sec = u_score = None
    acc_z = rt_z = 0.0
    slower = None
    level_change = 0
    if has_base:
        e_acc = [s.accuracy for s in earlier]
        e_sec = [_sec_per_answer(s) for s in earlier]
        u_acc, u_sec = _med(e_acc), _med(e_sec)
        u_score = _med([session_score(s) for s in earlier])
        acc_z = (u_acc - r_acc) / max(_std(e_acc), ACC_STD_FLOOR)
        rt_z = (r_sec - u_sec) * 1000.0 / max(_std(e_sec) * 1000.0, RT_STD_FLOOR_MS)
        slower = (r_sec - u_sec) / u_sec if u_sec else None
        level_change = int(round(np.mean([s.level for s in recent]) - np.mean([s.level for s in earlier])))

    f: List[str] = out["findings"]
    reasons_focus: List[str] = []
    if has_base and u_acc is not None and acc_z >= Z_FOCUS and (u_acc - r_acc) >= ACC_DROP_FOCUS:
        reasons_focus.append("accuracy")
        f.append(f"Gets {_pct(r_acc)}% right on the first try, down from a usual {_pct(u_acc)}%.")
    if has_base and slower is not None and slower >= SLOWER_FOCUS and rt_z >= Z_FOCUS:
        reasons_focus.append("speed")
        f.append(f"Takes {r_sec:.1f}s per answer, {round(slower * 100)}% slower than the usual {u_sec:.1f}s.")
    if r_acc < LOW_ACCURACY:
        reasons_focus.append("low")
        if "accuracy" not in reasons_focus:
            f.append(f"Finds it hard right now: {_pct(r_acc)}% right on the first try.")
    if r_hints >= MANY_HINTS:
        reasons_focus.append("hints")
        f.append(f"Needs about {r_hints:.1f} hints per game.")

    if has_base and u_acc is not None and r_acc - u_acc >= 0.05:
        f.append(f"Improving: {_pct(r_acc)}% right vs a usual {_pct(u_acc)}%.")
    if has_base and slower is not None and slower <= -0.10:
        f.append(f"Answering faster than usual ({r_sec:.1f}s vs {u_sec:.1f}s).")
    if level_change > 0:
        f.append(f"Moved up to level {level_now}.")
    elif level_change < 0:
        f.append(f"Level eased down to {level_now} so it stays enjoyable.")
    if ref_sec and r_sec > ref_sec * 1.5 and "speed" not in reasons_focus:
        f.append(f"Unhurried pace: {r_sec:.1f}s per answer (a calm pace for this game is about {ref_sec:.0f}s).")

    if reasons_focus:
        status = "needs_focus"
    elif not has_base:
        status = "establishing"
    elif (r_acc >= 0.85 and (slower is None or slower <= 0.05)) or (u_acc is not None and r_acc - u_acc >= 0.05) or level_change > 0:
        status = "strong"
    else:
        status = "steady"
    if status == "strong" and not f:
        usual = f" (usual {_pct(u_acc)}%)" if u_acc is not None else ""
        f.append(f"Accurate and confident: {_pct(r_acc)}% right on the first try{usual}, {r_sec:.1f}s per answer.")
    if status == "steady" and not f:
        f.append("Playing at the usual level.")
    if status == "establishing" and not f:
        f.append(f"Still learning the usual level ({len(earlier)} earlier game{'s' if len(earlier) != 1 else ''}; needs {MIN_GAME_BASELINE}).")

    out.update(
        status=status,
        focusReasons=reasons_focus,
        score=round(score) if score is not None else None,
        usualScore=round(u_score) if u_score is not None else None,
        accuracy=round(r_acc, 2),
        usualAccuracy=round(u_acc, 2) if u_acc is not None else None,
        secPerAnswer=round(r_sec, 1),
        usualSecPerAnswer=round(u_sec, 1) if u_sec is not None else None,
        slowerByPct=round(slower * 100) if slower is not None else None,
        hintsPerSession=round(r_hints, 1),
        level=level_now,
        levelChange=level_change,
        consistency=round(1 - min(1.0, _std(acc) / 0.25), 2) if len(acc) >= 2 else None,
        accuracyZ=round(acc_z, 2),
        speedZ=round(rt_z, 2),
    )
    return out


# --------------------------------------------------------------------------------------------
# Days, engagement, reminders, inactivity
# --------------------------------------------------------------------------------------------


def analyse_days(req: AnalysisRequest, recent: List[AnalysisSession]) -> List[Dict[str, Any]]:
    by_day: Dict[str, List[AnalysisSession]] = defaultdict(list)
    for s in recent:
        by_day[s.date].append(s)
    rem_by_day: Dict[str, List[AnalysisReminder]] = defaultdict(list)
    for r in req.reminders:
        rem_by_day[r.date].append(r)

    out = []
    for d in req.dates:
        ss = by_day.get(d, [])
        rr = rem_by_day.get(d, [])
        due = [r for r in rr if d < req.today or r.dueMinute <= req.nowMinute or r.status != "PENDING"]
        minutes_by_game: Dict[str, int] = defaultdict(int)
        for s in ss:
            minutes_by_game[s.gameId] += round(s.durationMs / 60000.0)
        touch = [s.minute for s in ss] + [r.doneMinute for r in rr if r.status == "DONE" and r.doneMinute is not None]
        out.append(
            {
                "date": d,
                "minutes": int(sum(minutes_by_game.values())),
                "minutesByGame": dict(minutes_by_game),
                "sessions": len(ss),
                "score": round(_med([session_score(s) for s in ss])) if ss else None,
                "remindersDue": len(due),
                "remindersDone": sum(1 for r in due if r.status == "DONE"),
                "remindersMissed": sum(1 for r in due if r.status == "MISSED"),
                "firstActive": _clock(min(touch)) if touch else None,
                "lastActive": _clock(max(touch)) if touch else None,
                "active": bool(touch),
            }
        )
    return out


def analyse_engagement(req: AnalysisRequest, recent: List[AnalysisSession], days: List[Dict[str, Any]]) -> Dict[str, Any]:
    n = len(days)
    total = sum(d["minutes"] for d in days)
    # Today is still in progress, so the average uses full days only when there are any.
    full = [d for d in days if d["date"] != req.today] or days
    avg = sum(d["minutes"] for d in full) / max(1, len(full))
    no_game_streak = 0
    for d in reversed(full):
        if d["sessions"]:
            break
        no_game_streak += 1

    periods: Dict[str, List[AnalysisSession]] = defaultdict(list)
    for s in recent:
        periods[_period(s.minute)].append(s)
    by_period = []
    for name, _, _ in PERIODS:
        ss = periods.get(name, [])
        by_period.append(
            {
                "period": name,
                "sessions": len(ss),
                "minutes": round(sum(s.durationMs for s in ss) / 60000.0),
                "accuracy": round(_med([s.accuracy for s in ss]), 2) if ss else None,
            }
        )
    eligible = [p for p in by_period if p["sessions"] >= 2 and p["accuracy"] is not None]
    best = max(eligible, key=lambda p: p["accuracy"]) if len(eligible) >= 2 else None
    worst = min(eligible, key=lambda p: p["accuracy"]) if len(eligible) >= 2 else None

    minutes_by_game: Dict[str, int] = defaultdict(int)
    for s in recent:
        minutes_by_game[s.gameId] += round(s.durationMs / 60000.0)
    share = {g: round(m / total, 2) for g, m in minutes_by_game.items()} if total else {}

    base = req.activityBaselineMinutes
    return {
        "totalMinutes": int(total),
        "avgMinutesPerDay": round(avg, 1),
        "usualMinutesPerDay": round(base, 1) if base else None,
        "vsUsualPct": round((avg - base) / base * 100) if base else None,
        "activeDays": sum(1 for d in days if d["active"]),
        "gameDays": sum(1 for d in days if d["sessions"]),
        "days": n,
        "daysWithoutGamesInARow": no_game_streak,
        "byPeriod": by_period,
        "bestPeriod": best["period"] if best and worst and best["accuracy"] - worst["accuracy"] >= 0.05 else None,
        "minutesShareByGame": share,
    }


def analyse_reminders(req: AnalysisRequest) -> Dict[str, Any]:
    due = [r for r in req.reminders if r.date < req.today or r.dueMinute <= req.nowMinute or r.status != "PENDING"]
    by_kind = []
    groups: Dict[str, List[AnalysisReminder]] = defaultdict(list)
    for r in due:
        groups[r.kind].append(r)
    for kind, rr in sorted(groups.items()):
        done = [r for r in rr if r.status == "DONE"]
        delays = [r.delayMinutes for r in done if r.delayMinutes is not None]
        by_kind.append(
            {
                "kind": kind,
                "label": KIND_LABEL.get(kind, kind.title()),
                "due": len(rr),
                "done": len(done),
                "missed": sum(1 for r in rr if r.status == "MISSED"),
                "adherence": round(len(done) / len(rr), 2) if rr else None,
                "typicalDelayMinutes": round(_med(delays)) if delays else None,
            }
        )
    missed = [r for r in due if r.status == "MISSED"]
    title_counts = Counter(r.title for r in missed)
    most_missed = [{"title": t, "missed": c} for t, c in title_counts.most_common(3)]
    missed_by_period = Counter(_period(r.dueMinute) for r in missed)
    done_all = [r for r in due if r.status == "DONE"]
    return {
        "due": len(due),
        "done": len(done_all),
        "missed": len(missed),
        "adherence": round(len(done_all) / len(due), 2) if due else None,
        "byKind": by_kind,
        "mostMissed": most_missed,
        "missedByPeriod": dict(missed_by_period),
    }


def analyse_inactivity(req: AnalysisRequest) -> Dict[str, Any]:
    mins = req.minutesSinceLastActivity
    awake = req.wakeStartMinute <= req.nowMinute < req.wakeEndMinute
    if mins is None:
        status, label = "unknown", "No activity recorded yet"
    elif mins < QUIET_MINUTES:
        status, label = "active", "Active recently"
    elif mins < INACTIVE_MINUTES or not awake:
        status, label = "quiet", "Quiet for a while"
    else:
        status, label = "inactive", "No activity for a long time"
    return {
        "status": status,
        "label": label,
        "minutesSinceLastActivity": None if mins is None else int(round(mins)),
        "quietAfterMinutes": QUIET_MINUTES,
        "alertAfterMinutes": INACTIVE_MINUTES,
        "wakingHours": awake,
    }


def today_timeline(req: AnalysisRequest, recent: List[AnalysisSession]) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    for s in recent:
        if s.date != req.today:
            continue
        mins = max(1, round(s.durationMs / 60000.0))
        items.append(
            {
                "minute": s.minute,
                "time": _clock(s.minute),
                "type": "game",
                "gameId": s.gameId,
                "title": f"Played {game_title(s.gameId)}",
                "detail": f"{mins} min · level {s.level} · {_pct(s.accuracy)}% right first try · {_sec_per_answer(s):.1f}s per answer",
                "status": "done",
            }
        )
    for r in req.reminders:
        if r.date != req.today:
            continue
        if r.status == "DONE":
            late = f", {round(r.delayMinutes)} min after it rang" if r.delayMinutes and r.delayMinutes >= 5 else ""
            detail, status = f"Done at {_clock(r.doneMinute) or _clock(r.dueMinute)}{late}", "done"
        elif r.status == "MISSED":
            detail, status = "Missed", "missed"
        elif r.dueMinute <= req.nowMinute:
            detail, status = "Waiting for a reply", "waiting"
        else:
            detail, status = "Coming up", "upcoming"
        items.append(
            {
                "minute": r.dueMinute,
                "time": _clock(r.dueMinute),
                "type": "reminder",
                "kind": r.kind,
                "title": r.title,
                "detail": detail,
                "status": status,
            }
        )
    return sorted(items, key=lambda i: i["minute"])


# --------------------------------------------------------------------------------------------
# Abilities, strengths, weak points, recommendations, plan
# --------------------------------------------------------------------------------------------


def analyse_abilities(games: List[Dict[str, Any]], reminders: Dict[str, Any]) -> List[Dict[str, Any]]:
    out = []
    for key, prof in ABILITIES.items():
        gs = [g for g in games if g["ability"] == key]
        played = [g for g in gs if g["score"] is not None]
        score = round(float(np.mean([g["score"] for g in played]))) if played else None
        usual = [g["usualScore"] for g in gs if g.get("usualScore") is not None]
        statuses = {g["status"] for g in gs}
        status = next((s for s in ("needs_focus", "strong", "steady", "establishing", "not_played") if s in statuses), "not_played")
        out.append(
            {
                "ability": key,
                "label": prof["label"],
                "what": prof["what"],
                "everyday": prof["everyday"],
                "games": [g["gameId"] for g in gs],
                "score": score,
                "usualScore": round(float(np.mean(usual))) if usual else None,
                "status": status,
            }
        )
    adh = reminders.get("adherence")
    out.append(
        {
            "ability": "daily_living",
            "label": "Daily routine (reminders)",
            "what": "Following the day's medicines, water, meals and walks.",
            "everyday": "Taking medicines on time and eating and drinking enough.",
            "games": [],
            "score": None if adh is None else round(adh * 100),
            "usualScore": None,
            "status": "not_played" if adh is None else "strong" if adh >= 0.9 else "steady" if adh >= 0.75 else "needs_focus",
        }
    )
    return out


def _period_label(p: str) -> str:
    return {"morning": "morning", "afternoon": "afternoon", "evening": "evening"}.get(p, p)


def build_insights(
    req: AnalysisRequest,
    games: List[Dict[str, Any]],
    engagement: Dict[str, Any],
    reminders: Dict[str, Any],
    inactivity: Dict[str, Any],
) -> Dict[str, Any]:
    name = req.name
    strengths: List[str] = []
    weak: List[str] = []
    recs: List[Dict[str, Any]] = []

    played = [g for g in games if g["score"] is not None]
    focus = sorted([g for g in games if g["status"] == "needs_focus"], key=lambda g: g["score"] if g["score"] is not None else 999)
    strong = sorted([g for g in games if g["status"] == "strong"], key=lambda g: -(g["score"] or 0))
    not_played = [g for g in games if g["status"] == "not_played"]

    for g in strong:
        strengths.append(f"{g['abilityLabel']} is a strength ({g['title']}): {g['findings'][0] if g['findings'] else 'doing well.'}")
    for g in focus:
        weak.append(f"{g['abilityLabel']} needs focus ({g['title']}): {' '.join(g['findings'][:2])}")

    # Relative weakest / strongest game even when nothing crosses a threshold.
    if len(played) >= 2:
        lo = min(played, key=lambda g: g["score"])
        hi = max(played, key=lambda g: g["score"])
        if hi["score"] - lo["score"] >= 8:
            if lo not in focus:
                weak.append(f"{lo['title']} ({lo['abilityLabel'].lower()}) is the hardest game for {name} right now (score {lo['score']} vs {hi['score']} for {hi['title']}).")
            if hi not in strong:
                strengths.append(f"{hi['title']} ({hi['abilityLabel'].lower()}) is where {name} does best (score {hi['score']}).")

    adh = reminders.get("adherence")
    if adh is not None:
        if adh >= 0.9:
            strengths.append(f"Follows the daily routine well: {_pct(adh)}% of reminders done.")
        elif adh < 0.8:
            weak.append(f"Only {_pct(adh)}% of reminders done ({reminders['missed']} missed).")
    for k in reminders.get("byKind", []):
        if k["kind"] == "MEDICINE" and k["adherence"] is not None and k["adherence"] < 0.9:
            weak.append(f"Medicines: {k['done']} of {k['due']} taken ({k['missed']} missed).")
        if k["typicalDelayMinutes"] is not None and k["typicalDelayMinutes"] >= 20:
            weak.append(f"{k['label']} are usually done about {k['typicalDelayMinutes']} min after the reminder rings.")

    if engagement["usualMinutesPerDay"] and engagement["vsUsualPct"] is not None:
        if engagement["vsUsualPct"] <= -30:
            weak.append(f"Less active than usual: {engagement['avgMinutesPerDay']} min/day vs a usual {engagement['usualMinutesPerDay']}.")
        elif engagement["vsUsualPct"] >= 10:
            strengths.append(f"More active than usual: {engagement['avgMinutesPerDay']} min/day vs a usual {engagement['usualMinutesPerDay']}.")
    if engagement["gameDays"] >= max(1, engagement["days"] - 1):
        strengths.append(f"Plays nearly every day ({engagement['gameDays']} of {engagement['days']} days).")
    if engagement["daysWithoutGamesInARow"] >= 2:
        weak.append(f"No games for {engagement['daysWithoutGamesInARow']} days in a row.")

    # --- Recommendations, most important first ---
    if inactivity["status"] == "inactive":
        recs.append({"priority": "high", "area": "activity", "text": f"No activity from {name} for {round(inactivity['minutesSinceLastActivity'] / 60)} hours. Please call or check in now."})
    for k in reminders.get("byKind", []):
        if k["kind"] == "MEDICINE" and k["adherence"] is not None and k["adherence"] < 0.9:
            worst = next((m for m in reminders.get("mostMissed", [])), None)
            extra = f" \"{worst['title']}\" is missed most often ({worst['missed']}×)." if worst else ""
            recs.append({"priority": "high", "area": "medicine", "text": f"Medicines are being missed.{extra} Try a call at that time, or move the reminder to a time {name} is usually active."})
            break
    for g in focus:
        lvl = max(1, (g["level"] or 1) - 1)
        recs.append(
            {
                "priority": "high" if "accuracy" in g.get("focusReasons", []) or "speed" in g.get("focusReasons", []) else "medium",
                "area": g["ability"],
                "gameId": g["gameId"],
                "text": f"Focus on {g['abilityLabel'].lower()}: {GAMES[g['gameId']]['focus_tip']} Aim for one short game a day at level {lvl}." if g["gameId"] in GAMES else f"Focus on {g['title']}.",
                "everyday": GAMES[g["gameId"]]["everyday_tip"] if g["gameId"] in GAMES else None,
            }
        )
    for g in not_played:
        recs.append({"priority": "medium", "area": g["ability"], "gameId": g["gameId"], "text": f"Try {g['title']} — it trains {g['trains'].lower()}, which has not been practised in this period."})
    if engagement["usualMinutesPerDay"] and engagement["vsUsualPct"] is not None and engagement["vsUsualPct"] <= -30:
        recs.append({"priority": "medium", "area": "activity", "text": f"Activity is down. Sit with {name} for one game, or ask a neighbour or ASHA worker to visit."})
    if engagement["bestPeriod"]:
        recs.append({"priority": "low", "area": "routine", "text": f"{name} does best in the {_period_label(engagement['bestPeriod'])}. Suggest games at that time."})
    share = engagement["minutesShareByGame"]
    if share and max(share.values()) >= 0.5 and len(played) >= 2:
        top = max(share, key=share.get)  # type: ignore[arg-type]
        recs.append({"priority": "low", "area": "balance", "text": f"Most play time goes to {game_title(top)} ({round(share[top] * 100)}%). Mix in the other games so every ability gets practice."})
    if not recs:
        recs.append({"priority": "low", "area": "general", "text": f"Keep the current routine. {name} is doing well; keep ending each game on a win."})

    if not strengths:
        strengths.append(f"{name} keeps playing and using OHARA. That itself is valuable practice.")
    if not weak:
        weak.append("Nothing stands out as weak in this period.")

    return {"strengths": strengths, "weakPoints": weak, "recommendations": recs[:8]}


def build_plan(req: AnalysisRequest, games: List[Dict[str, Any]], engagement: Dict[str, Any]) -> Dict[str, Any]:
    """A gentle plan for tomorrow: warm up on a strength, practise the weakest ability, end on a win."""
    target = engagement["usualMinutesPerDay"] or engagement["avgMinutesPerDay"] or 15
    target = int(max(10, min(25, round(target))))
    ranked = sorted([g for g in games if g["gameId"] in GAMES], key=lambda g: (g["score"] is None, -(g["score"] or 0)))
    focus = [g for g in games if g["status"] in ("needs_focus", "not_played") and g["gameId"] in GAMES]
    focus.sort(key=lambda g: (g["status"] != "needs_focus", g["score"] if g["score"] is not None else 0))
    best = ranked[0] if ranked else None
    steps: List[Dict[str, Any]] = []
    if best:
        steps.append({"gameId": best["gameId"], "title": best["title"], "minutes": 3, "level": best["level"] or 1, "why": "Warm-up on a game they enjoy and do well."})
    main = focus[:2] or [g for g in ranked[1:3]]
    left = target - 3 - 3
    for g in main:
        mins = max(3, left // max(1, len(main)))
        steps.append(
            {
                "gameId": g["gameId"],
                "title": g["title"],
                "minutes": mins,
                "level": max(1, (g["level"] or 1) - (1 if g["status"] == "needs_focus" else 0)),
                "why": f"Practise {g['abilityLabel'].lower()}" + (" at an easier level, with hints." if g["status"] == "needs_focus" else "."),
            }
        )
    finish = best if best and (not main or best["gameId"] != main[-1]["gameId"]) else (ranked[1] if len(ranked) > 1 else None)
    if finish:
        steps.append({"gameId": finish["gameId"], "title": finish["title"], "minutes": 3, "level": finish["level"] or 1, "why": "Finish on a win so they leave feeling good."})
    when = engagement["bestPeriod"] or "morning"
    return {"bestTime": when, "totalMinutes": sum(s["minutes"] for s in steps), "steps": steps}


def overall_summary(req: AnalysisRequest, games, engagement, reminders, inactivity, recent, earlier) -> Dict[str, Any]:
    r = [session_score(s) for s in recent]
    e = [session_score(s) for s in earlier]
    score = round(_med(r)) if r else None
    usual = round(_med(e)) if len(e) >= 5 else None
    trend = "no data" if score is None else "establishing" if usual is None else "up" if score - usual >= 5 else "down" if usual - score >= 8 else "steady"
    focus = [g["title"] for g in games if g["status"] == "needs_focus"]
    strong = [g["title"] for g in games if g["status"] == "strong"]
    parts = []
    parts.append(
        {
            "up": f"{req.name} is doing better than usual overall.",
            "steady": f"{req.name} is steady overall, close to their own usual.",
            "down": f"{req.name}'s game scores are lower than their own usual.",
            "establishing": f"{req.name} is still building a personal baseline.",
            "no data": f"{req.name} has not played any games in this period.",
        }[trend]
    )
    if focus:
        parts.append(f"Needs focus: {', '.join(focus)}.")
    if strong:
        parts.append(f"Strengths: {', '.join(strong)}.")
    if reminders.get("adherence") is not None:
        parts.append(f"{reminders['done']} of {reminders['due']} reminders done.")
    if inactivity["status"] == "inactive":
        parts.append("No activity for several hours today.")
    return {"score": score, "usualScore": usual, "trend": trend, "headline": " ".join(parts)}


def analyse(req: AnalysisRequest) -> Dict[str, Any]:
    dates = set(req.dates)
    start = req.dates[0] if req.dates else req.today
    sessions = sorted(req.sessions, key=lambda s: (s.date, s.minute))
    recent = [s for s in sessions if s.date in dates]
    earlier = [s for s in sessions if s.date < start]

    game_ids = list(GAMES.keys()) + sorted({s.gameId for s in sessions} - set(GAMES.keys()))
    games = [
        analyse_game(gid, [s for s in recent if s.gameId == gid], [s for s in earlier if s.gameId == gid], len(req.dates))
        for gid in game_ids
    ]
    days = analyse_days(req, recent)
    engagement = analyse_engagement(req, recent, days)
    reminders = analyse_reminders(req)
    inactivity = analyse_inactivity(req)
    abilities = analyse_abilities(games, reminders)
    insights = build_insights(req, games, engagement, reminders, inactivity)
    return {
        "patientId": req.patientId,
        "rangeDays": len(req.dates),
        "from": start,
        "to": req.dates[-1] if req.dates else req.today,
        "overall": overall_summary(req, games, engagement, reminders, inactivity, recent, earlier),
        "games": games,
        "abilities": abilities,
        "days": days,
        "today": today_timeline(req, recent),
        "engagement": engagement,
        "reminders": reminders,
        "inactivity": inactivity,
        **insights,
        "plan": build_plan(req, games, engagement),
        "method": (
            "Each game is compared with this person's own earlier games (median and spread of the weeks before this period). "
            f"'Needs focus' means first-try accuracy fell by {round(ACC_DROP_FOCUS * 100)}+ points and {Z_FOCUS} standard deviations, "
            f"answers became {round(SLOWER_FOCUS * 100)}%+ slower, accuracy is under {round(LOW_ACCURACY * 100)}%, or {MANY_HINTS:.0f}+ hints are needed per game."
        ),
        "disclaimer": "These are support signals compared only with this person's own usual. They are not a diagnosis; please discuss changes with a doctor.",
    }
