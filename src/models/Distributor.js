import mongoose from "mongoose";

const distributorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    notes: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    totalTrips: { type: Number, default: 0 },
    totalBooksSold: { type: Number, default: 0 },
    totalAmountCollected: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const Distributor = mongoose.model("Distributor", distributorSchema);
