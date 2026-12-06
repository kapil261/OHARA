"""
Poster figures, drawn from the real AI-service code (ai/app) and its synthetic-cohort simulation.
Run from the repo root:  python docs/poster/figures.py
Writes SVGs to docs/poster/img/ and the benchmark numbers to docs/poster/img/benchmark.json.
"""
import json
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "ai"))

from app.baseline.baseline import compute_baseline_stats  # noqa: E402
from app.config import MIN_BASELINE_DAYS  # noqa: E402
from app.decline.detector import evaluate_decline  # noqa: E402
from app.schemas import BaselineMetricData, RecentMetric  # noqa: E402
from simulation.simulate import (  # noqa: E402
    generate_sharp_decline_patient,
    generate_slow_decline_patient,
    generate_stable_patient,
    run_benchmark,
)

OUT = os.path.join(ROOT, "docs", "poster", "img")
os.makedirs(OUT, exist_ok=True)

INK = "#14231c"
MUTED = "#5d6b63"
GREEN = "#1f5a3f"
LIME = "#8fbf3f"
AMBER = "#d98a1f"
RED = "#c2412d"
LINE = "#d9d3c7"

plt.rcParams.update(
    {
        "font.family": ["Segoe UI", "DejaVu Sans"],
        "font.size": 11,
        "axes.edgecolor": LINE,
        "axes.labelcolor": MUTED,
        "xtick.color": MUTED,
        "ytick.color": MUTED,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "svg.fonttype": "none",
    }
)


def trace(traj):
    """Daily EWMA baseline and alert days for one simulated elder, exactly as the service computes them."""
    med, ewma, std, count, _ = compute_baseline_stats(traj[:MIN_BASELINE_DAYS].tolist())
    b = BaselineMetricData(median=med, ewma=ewma, std=std, count=count)
    base, alerts = [np.nan] * MIN_BASELINE_DAYS, []
    for d in range(MIN_BASELINE_DAYS, len(traj)):
        base.append(b.ewma)
        res = evaluate_decline(
            patient_id="p",
            recent_metrics=[RecentMetric(metric="accuracy", values=traj[max(0, d - 2) : d + 1].tolist())],
            baseline_map={"accuracy": b},
        )
        if res.declined:
            alerts.append(d)
        _, b.ewma, _, b.count, _ = compute_baseline_stats([float(traj[d])], existing_baseline=b)
    return np.array(base), alerts


def decline_figure():
    cases = [
        ("Stable elder (two isolated bad days)", generate_stable_patient(60, seed=101), None),
        ("Slow decline (begins day 20)", generate_slow_decline_patient(60, 20, seed=201), 20),
        ("Sharp drop (day 30)", generate_sharp_decline_patient(60, 30, seed=301), 30),
    ]
    fig, axes = plt.subplots(3, 1, figsize=(7.6, 4.9), sharex=True)
    for ax, (title, traj, onset) in zip(axes, cases):
        base, alerts = trace(traj)
        days = np.arange(len(traj))
        ax.axvspan(0, MIN_BASELINE_DAYS - 1, color="#efeae0", lw=0)
        ax.plot(days, traj, color=INK, lw=1.2, marker="o", ms=2.5, label="daily accuracy")
        ax.plot(days, base, color=GREEN, lw=2.2, label="personal baseline (EWMA)")
        if onset is not None:
            ax.axvline(onset, color=AMBER, ls="--", lw=1.2)
            ax.text(onset + 0.6, 0.97, "onset", color=AMBER, fontsize=9, va="top")
        if alerts:
            ax.scatter([alerts[0]], [traj[alerts[0]]], s=90, color=RED, zorder=5, marker="v", label="first alert")
            ax.text(alerts[0] + 0.8, traj[alerts[0]] - 0.07, f"alert day {alerts[0]}", color=RED, fontsize=9)
        else:
            ax.text(59, 0.3, "no alert", color=GREEN, fontsize=10, ha="right", fontweight="bold")
        ax.set_ylim(0.2, 1.0)
        ax.set_title(title, loc="left", fontsize=11, color=INK, fontweight="bold")
        ax.set_ylabel("accuracy")
    axes[0].legend(loc="lower left", fontsize=8.5, frameon=False, ncol=3)
    axes[-1].set_xlabel("day  (grey = first 5 sessions, learning the person's own usual)")
    fig.tight_layout()
    fig.savefig(os.path.join(OUT, "decline.svg"))
    plt.close(fig)


def benchmark_figure(b):
    labels = ["False alarms\n(50 stable)", "Slow declines\nfound (30)", "Sharp drops\nfound (20)"]
    values = [b["falsePositiveRate"], b["slowSensitivity"], b["sharpSensitivity"]]
    colors = [GREEN, LIME, LIME]
    fig, ax = plt.subplots(figsize=(5.4, 3.0))
    bars = ax.bar(labels, values, color=colors, width=0.55)
    for r, v in zip(bars, values):
        ax.text(r.get_x() + r.get_width() / 2, max(v, 2) + 3, f"{v:.0f}%", ha="center", color=INK, fontweight="bold", fontsize=13)
    ax.set_ylim(0, 115)
    ax.set_yticks([0, 50, 100])
    ax.set_ylabel("% of simulated elders")
    fig.tight_layout()
    fig.savefig(os.path.join(OUT, "benchmark.svg"))
    plt.close(fig)


def per_game_figure():
    """The demo patient's game-by-game picture, from the live analysis API output saved by the caller."""
    path = os.path.join(OUT, "analysis.json")
    if not os.path.exists(path):
        return
    a = json.load(open(path, encoding="utf-8"))
    games = [g for g in a.get("games", []) if g.get("status") != "not_played" and g.get("usualAccuracy") is not None]
    names = [g["title"] for g in games]
    status = [g["status"] for g in games]
    col = [RED if s == "needs_focus" else GREEN for s in status]
    y = np.arange(len(names))
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(7.4, 2.9), sharey=True)
    a1.barh(y + 0.18, [100 * g["usualAccuracy"] for g in games], height=0.34, color=LINE, label="her usual")
    a1.barh(y - 0.18, [100 * g["accuracy"] for g in games], height=0.34, color=col, label="last 7 days")
    a1.set_yticks(y, names)
    a1.invert_yaxis()
    a1.set_xlim(0, 100)
    a1.set_xlabel("right on first try (%)")
    fig.legend(*a1.get_legend_handles_labels(), frameon=False, fontsize=9, loc="upper center", ncol=2)
    a2.barh(y + 0.18, [g["usualSecPerAnswer"] for g in games], height=0.34, color=LINE)
    a2.barh(y - 0.18, [g["secPerAnswer"] for g in games], height=0.34, color=col)
    for i, g in enumerate(games):
        if g.get("slowerByPct") and g["slowerByPct"] >= 20:
            a2.text(g["secPerAnswer"] + 0.2, i - 0.18, f"+{g['slowerByPct']}% slower", va="center", fontsize=8.5, color=RED)
    a2.set_xlabel("seconds per answer")
    a2.set_xlim(0, max(g["secPerAnswer"] for g in games) * 1.6)
    fig.tight_layout(rect=(0, 0, 1, 0.9))
    fig.savefig(os.path.join(OUT, "pergame.svg"))
    plt.close(fig)


if __name__ == "__main__":
    bench = run_benchmark()
    json.dump(bench, open(os.path.join(OUT, "benchmark.json"), "w"), indent=2)
    decline_figure()
    benchmark_figure(bench)
    per_game_figure()
    print("figures written to", OUT)
