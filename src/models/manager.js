const mongoose = require("mongoose");

const managerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    phone: {
      type: String,
      required: function () {
        return this.authProvider !== "google";
      },
      trim: true,
    },

    gender: {
      type: String,
      enum: ["Male", "Female", "Other"],
      default : null
    },

    theaterName: {
      type: String,
      default: "",
      trim: true,
    },

    password: {
      type: String,
      required: function () {
        return this.authProvider !== "google";
      },
    },

    role: {
      type: String,
      default: "manager",
    },

    isVerified: {
      type: Boolean,
      default: false,
    },

    authProvider: {
      type: String,
      enum: ["local", "google"],
      default: "local",
    },

    isBlocked: {
      type: Boolean,
      default: false,
    },
    profileImage: {
      type: String,
      default: ""
    },
    profileImagePublicId: {
      type: String,
      default: null
    },
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model("Manager", managerSchema);
