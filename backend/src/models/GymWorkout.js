import mongoose from "mongoose";

const setSchema = new mongoose.Schema(
  {
    reps: { type: Number, min: 0, max: 500, default: 0 },
    weight: { type: Number, min: 0, max: 2000, default: 0 },
    completed: { type: Boolean, default: false },
  },
  { _id: false },
);

const exerciseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    completed: { type: Boolean, default: false },
    sets: { type: [setSchema], default: [] },
  },
  { _id: false },
);

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: String, required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    isRestDay: { type: Boolean, default: false },
    completed: { type: Boolean, default: false },
    durationMinutes: { type: Number, min: 0, max: 600, default: 0 },
    notes: { type: String, default: "", trim: true, maxlength: 1000 },
    exercises: { type: [exerciseSchema], default: [] },
  },
  { timestamps: true },
);

schema.index({ user: 1, date: 1 }, { unique: true });
schema.index({ user: 1, completed: 1, date: -1 });

export default mongoose.model("GymWorkout", schema);
