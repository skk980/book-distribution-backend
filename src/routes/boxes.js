import express from "express";
import { Box } from "../models/Box.js";

const router = express.Router();

// GET /api/boxes
router.get("/", async (req, res) => {
  try {
    const boxes = await Box.find().populate("items.book");
    res.json(boxes);
  } catch (err) {
    res.status(500).json({ message: "Error fetching boxes", error: err.message });
  }
});

// POST /api/boxes
router.post("/", async (req, res) => {
  try {
    const { boxName, notes, items } = req.body;
    const box = await Box.create({ boxName, notes, items });
    res.status(201).json(box);
  } catch (err) {
    res.status(400).json({ message: "Error creating box", error: err.message });
  }
});

// PUT /api/boxes/:id
router.put("/:id", async (req, res) => {
  try {
    const box = await Box.findByIdAndUpdate(req.params.id, req.body, {
      new: true
    }).populate("items.book");
    if (!box) return res.status(404).json({ message: "Box not found" });
    res.json(box);
  } catch (err) {
    res.status(400).json({ message: "Error updating box", error: err.message });
  }
});

export default router;
