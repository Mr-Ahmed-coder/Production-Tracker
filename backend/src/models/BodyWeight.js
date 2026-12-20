import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: String, required: true },
    weight: { type: Number, required: true, min: 1, max: 1000 },
    notes: { type: String, default: "", trim: true, maxlength: 300 },
  },
  { timestamps: true },
);

schema.index({ user: 1, date: 1 }, { unique: true });
schema.index({ user: 1, date: -1 });

export default mongoose.model("BodyWeight", schema);
