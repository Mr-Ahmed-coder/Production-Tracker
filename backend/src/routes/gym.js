import { Router } from "express";
import GymPlan from "../models/GymPlan.js";
import GymWorkout from "../models/GymWorkout.js";
import BodyWeight from "../models/BodyWeight.js";
import GymSettings from "../models/GymSettings.js";
import { invalid, objectBody } from "../security.js";
import { validDate } from "../domain/calendar.js";
import {
  buildCalendarMonth,
  computeExerciseProgress,
  computeGymStats,
  computePersonalRecords,
  computeWeeklyVolumeSeries,
  workoutVolume,
} from "../domain/gym.js";
import { bool, choice, date, fields, text } from "./records.js";

export const gymRouter = Router();

function num(value, label, min, max, integer = false) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isInteger(value))
  ) {
    throw invalid(`${label} must be between ${min} and ${max}.`);
  }
  return integer ? value : Math.round(value * 100) / 100;
}

function parseWeekday(raw) {
  const n = Number(raw);
  if (!/^\d$/.test(String(raw)) || n < 0 || n > 6) {
    throw invalid("Weekday must be an integer from 0 (Sun) to 6 (Sat).");
  }
  return n;
}

function parsePlanExercises(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 30) {
    throw invalid("Include at most 30 exercises per day.");
  }
  return value.map((item) => {
    const clean = fields(item, [
      "name",
      "targetSets",
      "targetReps",
      "targetWeight",
    ]);
    return {
      name: text(clean.name, "Exercise name", 80),
      targetSets:
        clean.targetSets === undefined
          ? 3
          : num(clean.targetSets, "Target sets", 1, 30, true),
      targetReps:
        clean.targetReps === undefined
          ? 10
          : num(clean.targetReps, "Target reps", 1, 200, true),
      targetWeight:
        clean.targetWeight === undefined
          ? 0
          : num(clean.targetWeight, "Target weight", 0, 2000),
    };
  });
}

function parseWorkoutExercises(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 40) {
    throw invalid("Include at most 40 exercises per workout.");
  }
  return value.map((item) => {
    objectBody(item);
    if (
      Object.keys(item).some((k) => !["name", "completed", "sets"].includes(k))
    ) {
      throw invalid("Unknown exercise field.");
    }
    const sets = item.sets ?? [];
    if (!Array.isArray(sets) || sets.length > 30) {
      throw invalid("Include at most 30 sets per exercise.");
    }
    return {
      name: text(item.name, "Exercise name", 80),
      completed: item.completed === undefined ? false : bool(item.completed),
      sets: sets.map((s) => {
        objectBody(s);
        if (
          Object.keys(s).some(
            (k) => !["reps", "weight", "completed"].includes(k),
          )
        ) {
          throw invalid("Unknown set field.");
        }
        return {
          reps: s.reps === undefined ? 0 : num(s.reps, "Reps", 0, 500, true),
          weight:
            s.weight === undefined ? 0 : num(s.weight, "Weight", 0, 2000),
          completed: s.completed === undefined ? false : bool(s.completed),
        };
      }),
    };
  });
}

const serializePlan = (doc) => ({
  id: doc.id,
  weekday: doc.weekday,
  label: doc.label,
  isRestDay: doc.isRestDay,
  exercises: doc.exercises,
  notes: doc.notes,
  updatedAt: doc.updatedAt,
});

const serializeWorkout = (doc) => ({
  id: doc.id,
  date: doc.date,
  title: doc.title,
  isRestDay: doc.isRestDay,
  completed: doc.completed,
  durationMinutes: doc.durationMinutes,
  notes: doc.notes,
  exercises: doc.exercises,
  volume: workoutVolume(doc),
  updatedAt: doc.updatedAt,
});

const serializeWeight = (doc) => ({
  id: doc.id,
  date: doc.date,
  weight: doc.weight,
  notes: doc.notes,
  updatedAt: doc.updatedAt,
});

async function getSettings(userId) {
  let doc = await GymSettings.findOne({ user: userId });
  if (!doc) {
    doc = await GymSettings.findOneAndUpdate(
      { user: userId },
      { $setOnInsert: { user: userId, weightUnit: "kg", weeklyTarget: 4 } },
      { upsert: true, new: true },
    );
  }
  return { weightUnit: doc.weightUnit, weeklyTarget: doc.weeklyTarget };
}

gymRouter.get("/overview", async (req, res) => {
  const today =
    req.query.today && validDate(String(req.query.today))
      ? String(req.query.today)
      : new Date().toISOString().slice(0, 10);
  const month =
    req.query.month &&
    /^\d{4}-\d{2}$/.test(String(req.query.month)) &&
    validDate(String(req.query.month) + "-01")
      ? String(req.query.month)
      : today.slice(0, 7);

  const [settings, plans, workouts, bodyWeights] = await Promise.all([
    getSettings(req.user._id),
    GymPlan.find({ user: req.user._id }).sort({ weekday: 1 }),
    GymWorkout.find({ user: req.user._id }).sort({ date: -1 }).limit(365),
    BodyWeight.find({ user: req.user._id }).sort({ date: -1 }).limit(180),
  ]);

  const prs = computePersonalRecords(workouts);
  const exerciseNames = prs.map((p) => p.exercise);
  const selectedExercise =
    typeof req.query.exercise === "string" && req.query.exercise.trim()
      ? req.query.exercise.trim()
      : exerciseNames[0] || "";

  const stats = computeGymStats(workouts, plans, bodyWeights, settings, today);
  const todayWorkout = workouts.find((w) => w.date === today) || null;
  const calendar = buildCalendarMonth(month, plans, workouts, today);

  res.json({
    today,
    month,
    settings,
    plans: plans.map(serializePlan),
    todayWorkout: todayWorkout ? serializeWorkout(todayWorkout) : null,
    stats,
    prs,
    calendar,
    recentWorkouts: workouts.slice(0, 30).map(serializeWorkout),
    bodyWeights: bodyWeights.map(serializeWeight),
    progress: {
      weeklyVolume: computeWeeklyVolumeSeries(workouts, today),
      exercises: exerciseNames,
      selectedExercise,
      exerciseSeries: selectedExercise
        ? computeExerciseProgress(workouts, selectedExercise)
        : [],
    },
  });
});

gymRouter.put("/settings", async (req, res) => {
  const input = fields(req.body, ["weightUnit", "weeklyTarget"]);
  const update = {};
  if (input.weightUnit !== undefined) {
    update.weightUnit = choice(input.weightUnit, ["kg", "lb"]);
  }
  if (input.weeklyTarget !== undefined) {
    update.weeklyTarget = num(input.weeklyTarget, "Weekly target", 1, 7, true);
  }
  const doc = await GymSettings.findOneAndUpdate(
    { user: req.user._id },
    { $set: update, $setOnInsert: { user: req.user._id } },
    { upsert: true, new: true, runValidators: true },
  );
  res.json({
    settings: { weightUnit: doc.weightUnit, weeklyTarget: doc.weeklyTarget },
  });
});

gymRouter.put("/plans/:weekday", async (req, res) => {
  const wd = parseWeekday(req.params.weekday);
  const input = fields(req.body, ["label", "isRestDay", "exercises", "notes"]);
  const isRestDay =
    input.isRestDay === undefined ? false : bool(input.isRestDay);
  const doc = await GymPlan.findOneAndUpdate(
    { user: req.user._id, weekday: wd },
    {
      $set: {
        label: text(input.label ?? (isRestDay ? "Rest Day" : ""), "Label", 80),
        isRestDay,
        exercises: isRestDay ? [] : parsePlanExercises(input.exercises),
        notes:
          input.notes === undefined
            ? ""
            : text(input.notes, "Notes", 500, true),
      },
      $setOnInsert: { user: req.user._id, weekday: wd },
    },
    { upsert: true, new: true, runValidators: true },
  );
  res.json({ item: serializePlan(doc) });
});

gymRouter.delete("/plans/:weekday", async (req, res) => {
  const wd = parseWeekday(req.params.weekday);
  const deleted = await GymPlan.findOneAndDelete({
    user: req.user._id,
    weekday: wd,
  });
  if (!deleted) {
    return res.status(404).json({ error: "Workout plan not found." });
  }
  res.status(204).end();
});

gymRouter.get("/workouts", async (req, res) => {
  const filter = { user: req.user._id };
  if (req.query.from !== undefined || req.query.to !== undefined) {
    filter.date = {};
    if (req.query.from !== undefined) {
      filter.date.$gte = date(String(req.query.from), "Start date");
    }
    if (req.query.to !== undefined) {
      filter.date.$lte = date(String(req.query.to), "End date");
    }
  }
  const docs = await GymWorkout.find(filter).sort({ date: -1 }).limit(200);
  res.json({ items: docs.map(serializeWorkout) });
});

gymRouter.get("/workouts/:date", async (req, res) => {
  const d = date(req.params.date, "Workout date");
  const wd = new Date(d + "T12:00:00Z").getUTCDay();
  const [workout, plan] = await Promise.all([
    GymWorkout.findOne({ user: req.user._id, date: d }),
    GymPlan.findOne({ user: req.user._id, weekday: wd }),
  ]);
  res.json({
    item: workout ? serializeWorkout(workout) : null,
    plan: plan ? serializePlan(plan) : null,
  });
});

gymRouter.put("/workouts/:date", async (req, res) => {
  const d = date(req.params.date, "Workout date");
  const input = fields(req.body, [
    "title",
    "isRestDay",
    "completed",
    "durationMinutes",
    "notes",
    "exercises",
  ]);
  const isRestDay =
    input.isRestDay === undefined ? false : bool(input.isRestDay);
  const completed =
    isRestDay
      ? false
      : input.completed === undefined
        ? false
        : bool(input.completed);
  const doc = await GymWorkout.findOneAndUpdate(
    { user: req.user._id, date: d },
    {
      $set: {
        title: text(
          input.title ?? (isRestDay ? "Rest Day" : "Workout"),
          "Workout title",
          100,
        ),
        isRestDay,
        completed,
        durationMinutes:
          input.durationMinutes === undefined
            ? 0
            : num(input.durationMinutes, "Duration", 0, 600, true),
        notes:
          input.notes === undefined
            ? ""
            : text(input.notes, "Notes", 1000, true),
        exercises: isRestDay ? [] : parseWorkoutExercises(input.exercises),
      },
      $setOnInsert: { user: req.user._id, date: d },
    },
    { upsert: true, new: true, runValidators: true },
  );
  res.json({ item: serializeWorkout(doc) });
});

gymRouter.post("/workouts/:date/apply-plan", async (req, res) => {
  const d = date(req.params.date, "Workout date");
  const wd = new Date(d + "T12:00:00Z").getUTCDay();
  const plan = await GymPlan.findOne({ user: req.user._id, weekday: wd });
  if (!plan) {
    return res
      .status(404)
      .json({ error: "No recurring plan scheduled for this weekday." });
  }
  const replace = Boolean(req.body?.replace);
  const existing = await GymWorkout.findOne({ user: req.user._id, date: d });
  if (existing && !replace) {
    return res.json({ item: serializeWorkout(existing) });
  }
  const doc = await GymWorkout.findOneAndUpdate(
    { user: req.user._id, date: d },
    {
      $set: {
        title: plan.label,
        isRestDay: plan.isRestDay,
        completed: false,
        durationMinutes: 0,
        notes: plan.notes || "",
        exercises: plan.isRestDay
          ? []
          : plan.exercises.map((ex) => ({
              name: ex.name,
              completed: false,
              sets: Array.from({ length: ex.targetSets || 1 }, () => ({
                reps: ex.targetReps || 0,
                weight: ex.targetWeight || 0,
                completed: false,
              })),
            })),
      },
      $setOnInsert: { user: req.user._id, date: d },
    },
    { upsert: true, new: true, runValidators: true },
  );
  res.json({ item: serializeWorkout(doc) });
});

gymRouter.delete("/workouts/:date", async (req, res) => {
  const d = date(req.params.date, "Workout date");
  const deleted = await GymWorkout.findOneAndDelete({
    user: req.user._id,
    date: d,
  });
  if (!deleted) {
    return res.status(404).json({ error: "Workout not found." });
  }
  res.status(204).end();
});

gymRouter.get("/body-weight", async (req, res) => {
  const docs = await BodyWeight.find({ user: req.user._id })
    .sort({ date: -1 })
    .limit(180);
  res.json({ items: docs.map(serializeWeight) });
});

gymRouter.put("/body-weight/:date", async (req, res) => {
  const d = date(req.params.date, "Date");
  const input = fields(req.body, ["weight", "notes"]);
  const doc = await BodyWeight.findOneAndUpdate(
    { user: req.user._id, date: d },
    {
      $set: {
        weight: num(input.weight, "Body weight", 1, 1000),
        notes:
          input.notes === undefined
            ? ""
            : text(input.notes, "Notes", 300, true),
      },
      $setOnInsert: { user: req.user._id, date: d },
    },
    { upsert: true, new: true, runValidators: true },
  );
  res.json({ item: serializeWeight(doc) });
});

gymRouter.delete("/body-weight/:date", async (req, res) => {
  const d = date(req.params.date, "Date");
  const deleted = await BodyWeight.findOneAndDelete({
    user: req.user._id,
    date: d,
  });
  if (!deleted) {
    return res.status(404).json({ error: "Body weight entry not found." });
  }
  res.status(204).end();
});
