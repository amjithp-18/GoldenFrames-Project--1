const mongoose = require("mongoose");

const scannerAuthorizationSchema = new mongoose.Schema(
  {
    theater: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Theater",
      required: true,
      index: true,
    },
    createdByManager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Manager",
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    deviceLabel: {
      type: String,
      default: "",
      trim: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    isUsed: {
      type: Boolean,
      default: false,
      index: true,
    },
    usedAt: {
      type: Date,
      default: null,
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

// Cleanup index only; backend middleware always checks expiresAt explicitly
scannerAuthorizationSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 86400 }
);

module.exports =
  mongoose.models.ScannerAuthorization ||
  mongoose.model("ScannerAuthorization", scannerAuthorizationSchema);
