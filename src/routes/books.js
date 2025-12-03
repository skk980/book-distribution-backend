import express from "express";
import { Book } from "../models/Book.js";

const router = express.Router();

// GET /api/books
router.get("/", async (req, res) => {
  try {
    const books = await Book.find().sort({ productName: 1 });
    res.json(books);
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error fetching books", error: err.message });
  }
});

// POST /api/books
router.post("/", async (req, res) => {
  try {
    const { productName, subcategory, salePrice, currentStock, notes } =
      req.body;

    if (!productName || !salePrice) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    // today's date
    const today = new Date().toISOString().slice(0, 10);

    // create stock history entry automatically
    const stockHistory = [];

    if (currentStock && Number(currentStock) > 0) {
      stockHistory.push({
        date: today,
        quantity: Number(currentStock),
        note: "Initial stock added on book creation",
      });
    }

    const newBook = await Book.create({
      productName,
      subcategory,
      salePrice,
      currentStock: Number(currentStock) || 0,
      notes,
      stockHistory,
    });

    res.status(201).json(newBook);
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error creating book", error: err.message });
  }
});

// PUT /api/books/:id
router.put("/:id", async (req, res) => {
  try {
    const book = await Book.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
    });
    if (!book) return res.status(404).json({ message: "Book not found" });
    res.json(book);
  } catch (err) {
    res
      .status(400)
      .json({ message: "Error updating book", error: err.message });
  }
});

// DELETE /api/books/:id
router.delete("/:id", async (req, res) => {
  try {
    const bookId = req.params.id;

    await Book.findByIdAndDelete(bookId);

    res.json({ message: "Book deleted successfully" });
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error deleting book", error: err.message });
  }
});

export default router;
