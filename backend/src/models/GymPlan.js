import mongoose from "mongoose";

const planExerciseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    targetSets: { type: Number, min: 1, max: 30, default: 3 },
    targetReps: { type: Number, min: 1, max: 200, default: 10 },
    targetWeight: { type: Number, min: 0, max: 2000, default: 0 },
  },
  { _id: false },
);

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    weekday: { type: Number, required: true, min: 0, max: 6 },
    label: { type: String, required: true, trim: true, maxlength: 80 },
    isRestDay: { type: Boolean, default: false },
    exercises: { type: [planExerciseSchema], default: [] },
    notes: { type: String, default: "", trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

schema.index({ user: 1, weekday: 1 }, { unique: true });

export default mongoose.model("GymPlan", schema);
