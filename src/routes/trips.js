import express from "express";
import mongoose from "mongoose";
import { Trip } from "../models/Trip.js";
import { Distributor } from "../models/Distributor.js";
import { Book } from "../models/Book.js";

const router = express.Router();

/* -----------------------------
   CREATE TRIP (OUT)
------------------------------ */
router.post("/", async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const { distributor, date, remarks, items } = req.body;

    if (!distributor || !date || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    // Build trip items including comment
    const tripItems = items.map((it) => ({
      book: it.book,
      quantityOut: it.quantityOut,
      quantityReturn: 0,
      quantitySold: 0,
      amountReturned: 0,
      differenceReason: "",
      comment: it.comment || "",
    }));

    const trip = new Trip({ distributor, date, remarks, items: tripItems });

    // STOCK REDUCTION
    for (const it of items) {
      const qty = Number(it.quantityOut || 0);
      if (!qty || !it.book) continue;

      // 1) Reduce Book Stock
      await Book.findByIdAndUpdate(
        it.book,
        { $inc: { currentStock: -qty } },
        { session }
      );
    }

    await trip.save({ session });

    // Increase distributor trip count
    await Distributor.findByIdAndUpdate(
      distributor,
      { $inc: { totalTrips: 1 } },
      { session }
    );

    await session.commitTransaction();
    session.endSession();

    const populated = await Trip.findById(trip._id)
      .populate("distributor")
      .populate("items.book");

    res.status(201).json(populated);
  } catch (err) {
    console.error("Create Trip Error:", err);
    await session.abortTransaction();
    session.endSession();
    res.status(500).json({ message: "Error creating trip" });
  }
});

/* -----------------------------
   GET TRIPS
------------------------------ */
router.get("/", async (req, res) => {
  try {
    const { date } = req.query;
    const filter = date ? { date } : {};

    const trips = await Trip.find(filter)
      .populate("distributor")
      .populate("items.book")
      .sort({ date: -1 });

    res.json(trips);
  } catch (err) {
    res.status(500).json({ message: "Error fetching trips" });
  }
});

/* -----------------------------
   UPDATE RETURNS
------------------------------ */
// PATCH /api/trips/:id/returns
/* -----------------------------
   UPDATE RETURNS + UPDATE STOCK
------------------------------ */
// Expected body:
// {
//   "items": [
//     {
//       "bookId": "...",     // ObjectId string
//       "quantityReturn": 5,  // number
//       "amountReturned": 1200,
//       "differenceReason": "Some free copies"
//     },
//     ...
//   ]
// }
// PATCH /api/trips/:id/returns
router.patch("/:id/returns", async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const { items } = req.body;
    if (!Array.isArray(items)) {
      return res.status(400).json({ message: "items array is required" });
    }

    const trip = await Trip.findById(req.params.id).session(session);
    if (!trip) {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ message: "Trip not found" });
    }

    for (const incoming of items) {
      const {
        bookId,
        quantityOut,
        quantityReturn,
        quantitySold, // 👈 NEW
        amountReturned,
        differenceReason,
      } = incoming;

      if (!bookId) continue;

      const item = trip.items.find((i) => i.book.toString() === bookId);
      if (!item) continue;

      /* 1) quantityOut change -> adjust book stock */
      if (typeof quantityOut === "number") {
        const prevOut = item.quantityOut ?? 0;
        const newOut = quantityOut;
        const outDelta = newOut - prevOut; // +ve: more went out, -ve: some came back

        if (outDelta !== 0) {
          await Book.findByIdAndUpdate(
            item.book,
            { $inc: { currentStock: -outDelta } },
            { session }
          );
          item.quantityOut = newOut;
        }
      }

      /* 2) quantityReturn change -> adjust book stock */
      if (typeof quantityReturn === "number") {
        const prevRet = item.quantityReturn ?? 0;
        const newRet = quantityReturn;
        const retDelta = newRet - prevRet; // +ve: more returned, -ve: some returns reverted

        if (retDelta !== 0) {
          await Book.findByIdAndUpdate(
            item.book,
            { $inc: { currentStock: retDelta } },
            { session }
          );
          item.quantityReturn = newRet;
        }
      }

      /* 3) quantitySold – save safely, but DOES NOT affect stock */
      if (typeof quantitySold === "number") {
        const safeQtyOut = item.quantityOut ?? 0;
        const safeQtyRet = item.quantityReturn ?? 0;
        const maxPossibleSold = Math.max(safeQtyOut - safeQtyRet, 0);

        let safeSold = quantitySold;
        if (Number.isNaN(safeSold)) safeSold = 0;
        safeSold = Math.max(0, Math.min(safeSold, maxPossibleSold));

        item.quantitySold = safeSold;
      } else {
        // if not sent, keep existing or derive from out/return
        const safeQtyOut = item.quantityOut ?? 0;
        const safeQtyRet = item.quantityReturn ?? 0;
        const defaultSold = Math.max(safeQtyOut - safeQtyRet, 0);
        if (typeof item.quantitySold !== "number") {
          item.quantitySold = defaultSold;
        }
      }

      /* 4) amount + reason */
      if (typeof amountReturned === "number") {
        item.amountReturned = amountReturned;
      }
      if (typeof differenceReason === "string") {
        item.differenceReason = differenceReason;
      }
    }

    // Mark trip as completed
    trip.status = "COMPLETED";

    await trip.save({ session });

    /* 🔹 5) RECALCULATE distributor totals (all trips) */
    const distributorId = trip.distributor;

    // Get all trips for this distributor (you can filter by status if you want)
    const distTrips = await Trip.find({ distributor: distributorId }).session(
      session
    );

    let totalBooksSold = 0;
    let totalAmountCollected = 0;
    const totalTrips = distTrips.length;

    for (const t of distTrips) {
      for (const it of t.items) {
        const qtyOut = it.quantityOut ?? 0;
        const qtyRet = it.quantityReturn ?? 0;
        const maxPossibleSold = Math.max(qtyOut - qtyRet, 0);

        let sold =
          typeof it.quantitySold === "number" && !Number.isNaN(it.quantitySold)
            ? it.quantitySold
            : maxPossibleSold;
        sold = Math.max(0, Math.min(sold, maxPossibleSold));

        totalBooksSold += sold;
        totalAmountCollected += it.amountReturned ?? 0;
      }
    }

    await Distributor.findByIdAndUpdate(
      distributorId,
      {
        totalTrips,
        totalBooksSold,
        totalAmountCollected,
      },
      { session }
    );

    await session.commitTransaction();
    session.endSession();

    const populated = await Trip.findById(trip._id)
      .populate("distributor")
      .populate("items.book");

    res.json(populated);
  } catch (err) {
    console.error("Error updating trip returns:", err);
    await session.abortTransaction();
    session.endSession();
    res.status(400).json({
      message: "Error updating trip returns",
      error: err.message,
    });
  }
});

/* -----------------------------
   DELETE TRIP
   DELETE /api/trips/:id
   → revert net SOLD qty back to stock
------------------------------ */
router.delete("/:id", async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const trip = await Trip.findById(req.params.id).session(session);
    if (!trip) {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ message: "Trip not found" });
    }

    // revert stock for each item
    for (const item of trip.items) {
      const qtyOut = item.quantityOut || 0;
      const qtyRet = item.quantityReturn || 0;
      const sold = qtyOut - qtyRet; // net that left system

      if (!item.book) continue;
      if (sold <= 0) continue; // nothing to revert

      // Book stock: add sold back
      await Book.findByIdAndUpdate(
        item.book,
        { $inc: { currentStock: sold } },
        { session }
      );
    }

    // reduce distributor's trip count by 1 (not going below 0)
    if (trip.distributor) {
      await Distributor.findByIdAndUpdate(
        trip.distributor,
        { $inc: { totalTrips: -1 } },
        { session }
      );
    }

    await Trip.deleteOne({ _id: trip._id }).session(session);

    await session.commitTransaction();
    session.endSession();

    res.json({ message: "Trip deleted successfully" });
  } catch (err) {
    console.error("Delete trip error:", err);
    await session.abortTransaction();
    session.endSession();
    res.status(500).json({ message: "Failed to delete trip" });
  }
});

export default router;
