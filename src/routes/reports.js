import express from "express";
import { Trip } from "../models/Trip.js";

const router = express.Router();

// GET /api/reports/summary?date=YYYY-MM-DD (optional)
router.get("/summary", async (req, res) => {
  try {
    const { date } = req.query;
    const match = date ? { date } : {};

    const trips = await Trip.find(match).populate("items.book");

    let totalBooksSold = 0;
    let expectedAmount = 0;
    let amountCollected = 0;

    trips.forEach((trip) => {
      trip.items.forEach((item) => {
        const sold = Math.max(item.quantityOut - item.quantityReturn, 0);
        const price = item.book?.salePrice ?? 0;
        const expected = sold * price;

        totalBooksSold += sold;
        expectedAmount += expected;
        amountCollected += item.amountReturned || 0;
      });
    });

    res.json({
      totalBooksSold,
      expectedAmount,
      amountCollected,
      difference: amountCollected - expectedAmount
    });
  } catch (err) {
    res.status(500).json({
      message: "Error generating summary",
      error: err.message
    });
  }
});

// GET /api/reports/books?date=YYYY-MM-DD (per-book)
router.get("/books", async (req, res) => {
  try {
    const { date } = req.query;
    const match = date ? { date } : {};

    const trips = await Trip.find(match).populate("items.book");

    const map = new Map();

    trips.forEach((trip) => {
      trip.items.forEach((item) => {
        const book = item.book;
        if (!book) return;
        const key = book._id.toString();

        const sold = Math.max(item.quantityOut - item.quantityReturn, 0);
        const price = book.salePrice;
        const expected = sold * price;
        const collected = item.amountReturned || 0;

        if (!map.has(key)) {
          map.set(key, {
            bookId: key,
            productName: book.productName,
            totalOut: 0,
            totalReturned: 0,
            totalSold: 0,
            expectedAmount: 0,
            amountCollected: 0
          });
        }
        const b = map.get(key);
        b.totalOut += item.quantityOut;
        b.totalReturned += item.quantityReturn;
        b.totalSold += sold;
        b.expectedAmount += expected;
        b.amountCollected += collected;
      });
    });

    const result = Array.from(map.values()).map((b) => ({
      ...b,
      difference: b.amountCollected - b.expectedAmount
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({
      message: "Error generating per-book report",
      error: err.message
    });
  }
});

// GET /api/reports/distributors?date=YYYY-MM-DD
router.get("/distributors", async (req, res) => {
  try {
    const { date } = req.query;
    const match = date ? { date } : {};

    const trips = await Trip.find(match)
      .populate("distributor")
      .populate("items.book");

    const map = new Map();

    trips.forEach((trip) => {
      const d = trip.distributor;
      if (!d) return;
      const key = d._id.toString();

      if (!map.has(key)) {
        map.set(key, {
          distributorId: key,
          name: d.name,
          trips: 0,
          booksSold: 0,
          expectedAmount: 0,
          amountCollected: 0
        });
      }

      const agg = map.get(key);
      agg.trips += 1;

      trip.items.forEach((item) => {
        const sold = Math.max(item.quantityOut - item.quantityReturn, 0);
        const price = item.book?.salePrice ?? 0;
        const expected = sold * price;
        const collected = item.amountReturned || 0;

        agg.booksSold += sold;
        agg.expectedAmount += expected;
        agg.amountCollected += collected;
      });
    });

    const result = Array.from(map.values()).map((d) => ({
      ...d,
      difference: d.amountCollected - d.expectedAmount
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({
      message: "Error generating per-distributor report",
      error: err.message
    });
  }
});

// GET /api/reports/distributors/:id/books?date=YYYY-MM-DD
router.get("/distributors/:id/books", async (req, res) => {
  try {
    const { date } = req.query;
    const distributorId = req.params.id;

    const match = { distributor: distributorId };
    if (date) match.date = date;

    const trips = await Trip.find(match).populate("items.book");

    const rows = [];

    trips.forEach((trip) => {
      trip.items.forEach((item) => {
        const book = item.book;
        if (!book) return;

        const sold = Math.max(item.quantityOut - item.quantityReturn, 0);
        const price = book.salePrice;
        const expected = sold * price;
        const collected = item.amountReturned || 0;

        rows.push({
          date: trip.date,
          productName: book.productName,
          totalOut: item.quantityOut,
          totalReturned: item.quantityReturn,
          totalSold: sold,
          expectedAmount: expected,
          amountCollected: collected,
          difference: collected - expected
        });
      });
    });

    res.json(rows);
  } catch (err) {
    res.status(500).json({
      message: "Error generating distributor per-book report",
      error: err.message
    });
  }
});

export default router;
