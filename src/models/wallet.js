const mongoose = require("mongoose");

const walletSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },

    balancePaise: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },

    currency: {
      type: String,
      default: "INR",
      enum: ["INR"],
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports =
  mongoose.models.Wallet ||
  mongoose.model("Wallet", walletSchema);