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
    const { distributors, distributor, groupName, date, items, remarks } =
      req.body;

    if (!date) return res.status(400).json({ message: "Date is required" });

    if (!items || !Array.isArray(items) || items.length === 0)
      return res.status(400).json({ message: "Items array is required" });

    // Accept: distributor (single) OR distributors (multi)
    const selected =
      Array.isArray(distributors) && distributors.length > 0
        ? distributors
        : distributor
        ? [distributor]
        : [];

    if (selected.length === 0)
      return res.status(400).json({
        message: "Please select at least one distributor",
      });

    // Validate book field
    for (const it of items) {
      if (!it.book) {
        return res
          .status(400)
          .json({ message: "Each item must include a 'book' field" });
      }
    }

    const createdTrips = [];

    // Create independent trip for each distributor
    for (const distId of selected) {
      const tripDoc = {
        distributor: distId, // REQUIRED FIELD
        groupName: selected.length > 1 ? groupName || "" : "",
        date,
        remarks: remarks || "",
        status: "OUT",
        items: items.map((it) => ({
          book: it.book,
          quantityOut: Number(it.quantityOut ?? 0),
          quantityReturn: 0,
          quantitySold: 0,
          amountReturned: 0,
          differenceReason: "",
        })),
      };

      const trip = new Trip(tripDoc);

      // Stock logic (optional)
      for (const it of trip.items) {
        const qty = Number(it.quantityOut || 0);
        if (!qty) continue;

        await Book.findByIdAndUpdate(
          it.book,
          { $inc: { currentStock: -qty } },
          { session }
        );
      }

      await trip.save({ session });
      createdTrips.push(trip._id);
    }

    await session.commitTransaction();
    session.endSession();

    // Populate all created trips
    const populatedTrips = await Trip.find({ _id: { $in: createdTrips } })
      .populate("distributor")
      .populate("items.book");

    res.status(201).json({
      message: "Trips created successfully",
      count: populatedTrips.length,
      trips: populatedTrips,
    });
  } catch (err) {
    console.error("Create Trip Error:", err);
    await session.abortTransaction();
    session.endSession();
    res.status(500).json({
      message: "Failed to create trip",
      error: err.message,
    });
  }
});

/* -----------------------------
   GET TRIPS
------------------------------ */
// GET /api/trips
router.get("/", async (req, res) => {
  try {
    const query = {};

    if (req.query.date) {
      query.date = req.query.date;
    }

    const trips = await Trip.find(query)
      .populate("distributor")
      .populate("items.book")
      .lean();

    // Grouping descriptor:
    // If a trip is part of a group:
    // groupKey = groupName + date
    const grouped = trips.map((t) => ({
      ...t,
      isGroupMember: t.groupName && t.groupName.trim().length > 0,
      groupKey:
        t.groupName && t.groupName.trim().length > 0
          ? `${t.groupName.trim()}_${t.date}`
          : null,
    }));

    res.json(grouped);
  } catch (err) {
    res.status(500).json({
      message: "Error fetching trips",
      error: err.message,
    });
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
    const { items, cashAmount, onlineAmount } = req.body;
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

      // 🔹 Save cash / online amounts if provided
      if (typeof cashAmount === "number" && !Number.isNaN(cashAmount)) {
        trip.cashAmount = cashAmount;
      }
      if (typeof onlineAmount === "number" && !Number.isNaN(onlineAmount)) {
        trip.onlineAmount = onlineAmount;
      }

      // Mark trip as completed, recalc distributor totals, etc. (your existing code)
      trip.status = "COMPLETED";

      await trip.save({ session });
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
