const mongoose = require("mongoose");

const theaterScannerSessionSchema = new mongoose.Schema(
  {
    theater: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theater",
      required: true,
      index: true,
    },
    authorizedByManager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Manager",
      required: true,
    },
    authorization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ScannerAuthorization",
      default: null,
    },
    sessionTokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    deviceName: {
      type: String,
      required: true,
      trim: true,
    },
    userAgent: {
      type: String,
      default: "",
      trim: true,
    },
    authorizedAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    lastActivityAt: {
      type: Date,
      default: Date.now,
    },
    isRevoked: {
      type: Boolean,
      default: false,
      index: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

theaterScannerSessionSchema.index({ theater: 1, isRevoked: 1, expiresAt: 1 });

module.exports =
  mongoose.models.TheaterScannerSession ||
  mongoose.model("TheaterScannerSession", theaterScannerSessionSchema);
