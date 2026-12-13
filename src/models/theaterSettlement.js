const mongoose = require("mongoose");

const theaterSettlementSchema = new mongoose.Schema(
  {
    settlementReference: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    theater: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theater",
      required: true,
      index: true,
    },
    manager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Manager",
      required: true,
      index: true,
    },
    totalAmountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    grossEarningsPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    adjustmentsDeductedPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ["pending", "processing", "completed", "failed", "reversed"],
      default: "completed",
      index: true,
    },
    settlementMethod: {
      type: String,
      enum: ["simulated", "manual_demo"],
      default: "simulated",
    },
    isSimulated: {
      type: Boolean,
      default: true,
    },
    bookingCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    periodStart: {
      type: Date,
      default: null,
    },
    periodEnd: {
      type: Date,
      default: null,
    },
    processedByAdmin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
    processedAt: {
      type: Date,
      default: Date.now,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    description: {
      type: String,
      default: "Simulated theater settlement (Demo Mode — no real bank transfer)",
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

theaterSettlementSchema.index({ theater: 1, processedAt: -1 });
theaterSettlementSchema.index({ manager: 1, processedAt: -1 });

module.exports =
  mongoose.models.TheaterSettlement ||
  mongoose.model("TheaterSettlement", theaterSettlementSchema);
