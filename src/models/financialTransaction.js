const mongoose = require("mongoose");

const financialTransactionSchema = new mongoose.Schema(
  {
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
      index: true,
    },
    bookingReference: {
      type: String,
      default: null,
      trim: true,
      uppercase: true,
      index: true,
    },
    paymentReference: {
      type: String,
      default: null,
      trim: true,
    },
    show: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Show",
      default: null,
      index: true,
    },
    theater: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theater",
      default: null,
      index: true,
    },
    manager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Manager",
      default: null,
      index: true,
    },
    transactionType: {
      type: String,
      enum: [
        "customer_collection",
        "platform_commission",
        "platform_discount_expense",
        "theater_earning",
        "customer_refund",
        "commission_reversal",
        "theater_earning_reversal",
        "theater_settlement",
        "theater_adjustment",
      ],
      required: true,
      index: true,
    },
    direction: {
      type: String,
      enum: ["credit", "debit"],
      required: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: [
        "pending_show_completion",
        "available_for_settlement",
        "settled",
        "completed",
        "reversed",
        "cancelled",
      ],
      default: "completed",
      index: true,
    },
    commissionRatePercent: {
      type: Number,
      default: 10,
      min: 0,
      max: 100,
    },
    commissionBasePaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    settlement: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TheaterSettlement",
      default: null,
      index: true,
    },
    referenceType: {
      type: String,
      default: "booking",
      trim: true,
    },
    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    actorType: {
      type: String,
      enum: ["system", "admin", "user", "manager"],
      default: "system",
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

financialTransactionSchema.index({ theater: 1, transactionType: 1, status: 1 });
financialTransactionSchema.index({ show: 1, transactionType: 1, status: 1 });
financialTransactionSchema.index({ createdAt: -1 });

module.exports =
  mongoose.models.FinancialTransaction ||
  mongoose.model("FinancialTransaction", financialTransactionSchema);
