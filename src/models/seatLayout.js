const mongoose = require("mongoose");

/**
 * Seat Category Schema
 * Represents a seating tier (e.g. Standard, Premium, VIP, Recliner) with base pricing and UI color.
 */
const seatCategorySchema = new mongoose.Schema(
  {
    categoryId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
      default: 150,
    },
    color: {
      type: String,
      default: "#3b82f6",
      trim: true,
    },
  },
  { _id: false }
);

/**
 * Single Seat Cell Schema
 * Represents an individual position in the auditorium grid.
 */
const seatCellSchema = new mongoose.Schema(
  {
    seatId: {
      type: String,
      required: function () {
        return this.type === "seat" || this.type === "blocked";
      },
      default: null,
      trim: true,
    },
    colIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    seatNumber: {
      type: Number,
      default: null,
    },
    category: {
      type: String,
      default: function () {
        return this.type === "seat" || this.type === "blocked" ? "standard" : null;
      },
      trim: true,
      lowercase: true,
    },
    type: {
      type: String,
      enum: ["seat", "space", "aisle", "blocked"],
      default: "seat",
    },
    aisleWidth: {
      type: Number,
      default: 1,
      min: 0.5,
      max: 4,
    },
    price: {
      type: Number,
      default: null,
      min: 0,
    },
  },
  { _id: false }
);

/**
 * Row Configuration Schema
 * Supports variable row lengths, customized row labels, and cell definitions.
 */
const seatRowSchema = new mongoose.Schema(
  {
    rowIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    rowLabel: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    seatCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    seats: [seatCellSchema],
  },
  { _id: false }
);

/**
 * Horizontal Row Aisle Schema
 * Represents an aisle walkway running horizontally between two rows.
 */
const rowAisleSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      default: null,
      trim: true,
    },
    afterRowIndex: {
      type: Number,
      required: true,
      min: 0,
    },
    type: {
      type: String,
      default: "aisle",
    },
    aisleWidth: {
      type: Number,
      default: 1,
      min: 0.5,
      max: 4,
    },
    removedCols: {
      type: [Number],
      default: [],
    },
  },
  { _id: false }
);

/**
 * SeatLayout Schema
 * Stores the physical auditorium configuration for a screen.
 * Strictly separates physical seat definitions from show-specific seat availability.
 */
const seatLayoutSchema = new mongoose.Schema(
  {
    screen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Screen",
      required: true,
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
    name: {
      type: String,
      required: true,
      trim: true,
      default: "Standard Layout",
    },
    version: {
      type: Number,
      default: 1,
      min: 1,
    },
    status: {
      type: String,
      enum: ["draft", "published", "archived"],
      default: "draft",
      index: true,
    },
    isPublished: {
      type: Boolean,
      default: false,
      index: true,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    gridRows: {
      type: Number,
      required: true,
      min: 1,
      max: 26,
    },
    gridCols: {
      type: Number,
      required: true,
      min: 1,
      max: 50,
    },
    categories: {
      type: [seatCategorySchema],
      default: [
        { categoryId: "standard", name: "Standard", price: 150, color: "#3b82f6" },
        { categoryId: "premium", name: "Premium", price: 220, color: "#10b981" },
        { categoryId: "vip", name: "VIP", price: 320, color: "#f59e0b" },
        { categoryId: "recliner", name: "Recliner", price: 420, color: "#ec4899" },
      ],
    },
    rowAisles: {
      type: [rowAisleSchema],
      default: [],
    },
    rows: [seatRowSchema],
    totalSeats: {
      type: Number,
      default: 0,
      min: 0,
    },
    activeSeats: {
      type: Number,
      default: 0,
      min: 0,
    },
    blockedSeats: {
      type: Number,
      default: 0,
      min: 0,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Compound indexes for optimal queries and layout versioning
seatLayoutSchema.index({ screen: 1, status: 1, isDeleted: 1 });
seatLayoutSchema.index({ screen: 1, version: -1 });
seatLayoutSchema.index({ theater: 1, isDeleted: 1 });
seatLayoutSchema.index({ manager: 1, isDeleted: 1 });

/**
 * Pre-validate / pre-save hook to compute accurate summary metrics:
 * - totalSeats: all physically existing seats (active + blocked)
 * - activeSeats: sellable seats (type === 'seat')
 * - blockedSeats: non-sellable physical seats (type === 'blocked')
 * Aisle/space cells do not count towards seat totals.
 */
seatLayoutSchema.pre("validate", function () {
  if (Array.isArray(this.rows)) {
    let total = 0;
    let active = 0;
    let blocked = 0;

    this.rows.forEach((row) => {
      let rowSellable = 0;
      if (Array.isArray(row.seats)) {
        row.seats.forEach((seat) => {
          if (seat.type === "seat") {
            active += 1;
            total += 1;
            rowSellable += 1;
          } else if (seat.type === "blocked") {
            blocked += 1;
            total += 1;
          }
        });
      }
      row.seatCount = rowSellable;
    });

    this.totalSeats = total;
    this.activeSeats = active;
    this.blockedSeats = blocked;
  }
});

module.exports = mongoose.models.SeatLayout || mongoose.model("SeatLayout", seatLayoutSchema);
