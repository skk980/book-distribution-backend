import express from "express";
import { Distributor } from "../models/Distributor.js";

const router = express.Router();

// GET /api/distributors
router.get("/", async (req, res) => {
  try {
    const distributors = await Distributor.find().sort({ name: 1 });
    res.json(distributors);
  } catch (err) {
    res.status(500).json({
      message: "Error fetching distributors",
      error: err.message
    });
  }
});

// POST /api/distributors
router.post("/", async (req, res) => {
  try {
    const distributor = await Distributor.create(req.body);
    res.status(201).json(distributor);
  } catch (err) {
    res.status(400).json({
      message: "Error creating distributor",
      error: err.message
    });
  }
});

// PUT /api/distributors/:id
router.put("/:id", async (req, res) => {
  try {
    const distributor = await Distributor.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true }
    );
    if (!distributor)
      return res.status(404).json({ message: "Distributor not found" });
    res.json(distributor);
  } catch (err) {
    res.status(400).json({
      message: "Error updating distributor",
      error: err.message
    });
  }
});

export default router;
