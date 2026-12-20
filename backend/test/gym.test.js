import { test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { app } from "../src/app.js";
import { connectDatabase } from "../src/config/database.js";
import {
  computeGymStats,
  computePersonalRecords,
  workoutVolume,
} from "../src/domain/gym.js";
import Task from "../src/models/Task.js";

test("gym domain calculations: volume, PRs, 1RM, rest-safe streak", () => {
  const workouts = [
    {
      date: "2026-12-16",
      isRestDay: false,
      completed: true,
      exercises: [
        {
          name: "Bench Press",
          completed: true,
          sets: [
            { reps: 8, weight: 60, completed: true },
            { reps: 6, weight: 70, completed: true },
            { reps: 10, weight: 100, completed: false }, // unchecked excluded
          ],
        },
      ],
    },
    { date: "2026-12-17", isRestDay: true, completed: false, exercises: [] },
    {
      date: "2026-12-18",
      isRestDay: false,
      completed: true,
      exercises: [
        {
          name: "bench press",
          completed: true,
          sets: [{ reps: 5, weight: 80, completed: true }],
        },
      ],
    },
  ];

  assert.equal(workoutVolume(workouts[0]), 900);
  const prs = computePersonalRecords(workouts);
  assert.equal(prs.length, 1);
  assert.equal(prs[0].maxWeight, 80);
  assert.equal(prs[0].bestReps, 5);
  assert.equal(prs[0].bestSetDate, "2026-12-18");
  assert.equal(prs[0].estimated1RM, 93.3);
  assert.equal(prs[0].sessionCount, 2);

  const plans = [{ weekday: 4, isRestDay: true }]; // Thu rest
  const stats = computeGymStats(
    workouts,
    plans,
    [
      { date: "2026-12-01", weight: 75 },
      { date: "2026-12-18", weight: 73.5 },
    ],
    { weeklyTarget: 4 },
    "2026-12-19",
  );
  assert.equal(stats.streak, 2);
  assert.equal(stats.latestWeight, 73.5);
  assert.equal(stats.weightDelta30d, -1.5);
});

test("Gym Tracker APIs with isolated MongoDB", { timeout: 120000 }, async (t) => {
  const mongo = await MongoMemoryServer.create();
  let server;
  process.env.MONGODB_URI = mongo.getUri();
  process.env.CLIENT_ORIGIN = "http://127.0.0.1:5173";
  try {
    await connectDatabase();
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const base = "http://127.0.0.1:" + server.address().port + "/api";

    async function request(path, method = "GET", body, cookie) {
      const r = await fetch(base + path, {
        method,
        headers: {
          Origin: process.env.CLIENT_ORIGIN,
          "X-ProdTrack-Request": "1",
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return {
        status: r.status,
        data: r.status === 204 ? null : await r.json(),
        cookie: r.headers.get("set-cookie")?.split(";")[0],
      };
    }

    const regA = await request("/auth/register", "POST", {
      name: "Alice Gym",
      email: "alice-gym@example.test",
      password: "strongpassword1",
    });
    const regB = await request("/auth/register", "POST", {
      name: "Bob Gym",
      email: "bob-gym@example.test",
      password: "strongpassword2",
    });
    assert.equal(regA.status, 201);
    assert.equal(regB.status, 201);
    const cookieA = regA.cookie;
    const cookieB = regB.cookie;

    await t.test("rejects unauthenticated and invalid requests", async () => {
      assert.equal((await request("/gym/overview")).status, 401);
      assert.equal(
        (
          await request(
            "/gym/workouts/2026-12-18",
            "PUT",
            { title: "Hack", user: "forged" },
            cookieA,
          )
        ).status,
        400,
      );
      assert.equal(
        (
          await request(
            "/gym/body-weight/bad-date",
            "PUT",
            { weight: 70 },
            cookieA,
          )
        ).status,
        400,
      );
      assert.equal(
        (await request("/gym/plans/9", "PUT", { label: "Invalid" }, cookieA))
          .status,
        400,
      );
    });

    await t.test("recurring plans, rest days, apply-plan and workout logging", async () => {
      // Save Monday (1) push plan and Sunday (0) rest day
      const p1 = await request(
        "/gym/plans/1",
        "PUT",
        {
          label: "Push Day",
          isRestDay: false,
          exercises: [
            { name: "Bench Press", targetSets: 3, targetReps: 8, targetWeight: 60 },
          ],
          notes: "Focus on form",
        },
        cookieA,
      );
      assert.equal(p1.status, 200);
      assert.equal(p1.data.item.exercises.length, 1);

      const pRest = await request(
        "/gym/plans/0",
        "PUT",
        { label: "Rest Day", isRestDay: true },
        cookieA,
      );
      assert.equal(pRest.status, 200);
      assert.equal(pRest.data.item.isRestDay, true);

      // Apply Monday plan to 2026-12-14 (Monday)
      const applied = await request(
        "/gym/workouts/2026-12-14/apply-plan",
        "POST",
        {},
        cookieA,
      );
      assert.equal(applied.status, 200);
      assert.equal(applied.data.item.title, "Push Day");
      assert.equal(applied.data.item.exercises[0].sets.length, 3);

      // Log completed workout with updated weight
      const logged = await request(
        "/gym/workouts/2026-12-14",
        "PUT",
        {
          title: "Push Day",
          isRestDay: false,
          completed: true,
          durationMinutes: 55,
          notes: "Felt strong",
          exercises: [
            {
              name: "Bench Press",
              completed: true,
              sets: [
                { reps: 8, weight: 65, completed: true },
                { reps: 8, weight: 70, completed: true },
              ],
            },
          ],
        },
        cookieA,
      );
      assert.equal(logged.status, 200);
      assert.equal(logged.data.item.volume, 1080);

      // Log body weight & settings
      const s = await request(
        "/gym/settings",
        "PUT",
        { weightUnit: "kg", weeklyTarget: 5 },
        cookieA,
      );
      assert.equal(s.status, 200);
      assert.equal(s.data.settings.weeklyTarget, 5);

      const bw = await request(
        "/gym/body-weight/2026-12-14",
        "PUT",
        { weight: 74.2, notes: "Morning" },
        cookieA,
      );
      assert.equal(bw.status, 200);
      assert.equal(bw.data.item.weight, 74.2);

      // Verify overview combines calendar, PRs, stats, progress
      const ov = await request(
        "/gym/overview?today=2026-12-15&month=2026-12",
        "GET",
        undefined,
        cookieA,
      );
      assert.equal(ov.status, 200);
      assert.equal(ov.data.stats.workoutsThisWeek, 1);
      assert.equal(ov.data.stats.totalVolumeWeek, 1080);
      assert.equal(ov.data.prs[0].maxWeight, 70);
      assert.equal(ov.data.stats.latestWeight, 74.2);
      const dec14 = ov.data.calendar.find((d) => d.date === "2026-12-14");
      assert.equal(dec14.completed, true);
      const dec13 = ov.data.calendar.find((d) => d.date === "2026-12-13"); // Sunday
      assert.equal(dec13.isRestDay, true);

      // Existing productivity tasks remain completely independent
      assert.equal(await Task.countDocuments({}), 0);
    });

    await t.test("strict user isolation across accounts", async () => {
      const ovB = await request(
        "/gym/overview?today=2026-12-15&month=2026-12",
        "GET",
        undefined,
        cookieB,
      );
      assert.equal(ovB.status, 200);
      assert.equal(ovB.data.plans.length, 0);
      assert.equal(ovB.data.recentWorkouts.length, 0);
      assert.equal(ovB.data.bodyWeights.length, 0);
      assert.equal(ovB.data.prs.length, 0);
      assert.equal(ovB.data.stats.weeklyTarget, 4);

      assert.equal(
        (await request("/gym/workouts/2026-12-14", "DELETE", undefined, cookieB))
          .status,
        404,
      );
      assert.equal(
        (await request("/gym/body-weight/2026-12-14", "DELETE", undefined, cookieB))
          .status,
        404,
      );
      assert.equal(
        (await request("/gym/plans/1", "DELETE", undefined, cookieB)).status,
        404,
      );
    });

    await t.test("persistence across database reconnection", async () => {
      const uri = mongo.getUri();
      await mongoose.disconnect();
      await mongoose.connect(uri);
      const res = await request("/gym/workouts/2026-12-14", "GET", undefined, cookieA);
      assert.equal(res.status, 200);
      assert.equal(res.data.item.title, "Push Day");
      assert.equal(res.data.item.completed, true);
    });
  } finally {
    if (server) await new Promise((r) => server.close(r));
    await mongoose.disconnect();
    await mongo.stop();
  }
});
