import mongoose from "mongoose";

const boxItemSchema = new mongoose.Schema(
  {
    book: { type: mongoose.Schema.Types.ObjectId, ref: "Book", required: true },
    quantity: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const boxSchema = new mongoose.Schema(
  {
    boxName: { type: String, required: true, trim: true },
    notes: { type: String, trim: true },
    items: [boxItemSchema],
  },
  { timestamps: true }
);

export const Box = mongoose.model("Box", boxSchema);
