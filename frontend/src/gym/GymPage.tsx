import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Flame,
  History,
  Moon,
  Plus,
  Scale,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { api, messageOf } from "../lib/api";
import { localDate } from "../data/demo";
import type {
  GymOverview,
  GymPlan,
  GymWorkout,
  WeightUnit,
  WorkoutExercise,
} from "./types";

type Tab = "overview" | "planner" | "calendar" | "weight" | "records" | "history";

const WEEKDAYS_MON_FIRST = [
  { weekday: 1, short: "Mon", full: "Monday" },
  { weekday: 2, short: "Tue", full: "Tuesday" },
  { weekday: 3, short: "Wed", full: "Wednesday" },
  { weekday: 4, short: "Thu", full: "Thursday" },
  { weekday: 5, short: "Fri", full: "Friday" },
  { weekday: 6, short: "Sat", full: "Saturday" },
  { weekday: 0, short: "Sun", full: "Sunday" },
];

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

function monthTitle(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function emptyDraft(date: string, plan?: GymPlan | null): GymWorkout {
  if (plan) {
    return {
      date,
      title: plan.label,
      isRestDay: plan.isRestDay,
      completed: false,
      durationMinutes: 0,
      notes: plan.notes || "",
      volume: 0,
      exercises: plan.isRestDay
        ? []
        : plan.exercises.map((ex) => ({
            name: ex.name,
            completed: false,
            sets: Array.from({ length: ex.targetSets || 3 }, () => ({
              reps: ex.targetReps || 10,
              weight: ex.targetWeight || 0,
              completed: false,
            })),
          })),
    };
  }
  return {
    date,
    title: "Workout",
    isRestDay: false,
    completed: false,
    durationMinutes: 0,
    notes: "",
    volume: 0,
    exercises: [],
  };
}

export function GymPage() {
  const today = useMemo(() => localDate(), []);
  const [tab, setTab] = useState<Tab>("overview");
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [exerciseFilter, setExerciseFilter] = useState("");
  const [overview, setOverview] = useState<GymOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Active workout logger state
  const [loggerDate, setLoggerDate] = useState(today);
  const [draft, setDraft] = useState<GymWorkout | null>(null);
  const [newExerciseName, setNewExerciseName] = useState("");

  // Planner editor state
  const [editingPlan, setEditingPlan] = useState<GymPlan | null>(null);

  // Body weight form state
  const [weightDate, setWeightDate] = useState(today);
  const [weightValue, setWeightValue] = useState("");
  const [weightNotes, setWeightNotes] = useState("");

  const loadOverview = useCallback(
    async (opts?: { nextMonth?: string; nextExercise?: string }) => {
      const m = opts?.nextMonth ?? month;
      const ex = opts?.nextExercise ?? exerciseFilter;
      const params = new URLSearchParams({ today, month: m });
      if (ex) params.set("exercise", ex);
      const data = await api<GymOverview>(`/gym/overview?${params.toString()}`);
      setOverview(data);
      setError("");
      return data;
    },
    [today, month, exerciseFilter],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    void loadOverview()
      .then((data) => {
        if (!active) return;
        if (data.todayWorkout) {
          setDraft(data.todayWorkout);
        } else {
          const wd = new Date(today + "T12:00:00Z").getUTCDay();
          const plan = data.plans.find((p) => p.weekday === wd);
          setDraft(emptyDraft(today, plan));
        }
      })
      .catch((e) => {
        if (active) setError(messageOf(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadOverview, today]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(t);
  }, [notice]);

  async function openWorkoutDate(date: string) {
    setBusy(true);
    setError("");
    try {
      const res = await api<{ item: GymWorkout | null; plan: GymPlan | null }>(
        `/gym/workouts/${date}`,
      );
      setLoggerDate(date);
      setDraft(res.item ?? emptyDraft(date, res.plan));
      setTab("overview");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveWorkout(markComplete?: boolean) {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const exercises = draft.isRestDay
        ? []
        : draft.exercises
            .filter((ex) => ex.name.trim())
            .map((ex) => ({
              name: ex.name.trim(),
              completed: Boolean(ex.completed),
              sets: ex.sets.map((s) => ({
                reps: Math.max(0, Math.round(Number(s.reps) || 0)),
                weight: Math.max(0, Number(s.weight) || 0),
                completed: Boolean(s.completed),
              })),
            }));
      const completed =
        draft.isRestDay ? false : (markComplete ?? draft.completed);
      const res = await api<{ item: GymWorkout }>(
        `/gym/workouts/${loggerDate}`,
        {
          method: "PUT",
          body: JSON.stringify({
            title: draft.title.trim() || (draft.isRestDay ? "Rest Day" : "Workout"),
            isRestDay: draft.isRestDay,
            completed,
            durationMinutes: Math.max(
              0,
              Math.round(Number(draft.durationMinutes) || 0),
            ),
            notes: draft.notes || "",
            exercises,
          }),
        },
      );
      setDraft(res.item);
      await loadOverview();
      setNotice(
        draft.isRestDay
          ? "Rest day saved."
          : completed
            ? "Workout completed & saved!"
            : "Workout saved.",
      );
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function applyPlanToDate() {
    setBusy(true);
    setError("");
    try {
      const res = await api<{ item: GymWorkout }>(
        `/gym/workouts/${loggerDate}/apply-plan`,
        { method: "POST", body: JSON.stringify({ replace: true }) },
      );
      setDraft(res.item);
      await loadOverview();
      setNotice("Recurring plan loaded.");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function deleteWorkout(date: string) {
    setBusy(true);
    setError("");
    try {
      await api(`/gym/workouts/${date}`, { method: "DELETE" });
      const data = await loadOverview();
      if (loggerDate === date) {
        const wd = new Date(date + "T12:00:00Z").getUTCDay();
        setDraft(
          emptyDraft(
            date,
            data.plans.find((p) => p.weekday === wd),
          ),
        );
      }
      setNotice("Workout removed.");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function savePlan(plan: GymPlan) {
    setBusy(true);
    setError("");
    try {
      await api(`/gym/plans/${plan.weekday}`, {
        method: "PUT",
        body: JSON.stringify({
          label: plan.label.trim() || (plan.isRestDay ? "Rest Day" : "Workout"),
          isRestDay: plan.isRestDay,
          notes: plan.notes || "",
          exercises: plan.isRestDay
            ? []
            : plan.exercises
                .filter((e) => e.name.trim())
                .map((e) => ({
                  name: e.name.trim(),
                  targetSets: Math.max(1, Math.round(Number(e.targetSets) || 3)),
                  targetReps: Math.max(1, Math.round(Number(e.targetReps) || 10)),
                  targetWeight: Math.max(0, Number(e.targetWeight) || 0),
                })),
        }),
      });
      setEditingPlan(null);
      await loadOverview();
      setNotice("Weekly plan updated.");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function deletePlan(weekday: number) {
    setBusy(true);
    setError("");
    try {
      await api(`/gym/plans/${weekday}`, { method: "DELETE" });
      setEditingPlan(null);
      await loadOverview();
      setNotice("Plan day cleared.");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function updateSettings(next: {
    weightUnit?: WeightUnit;
    weeklyTarget?: number;
  }) {
    setBusy(true);
    setError("");
    try {
      await api("/gym/settings", {
        method: "PUT",
        body: JSON.stringify(next),
      });
      await loadOverview();
      setNotice("Gym settings saved.");
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveWeight(e: React.FormEvent) {
    e.preventDefault();
    const w = Number(weightValue);
    if (!Number.isFinite(w) || w < 1 || w > 1000) {
      setError("Enter a valid body weight between 1 and 1000.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api(`/gym/body-weight/${weightDate}`, {
        method: "PUT",
        body: JSON.stringify({ weight: w, notes: weightNotes.trim() }),
      });
      setWeightValue("");
      setWeightNotes("");
      await loadOverview();
      setNotice("Body weight logged.");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function deleteWeight(date: string) {
    setBusy(true);
    setError("");
    try {
      await api(`/gym/body-weight/${date}`, { method: "DELETE" });
      await loadOverview();
      setNotice("Weight entry deleted.");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  function addExerciseToDraft() {
    if (!draft || !newExerciseName.trim()) return;
    const ex: WorkoutExercise = {
      name: newExerciseName.trim(),
      completed: false,
      sets: [{ reps: 10, weight: 0, completed: false }],
    };
    setDraft({ ...draft, exercises: [...draft.exercises, ex] });
    setNewExerciseName("");
  }

  function updateExercise(
    index: number,
    updater: (ex: WorkoutExercise) => WorkoutExercise,
  ) {
    if (!draft) return;
    setDraft({
      ...draft,
      exercises: draft.exercises.map((ex, i) => (i === index ? updater(ex) : ex)),
    });
  }

  const unit = overview?.settings.weightUnit ?? "kg";
  const weightChartData = useMemo(
    () => [...(overview?.bodyWeights ?? [])].reverse(),
    [overview?.bodyWeights],
  );
  const leadingBlanks = useMemo(() => {
    if (!overview?.calendar.length) return 0;
    const firstWd = overview.calendar[0].weekday;
    return (firstWd + 6) % 7;
  }, [overview?.calendar]);

  const draftVolume = useMemo(() => {
    if (!draft || draft.isRestDay) return 0;
    return (
      Math.round(
        draft.exercises.reduce(
          (sum, ex) =>
            sum +
            ex.sets.reduce(
              (s, set) =>
                set.completed ? s + (Number(set.reps) || 0) * (Number(set.weight) || 0) : s,
              0,
            ),
          0,
        ) * 10,
      ) / 10
    );
  }, [draft]);

  if (loading && !overview) {
    return (
      <section className="card">
        <p role="status" className="loading-state">
          Loading your Gym Tracker…
        </p>
      </section>
    );
  }

  return (
    <div className="gym-module">
      <div className="gym-tabs" role="tablist" aria-label="Gym Tracker views">
        {(
          [
            ["overview", "Dashboard", Dumbbell],
            ["planner", "Weekly Plan", CalendarDays],
            ["calendar", "Calendar", CalendarDays],
            ["weight", "Body Weight", Scale],
            ["records", "Records", Trophy],
            ["history", "History", History],
          ] as Array<[Tab, string, typeof Dumbbell]>
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`gym-tab${tab === key ? " active" : ""}`}
            onClick={() => setTab(key)}
          >
            <Icon size={14} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {notice && !error && (
        <p className="save-notice" role="status">
          {notice}
        </p>
      )}

      {/* OVERVIEW & WORKOUT LOGGER */}
      {tab === "overview" && overview && (
        <>
          <div className="overview-grid">
            <div className="stat-card">
              <div className="stat-heading">
                <span>This week</span>
                <span className="stat-change">
                  Goal: {overview.stats.weeklyTarget}/wk
                </span>
                <Dumbbell size={15} />
              </div>
              <div className="stat-bottom">
                <div className="stat-value">
                  {overview.stats.workoutsThisWeek}
                  <span>/{overview.stats.weeklyTarget}</span>
                </div>
                <span>Completed sessions</span>
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-heading">
                <span>Streak</span>
                <span className="stat-change">Rest-safe</span>
                <Flame size={15} />
              </div>
              <div className="stat-bottom">
                <div className="stat-value">
                  {overview.stats.streak}
                  <span>d</span>
                </div>
                <span>Scheduled workouts</span>
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-heading">
                <span>Weekly volume</span>
                <span className="stat-change">
                  {overview.stats.totalWorkouts} total
                </span>
                <Trophy size={15} />
              </div>
              <div className="stat-bottom">
                <div className="stat-value">
                  {Math.round(overview.stats.totalVolumeWeek).toLocaleString()}
                  <span> {unit}</span>
                </div>
                <span>Reps × weight</span>
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-heading">
                <span>Body weight</span>
                <span className="stat-change">
                  {overview.stats.weightDelta30d === null
                    ? "No 30d delta"
                    : `${overview.stats.weightDelta30d > 0 ? "+" : ""}${overview.stats.weightDelta30d} ${unit}`}
                </span>
                <Scale size={15} />
              </div>
              <div className="stat-bottom">
                <div className="stat-value">
                  {overview.stats.latestWeight ?? "—"}
                  {overview.stats.latestWeight !== null && <span> {unit}</span>}
                </div>
                <span>{overview.stats.latestWeightDate ?? "Log weight"}</span>
              </div>
            </div>
          </div>

          <div className="gym-split-grid">
            {/* Active Workout Logger */}
            <section className="card gym-logger-card">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">
                    {loggerDate === today ? "TODAY'S SESSION" : "SESSION LOG"}
                  </span>
                  <h2>{draft?.title || "Workout"}</h2>
                </div>
                <input
                  type="date"
                  className="gym-date-input"
                  value={loggerDate}
                  onChange={(e) => {
                    if (e.target.value) void openWorkoutDate(e.target.value);
                  }}
                  aria-label="Workout date"
                />
              </div>

              {draft && (
                <div className="gym-logger-body">
                  <div className="gym-logger-meta">
                    <label>
                      Session title
                      <input
                        type="text"
                        maxLength={100}
                        value={draft.title}
                        onChange={(e) =>
                          setDraft({ ...draft, title: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Duration (min)
                      <input
                        type="number"
                        min={0}
                        max={600}
                        value={draft.durationMinutes}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            durationMinutes: Number(e.target.value) || 0,
                          })
                        }
                      />
                    </label>
                  </div>

                  <div className="gym-logger-toggles">
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        checked={draft.isRestDay}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            isRestDay: e.target.checked,
                            title: e.target.checked
                              ? draft.title === "Workout"
                                ? "Rest Day"
                                : draft.title
                              : draft.title === "Rest Day"
                                ? "Workout"
                                : draft.title,
                            completed: e.target.checked ? false : draft.completed,
                          })
                        }
                      />
                      <Moon size={14} aria-hidden="true" /> Rest day
                    </label>
                    <button
                      type="button"
                      className="secondary-button gym-sm-btn"
                      disabled={busy}
                      onClick={() => void applyPlanToDate()}
                    >
                      Load weekday plan
                    </button>
                  </div>

                  {draft.isRestDay ? (
                    <p className="empty">
                      Rest & recovery day — streaks stay safe.
                    </p>
                  ) : (
                    <>
                      <div className="gym-exercises-list">
                        {draft.exercises.map((ex, exIdx) => (
                          <div className="gym-exercise-card" key={exIdx}>
                            <div className="gym-exercise-head">
                              <label className="inline-check gym-ex-title">
                                <input
                                  type="checkbox"
                                  checked={ex.completed}
                                  onChange={(e) =>
                                    updateExercise(exIdx, (cur) => ({
                                      ...cur,
                                      completed: e.target.checked,
                                      sets: cur.sets.map((s) => ({
                                        ...s,
                                        completed: e.target.checked,
                                      })),
                                    }))
                                  }
                                />
                                <strong>{ex.name}</strong>
                              </label>
                              <button
                                type="button"
                                className="icon-button"
                                aria-label={`Remove ${ex.name}`}
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    exercises: draft.exercises.filter(
                                      (_, i) => i !== exIdx,
                                    ),
                                  })
                                }
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>

                            <div className="gym-sets-grid">
                              <div className="gym-sets-header">
                                <span>Set</span>
                                <span>Reps</span>
                                <span>{unit}</span>
                                <span>Done</span>
                                <span />
                              </div>
                              {ex.sets.map((s, setIdx) => (
                                <div className="gym-set-row" key={setIdx}>
                                  <span className="gym-set-num">
                                    {setIdx + 1}
                                  </span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={500}
                                    aria-label={`${ex.name} set ${setIdx + 1} reps`}
                                    value={s.reps}
                                    onChange={(e) =>
                                      updateExercise(exIdx, (cur) => ({
                                        ...cur,
                                        sets: cur.sets.map((row, j) =>
                                          j === setIdx
                                            ? {
                                                ...row,
                                                reps: Number(e.target.value) || 0,
                                              }
                                            : row,
                                        ),
                                      }))
                                    }
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    max={2000}
                                    step="0.5"
                                    aria-label={`${ex.name} set ${setIdx + 1} weight`}
                                    value={s.weight}
                                    onChange={(e) =>
                                      updateExercise(exIdx, (cur) => ({
                                        ...cur,
                                        sets: cur.sets.map((row, j) =>
                                          j === setIdx
                                            ? {
                                                ...row,
                                                weight:
                                                  Number(e.target.value) || 0,
                                              }
                                            : row,
                                        ),
                                      }))
                                    }
                                  />
                                  <input
                                    type="checkbox"
                                    aria-label={`Complete ${ex.name} set ${setIdx + 1}`}
                                    checked={s.completed}
                                    onChange={(e) =>
                                      updateExercise(exIdx, (cur) => {
                                        const sets = cur.sets.map((row, j) =>
                                          j === setIdx
                                            ? { ...row, completed: e.target.checked }
                                            : row,
                                        );
                                        return {
                                          ...cur,
                                          sets,
                                          completed:
                                            sets.length > 0 &&
                                            sets.every((row) => row.completed),
                                        };
                                      })
                                    }
                                  />
                                  <button
                                    type="button"
                                    className="gym-set-del"
                                    aria-label={`Remove set ${setIdx + 1}`}
                                    onClick={() =>
                                      updateExercise(exIdx, (cur) => ({
                                        ...cur,
                                        sets: cur.sets.filter(
                                          (_, j) => j !== setIdx,
                                        ),
                                      }))
                                    }
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              ))}
                            </div>
                            <button
                              type="button"
                              className="text-link gym-add-set"
                              onClick={() =>
                                updateExercise(exIdx, (cur) => {
                                  const last = cur.sets.at(-1);
                                  return {
                                    ...cur,
                                    completed: false,
                                    sets: [
                                      ...cur.sets,
                                      {
                                        reps: last?.reps ?? 10,
                                        weight: last?.weight ?? 0,
                                        completed: false,
                                      },
                                    ],
                                  };
                                })
                              }
                            >
                              <Plus size={13} /> Add set
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="gym-add-exercise">
                        <input
                          type="text"
                          maxLength={80}
                          placeholder="Add exercise (e.g. Bench Press)"
                          value={newExerciseName}
                          onChange={(e) => setNewExerciseName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addExerciseToDraft();
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={addExerciseToDraft}
                        >
                          <Plus size={15} /> Add
                        </button>
                      </div>
                    </>
                  )}

                  <label className="gym-notes-label">
                    Notes
                    <textarea
                      rows={2}
                      maxLength={1000}
                      placeholder="Energy, form cues, PR notes…"
                      value={draft.notes}
                      onChange={(e) =>
                        setDraft({ ...draft, notes: e.target.value })
                      }
                    />
                  </label>

                  <div className="gym-logger-footer">
                    <span className="muted">
                      Logged volume: <strong>{draftVolume} {unit}</strong>
                      {draft.completed ? " · Completed" : ""}
                    </span>
                    <div className="gym-logger-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={busy}
                        onClick={() => void saveWorkout()}
                      >
                        Save
                      </button>
                      {!draft.isRestDay && (
                        <button
                          type="button"
                          className="primary-button"
                          disabled={busy}
                          onClick={() => void saveWorkout(!draft.completed)}
                        >
                          <Check size={16} />
                          {draft.completed ? "Unmark done" : "Complete workout"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Right column: Weekly volume chart & quick settings */}
            <div className="gym-side-col">
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h2>Weekly volume</h2>
                    <p className="muted card-detail">
                      Last 8 weeks ({unit})
                    </p>
                  </div>
                </div>
                <div className="activity-chart" aria-label="Weekly workout volume">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={overview.progress.weeklyVolume}
                      margin={{ top: 12, right: 8, left: -16, bottom: 5 }}
                    >
                      <XAxis
                        dataKey="label"
                        tick={{ fill: "var(--chart-axis)", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: "var(--chart-axis)", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: "var(--chart-cursor)" }}
                        contentStyle={{
                          borderRadius: 12,
                          background: "var(--surface-solid)",
                          border: "1px solid var(--border)",
                          color: "var(--text)",
                        }}
                      />
                      <Bar
                        dataKey="volume"
                        name={`Volume (${unit})`}
                        fill="var(--chart-accent)"
                        radius={[5, 5, 0, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="card">
                <div className="section-heading">
                  <h2>Gym preferences</h2>
                </div>
                <div className="gym-prefs-grid">
                  <label>
                    Unit
                    <select
                      value={unit}
                      disabled={busy}
                      onChange={(e) =>
                        void updateSettings({
                          weightUnit: e.target.value as WeightUnit,
                        })
                      }
                    >
                      <option value="kg">Kilograms (kg)</option>
                      <option value="lb">Pounds (lb)</option>
                    </select>
                  </label>
                  <label>
                    Weekly target
                    <select
                      value={overview.settings.weeklyTarget}
                      disabled={busy}
                      onChange={(e) =>
                        void updateSettings({
                          weeklyTarget: Number(e.target.value),
                        })
                      }
                    >
                      {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? "day" : "days"}/week
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      {/* WEEKLY RECURRING PLANNER */}
      {tab === "planner" && overview && (
        <section className="card">
          <div className="section-heading">
            <div>
              <h2>Weekly workout planner</h2>
              <p className="muted card-detail">
                Recurring schedule with workouts and rest days.
              </p>
            </div>
          </div>
          <div className="gym-planner-grid">
            {WEEKDAYS_MON_FIRST.map(({ weekday, full }) => {
              const plan = overview.plans.find((p) => p.weekday === weekday);
              return (
                <div
                  key={weekday}
                  className={`gym-plan-card${plan?.isRestDay ? " is-rest" : ""}`}
                >
                  <div className="gym-plan-head">
                    <span className="eyebrow">{full}</span>
                    {plan?.isRestDay && <Moon size={14} aria-hidden="true" />}
                  </div>
                  <h3>{plan ? plan.label : "Unscheduled"}</h3>
                  {plan && !plan.isRestDay && (
                    <ul className="gym-plan-ex-list">
                      {plan.exercises.slice(0, 5).map((ex, i) => (
                        <li key={i}>
                          <span>{ex.name}</span>
                          <small>
                            {ex.targetSets}×{ex.targetReps}
                            {ex.targetWeight > 0
                              ? ` · ${ex.targetWeight}${unit}`
                              : ""}
                          </small>
                        </li>
                      ))}
                      {plan.exercises.length > 5 && (
                        <li className="muted">
                          +{plan.exercises.length - 5} more
                        </li>
                      )}
                    </ul>
                  )}
                  {plan?.isRestDay && (
                    <p className="muted card-detail">Recovery day</p>
                  )}
                  <button
                    type="button"
                    className="secondary-button gym-sm-btn"
                    onClick={() =>
                      setEditingPlan(
                        plan
                          ? {
                              ...plan,
                              exercises: plan.exercises.map((e) => ({ ...e })),
                            }
                          : {
                              weekday,
                              label: "Workout",
                              isRestDay: false,
                              exercises: [],
                              notes: "",
                            },
                      )
                    }
                  >
                    {plan ? "Edit day" : "Set plan"}
                  </button>
                </div>
              );
            })}
          </div>

          {editingPlan && (
            <div className="gym-plan-editor">
              <div className="section-heading">
                <h3>
                  Edit{" "}
                  {WEEKDAYS_MON_FIRST.find((w) => w.weekday === editingPlan.weekday)
                    ?.full || ""}{" "}
                  plan
                </h3>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Close editor"
                  onClick={() => setEditingPlan(null)}
                >
                  <X size={15} />
                </button>
              </div>
              <div className="gym-logger-meta">
                <label>
                  Label
                  <input
                    type="text"
                    maxLength={80}
                    value={editingPlan.label}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, label: e.target.value })
                    }
                    placeholder="Push Day, Legs, Rest Day…"
                  />
                </label>
                <label className="inline-check gym-rest-toggle">
                  <input
                    type="checkbox"
                    checked={editingPlan.isRestDay}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        isRestDay: e.target.checked,
                        label: e.target.checked
                          ? "Rest Day"
                          : editingPlan.label === "Rest Day"
                            ? "Workout"
                            : editingPlan.label,
                      })
                    }
                  />
                  Mark as rest day
                </label>
              </div>
              {!editingPlan.isRestDay && (
                <div className="gym-plan-ex-editor">
                  {editingPlan.exercises.map((ex, i) => (
                    <div className="gym-plan-ex-row" key={i}>
                      <input
                        type="text"
                        maxLength={80}
                        placeholder="Exercise name"
                        value={ex.name}
                        onChange={(e) =>
                          setEditingPlan({
                            ...editingPlan,
                            exercises: editingPlan.exercises.map((row, j) =>
                              j === i ? { ...row, name: e.target.value } : row,
                            ),
                          })
                        }
                      />
                      <input
                        type="number"
                        min={1}
                        max={30}
                        placeholder="Sets"
                        value={ex.targetSets}
                        onChange={(e) =>
                          setEditingPlan({
                            ...editingPlan,
                            exercises: editingPlan.exercises.map((row, j) =>
                              j === i
                                ? { ...row, targetSets: Number(e.target.value) || 1 }
                                : row,
                            ),
                          })
                        }
                      />
                      <input
                        type="number"
                        min={1}
                        max={200}
                        placeholder="Reps"
                        value={ex.targetReps}
                        onChange={(e) =>
                          setEditingPlan({
                            ...editingPlan,
                            exercises: editingPlan.exercises.map((row, j) =>
                              j === i
                                ? { ...row, targetReps: Number(e.target.value) || 1 }
                                : row,
                            ),
                          })
                        }
                      />
                      <input
                        type="number"
                        min={0}
                        max={2000}
                        step="0.5"
                        placeholder={unit}
                        value={ex.targetWeight}
                        onChange={(e) =>
                          setEditingPlan({
                            ...editingPlan,
                            exercises: editingPlan.exercises.map((row, j) =>
                              j === i
                                ? {
                                    ...row,
                                    targetWeight: Number(e.target.value) || 0,
                                  }
                                : row,
                            ),
                          })
                        }
                      />
                      <button
                        type="button"
                        className="icon-button"
                        aria-label="Remove exercise"
                        onClick={() =>
                          setEditingPlan({
                            ...editingPlan,
                            exercises: editingPlan.exercises.filter(
                              (_, j) => j !== i,
                            ),
                          })
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="secondary-button gym-sm-btn"
                    onClick={() =>
                      setEditingPlan({
                        ...editingPlan,
                        exercises: [
                          ...editingPlan.exercises,
                          {
                            name: "",
                            targetSets: 3,
                            targetReps: 10,
                            targetWeight: 0,
                          },
                        ],
                      })
                    }
                  >
                    <Plus size={14} /> Add exercise
                  </button>
                </div>
              )}
              <div className="gym-logger-actions">
                {editingPlan.id && (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => void deletePlan(editingPlan.weekday)}
                  >
                    Clear day
                  </button>
                )}
                <button
                  type="button"
                  className="primary-button"
                  disabled={busy}
                  onClick={() => void savePlan(editingPlan)}
                >
                  <Check size={15} /> Save plan
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* WORKOUT CALENDAR */}
      {tab === "calendar" && overview && (
        <section className="card">
          <div className="section-heading">
            <h2>{monthTitle(month)}</h2>
            <div className="gym-cal-nav">
              <button
                type="button"
                className="icon-button"
                aria-label="Previous month"
                onClick={() => setMonth((m) => shiftMonth(m, -1))}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                className="secondary-button gym-sm-btn"
                onClick={() => setMonth(today.slice(0, 7))}
              >
                Today
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Next month"
                onClick={() => setMonth((m) => shiftMonth(m, 1))}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
          <div className="gym-cal-grid">
            {WEEKDAYS_MON_FIRST.map(({ short }) => (
              <div key={short} className="calendar-weekday">
                {short}
              </div>
            ))}
            {Array.from({ length: leadingBlanks }).map((_, i) => (
              <div key={`blank-${i}`} className="gym-cal-blank" />
            ))}
            {overview.calendar.map((day) => (
              <button
                key={day.date}
                type="button"
                className={`gym-cal-cell${day.completed ? " is-done" : ""}${day.isRestDay ? " is-rest" : ""}${day.date === today ? " is-today" : ""}`}
                onClick={() => void openWorkoutDate(day.date)}
              >
                <span className="gym-cal-num">
                  {Number(day.date.slice(8))}
                </span>
                <span className="gym-cal-label">
                  {day.completed
                    ? `✓ ${day.label}`
                    : day.isRestDay
                      ? "Rest"
                      : day.label || ""}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* BODY WEIGHT TRACKING */}
      {tab === "weight" && overview && (
        <div className="gym-split-grid">
          <section className="card">
            <div className="section-heading">
              <h2>Log body weight</h2>
            </div>
            <form className="gym-weight-form" onSubmit={(e) => void saveWeight(e)}>
              <label>
                Date
                <input
                  type="date"
                  required
                  value={weightDate}
                  onChange={(e) => setWeightDate(e.target.value)}
                />
              </label>
              <label>
                Weight ({unit})
                <input
                  type="number"
                  required
                  min={1}
                  max={1000}
                  step="0.1"
                  placeholder={unit === "kg" ? "72.5" : "160.0"}
                  value={weightValue}
                  onChange={(e) => setWeightValue(e.target.value)}
                />
              </label>
              <label>
                Notes (optional)
                <input
                  type="text"
                  maxLength={300}
                  placeholder="Morning check-in…"
                  value={weightNotes}
                  onChange={(e) => setWeightNotes(e.target.value)}
                />
              </label>
              <button
                type="submit"
                className="primary-button"
                disabled={busy}
              >
                <Plus size={15} /> Save weight
              </button>
            </form>

            <div className="gym-weight-list">
              {overview.bodyWeights.length === 0 ? (
                <p className="empty">No body weight entries yet.</p>
              ) : (
                overview.bodyWeights.map((entry) => (
                  <div className="setting-row gym-list-row" key={entry.id}>
                    <div>
                      <strong>
                        {entry.weight} {unit}
                      </strong>
                      <p>
                        {entry.date}
                        {entry.notes ? ` · ${entry.notes}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Delete weight on ${entry.date}`}
                      disabled={busy}
                      onClick={() => void deleteWeight(entry.date)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="card">
            <div className="section-heading">
              <div>
                <h2>Weight trend</h2>
                <p className="muted card-detail">Tracked in {unit}</p>
              </div>
            </div>
            {weightChartData.length < 2 ? (
              <p className="empty">
                Log at least two check-ins to visualize your trend.
              </p>
            ) : (
              <div className="activity-chart" aria-label="Body weight trend">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={weightChartData}
                    margin={{ top: 12, right: 12, left: -16, bottom: 5 }}
                  >
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v) => String(v).slice(5)}
                      tick={{ fill: "var(--chart-axis)", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={["auto", "auto"]}
                      tick={{ fill: "var(--chart-axis)", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 12,
                        background: "var(--surface-solid)",
                        border: "1px solid var(--border)",
                        color: "var(--text)",
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="weight"
                      name={`Weight (${unit})`}
                      stroke="var(--chart-accent)"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: "var(--chart-accent)" }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>
      )}

      {/* PERSONAL RECORDS & PROGRESS */}
      {tab === "records" && overview && (
        <div className="gym-split-grid">
          <section className="card">
            <div className="section-heading">
              <div>
                <h2>Personal records</h2>
                <p className="muted card-detail">
                  Calculated from completed sets.
                </p>
              </div>
            </div>
            {overview.prs.length === 0 ? (
              <p className="empty">
                Complete a few workout sets to unlock personal records.
              </p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Exercise</th>
                      <th>Best set</th>
                      <th>Est. 1RM</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.prs.map((pr) => (
                      <tr key={pr.exercise}>
                        <td>
                          <button
                            type="button"
                            className="gym-ex-link"
                            onClick={() => setExerciseFilter(pr.exercise)}
                          >
                            {pr.exercise}
                          </button>
                        </td>
                        <td>
                          {pr.maxWeight} {unit} × {pr.bestReps}
                        </td>
                        <td>
                          {pr.estimated1RM} {unit}
                        </td>
                        <td>{pr.bestSetDate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card">
            <div className="section-heading">
              <h2>Exercise progression</h2>
              {overview.progress.exercises.length > 0 && (
                <select
                  value={overview.progress.selectedExercise}
                  onChange={(e) => setExerciseFilter(e.target.value)}
                  aria-label="Select exercise"
                >
                  {overview.progress.exercises.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {overview.progress.exerciseSeries.length === 0 ? (
              <p className="empty">
                Select an exercise with completed sets to see progress.
              </p>
            ) : (
              <div className="activity-chart" aria-label="Exercise progression">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={overview.progress.exerciseSeries}
                    margin={{ top: 12, right: 12, left: -16, bottom: 5 }}
                  >
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v) => String(v).slice(5)}
                      tick={{ fill: "var(--chart-axis)", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: "var(--chart-axis)", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 12,
                        background: "var(--surface-solid)",
                        border: "1px solid var(--border)",
                        color: "var(--text)",
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="maxWeight"
                      name={`Max weight (${unit})`}
                      stroke="var(--chart-accent)"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: "var(--chart-accent)" }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>
      )}

      {/* HISTORY */}
      {tab === "history" && overview && (
        <section className="card">
          <div className="section-heading">
            <h2>Workout history</h2>
            <span className="muted card-detail">
              Latest {overview.recentWorkouts.length} logs
            </span>
          </div>
          {overview.recentWorkouts.length === 0 ? (
            <p className="empty">No logged workouts yet.</p>
          ) : (
            <div className="gym-history-list">
              {overview.recentWorkouts.map((w) => (
                <div className="setting-row gym-list-row" key={w.date}>
                  <div>
                    <div className="history-item-top">
                      <strong>{w.title}</strong>
                      <span
                        className={`status-pill ${w.isRestDay ? "status-paused" : w.completed ? "status-finished" : "status-running"}`}
                      >
                        {w.isRestDay
                          ? "Rest"
                          : w.completed
                            ? "Completed"
                            : "In progress"}
                      </span>
                    </div>
                    <p>
                      {w.date}
                      {!w.isRestDay &&
                        ` · ${w.exercises.length} exercises · ${w.volume} ${unit}`}
                      {w.durationMinutes > 0 ? ` · ${w.durationMinutes} min` : ""}
                    </p>
                  </div>
                  <div className="gym-history-actions">
                    <button
                      type="button"
                      className="secondary-button gym-sm-btn"
                      onClick={() => void openWorkoutDate(w.date)}
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Delete workout on ${w.date}`}
                      disabled={busy}
                      onClick={() => void deleteWorkout(w.date)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
