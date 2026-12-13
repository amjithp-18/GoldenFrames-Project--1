const mongoose = require("mongoose");

const settlementItemSchema = new mongoose.Schema(
  {
    settlement: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TheaterSettlement",
      required: true,
      index: true,
    },
    financialTransaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FinancialTransaction",
      required: true,
      unique: true, // Prevents duplicate settlement of the same earning
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
      index: true,
    },
    theater: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theater",
      required: true,
      index: true,
    },
    itemType: {
      type: String,
      enum: ["earning", "adjustment_recovery"],
      default: "earning",
    },
    amountPaise: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: ["completed", "reversed"],
      default: "completed",
    },
  },
  {
    timestamps: true,
  }
);

module.exports =
  mongoose.models.SettlementItem ||
  mongoose.model("SettlementItem", settlementItemSchema);
