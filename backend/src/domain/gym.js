import { shiftDate, validDate, weekday } from "./calendar.js";

const round1 = (n) => Math.round(n * 10) / 10;
const exerciseKey = (name) =>
  String(name || "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

export function workoutVolume(workout) {
  if (!workout || workout.isRestDay) return 0;
  let total = 0;
  for (const ex of workout.exercises || []) {
    for (const s of ex.sets || []) {
      if (s.completed && s.reps > 0 && s.weight > 0) {
        total += s.reps * s.weight;
      }
    }
  }
  return round1(total);
}

export function computePersonalRecords(workouts) {
  const byKey = new Map();
  const sorted = [...workouts].sort((a, b) => a.date.localeCompare(b.date));

  for (const w of sorted) {
    if (w.isRestDay) continue;
    for (const ex of w.exercises || []) {
      const key = exerciseKey(ex.name);
      if (!key) continue;
      for (const s of ex.sets || []) {
        if (!s.completed || s.reps <= 0) continue;
        const weight = Number(s.weight) || 0;
        const reps = Number(s.reps) || 0;
        const volume = weight * reps;
        const e1rm = weight > 0 ? round1(weight * (1 + reps / 30)) : 0;

        let rec = byKey.get(key);
        if (!rec) {
          rec = {
            exercise: ex.name.trim(),
            maxWeight: 0,
            bestReps: 0,
            bestSetDate: w.date,
            bestVolume: 0,
            bestVolumeDate: w.date,
            estimated1RM: 0,
            e1rmDate: w.date,
            sessions: new Set(),
            lastDate: w.date,
          };
          byKey.set(key, rec);
        }
        rec.sessions.add(w.date);
        rec.lastDate = w.date;
        if (
          weight > rec.maxWeight ||
          (weight === rec.maxWeight && reps > rec.bestReps)
        ) {
          rec.maxWeight = weight;
          rec.bestReps = reps;
          rec.bestSetDate = w.date;
        }
        if (volume > rec.bestVolume) {
          rec.bestVolume = round1(volume);
          rec.bestVolumeDate = w.date;
        }
        if (e1rm > rec.estimated1RM) {
          rec.estimated1RM = e1rm;
          rec.e1rmDate = w.date;
        }
      }
    }
  }

  return Array.from(byKey.values())
    .map(({ sessions, ...rest }) => ({ ...rest, sessionCount: sessions.size }))
    .sort(
      (a, b) =>
        b.maxWeight - a.maxWeight || b.lastDate.localeCompare(a.lastDate),
    );
}

export function computeExerciseProgress(workouts, name) {
  const target = exerciseKey(name);
  if (!target) return [];
  const points = [];
  const sorted = [...workouts].sort((a, b) => a.date.localeCompare(b.date));
  for (const w of sorted) {
    if (w.isRestDay) continue;
    let maxWeight = 0;
    let maxReps = 0;
    let volume = 0;
    let found = false;
    for (const ex of w.exercises || []) {
      if (exerciseKey(ex.name) !== target) continue;
      for (const s of ex.sets || []) {
        if (!s.completed || s.reps <= 0) continue;
        found = true;
        if (s.weight > maxWeight) maxWeight = s.weight;
        if (s.reps > maxReps) maxReps = s.reps;
        volume += s.reps * s.weight;
      }
    }
    if (found) {
      points.push({
        date: w.date,
        maxWeight: round1(maxWeight),
        maxReps,
        volume: round1(volume),
      });
    }
  }
  return points;
}

export function computeWeeklyVolumeSeries(workouts, today) {
  const monday = shiftDate(today, -((weekday(today) + 6) % 7));
  const series = [];
  for (let i = 7; i >= 0; i--) {
    const start = shiftDate(monday, -i * 7);
    const end = shiftDate(start, 6);
    let volume = 0;
    let count = 0;
    for (const w of workouts) {
      if (w.date >= start && w.date <= end && !w.isRestDay) {
        if (w.completed) count++;
        volume += workoutVolume(w);
      }
    }
    series.push({
      weekStart: start,
      label: start.slice(5),
      workouts: count,
      volume: round1(volume),
    });
  }
  return series;
}

export function computeGymStats(workouts, plans, bodyWeights, settings, today) {
  const planByDay = new Map(plans.map((p) => [p.weekday, p]));
  const workoutByDate = new Map(workouts.map((w) => [w.date, w]));
  const monday = shiftDate(today, -((weekday(today) + 6) % 7));
  const sunday = shiftDate(monday, 6);

  let workoutsThisWeek = 0;
  let totalVolumeWeek = 0;
  let totalWorkouts = 0;
  let totalVolumeAllTime = 0;

  for (const w of workouts) {
    if (w.isRestDay) continue;
    const vol = workoutVolume(w);
    totalVolumeAllTime += vol;
    if (w.completed) totalWorkouts++;
    if (w.date >= monday && w.date <= sunday) {
      if (w.completed) workoutsThisWeek++;
      totalVolumeWeek += vol;
    }
  }

  // Consecutive scheduled workout streak (pending today and rest days are preserved)
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const d = shiftDate(today, -i);
    const w = workoutByDate.get(d);
    const plan = planByDay.get(weekday(d));
    const isRest = w ? w.isRestDay : Boolean(plan?.isRestDay);
    if (w?.completed && !w.isRestDay) {
      streak++;
    } else if (isRest) {
      continue;
    } else if (i === 0) {
      continue;
    } else {
      break;
    }
  }

  const weightsAsc = [...bodyWeights].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const latest = weightsAsc.at(-1) || null;
  const cutoff = shiftDate(today, -30);
  const baseline =
    weightsAsc.find((e) => e.date >= cutoff && e.date !== latest?.date) || null;
  const weightDelta30d =
    latest && baseline ? round1(latest.weight - baseline.weight) : null;

  return {
    workoutsThisWeek,
    weeklyTarget: settings.weeklyTarget,
    totalWorkouts,
    streak,
    totalVolumeWeek: round1(totalVolumeWeek),
    totalVolumeAllTime: round1(totalVolumeAllTime),
    latestWeight: latest ? latest.weight : null,
    latestWeightDate: latest ? latest.date : null,
    weightDelta30d,
  };
}

export function buildCalendarMonth(month, plans, workouts, today) {
  if (
    typeof month !== "string" ||
    !/^\d{4}-\d{2}$/.test(month) ||
    !validDate(month + "-01")
  ) {
    throw new Error("Invalid calendar month.");
  }
  const planByDay = new Map(plans.map((p) => [p.weekday, p]));
  const workoutByDate = new Map(workouts.map((w) => [w.date, w]));
  const days = [];
  for (let d = month + "-01"; d.startsWith(month); d = shiftDate(d, 1)) {
    const wd = weekday(d);
    const plan = planByDay.get(wd);
    const w = workoutByDate.get(d);
    const isRestDay = w ? w.isRestDay : Boolean(plan?.isRestDay);
    days.push({
      date: d,
      weekday: wd,
      label: w ? w.title : plan?.label || "",
      isRestDay,
      planned: Boolean(plan && !plan.isRestDay),
      logged: Boolean(w),
      completed: Boolean(w?.completed && !w.isRestDay),
      exerciseCount: w ? w.exercises.length : plan?.exercises.length || 0,
      volume: w ? workoutVolume(w) : 0,
      future: d > today,
    });
  }
  return days;
}
