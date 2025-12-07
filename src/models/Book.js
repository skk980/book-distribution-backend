import mongoose from "mongoose";

const stockHistorySchema = new mongoose.Schema({
  date: { type: String, required: true },
  quantity: { type: Number, required: true },
  note: String,
});

const bookSchema = new mongoose.Schema(
  {
    productName: { type: String, required: true },
    subcategory: String,
    salePrice: Number,
    currentStock: Number,

    // ✅ new fields
    notes: String,
    stockHistory: [stockHistorySchema],
  },
  { timestamps: true }
);

export const Book = mongoose.model("Book", bookSchema);
