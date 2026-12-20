import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    weightUnit: { type: String, enum: ["kg", "lb"], default: "kg" },
    weeklyTarget: { type: Number, min: 1, max: 7, default: 4 },
  },
  { timestamps: true },
);

export default mongoose.model("GymSettings", schema);
