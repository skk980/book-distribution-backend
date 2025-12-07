import mongoose from "mongoose";

const { Schema } = mongoose;

const TripItemSchema = new Schema({
  book: {
    type: Schema.Types.ObjectId,
    ref: "Book",
    required: true,
  },
  quantityOut: {
    type: Number,
    default: 0,
  },
  quantityReturn: {
    type: Number,
    default: 0,
  },
  quantitySold: {
    type: Number,
    default: 0,
  },
  amountReturned: {
    type: Number,
    default: 0,
  },
  differenceReason: {
    type: String,
    default: "",
  },
});

const TripSchema = new Schema(
  {
    // ✅ old single-distributor field, now OPTIONAL
    distributor: {
      type: Schema.Types.ObjectId,
      ref: "Distributor",
      required: false, // <-- IMPORTANT, remove `true`
    },

    // ✅ new multi-distributor field for group trips
    distributors: [
      {
        type: Schema.Types.ObjectId,
        ref: "Distributor",
      },
    ],

    groupName: {
      type: String,
      default: "",
    },

    date: {
      type: String,
      required: true, // you are sending "2025-12-07" etc.
    },

    items: {
      type: [TripItemSchema],
      required: true,
    },

    status: {
      type: String,
      enum: ["OUT", "COMPLETED"],
      default: "OUT",
    },
    cashAmount: { type: Number, default: 0 },
    onlineAmount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const Trip = mongoose.models.Trip || mongoose.model("Trip", TripSchema);
