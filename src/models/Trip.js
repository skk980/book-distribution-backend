import mongoose from "mongoose";

const { Schema } = mongoose;

const tripItemSchema = new Schema(
  {
    book: { type: Schema.Types.ObjectId, ref: "Book", required: true },
    quantityOut: { type: Number, required: true },
    quantityReturn: { type: Number, default: 0 },
    quantitySold: { type: Number, default: 0 }, // 👈 NEW
    amountReturned: { type: Number, default: 0 },
    differenceReason: { type: String, default: "" },
    comment: { type: String, default: "" }, // 🔹 NEW: per-row comment
  },
  { _id: true }
);

const tripSchema = new Schema(
  {
    distributor: {
      type: Schema.Types.ObjectId,
      ref: "Distributor",
      required: true,
    },
    date: { type: String, required: true }, // "YYYY-MM-DD"
    remarks: { type: String },
    items: [tripItemSchema],
  },
  { timestamps: true }
);

const Trip = mongoose.model("Trip", tripSchema);
export { Trip };
