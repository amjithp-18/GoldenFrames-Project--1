const mongoose = require("mongoose");
const managerService = require("../services/managerServices");
const Manager = require("../models/manager");
const Theater = require("../models/theater");
const Screen = require("../models/screen");
const { getCoordinates } = require("../services/geocodeServices");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

exports.loadRegister = (req, res) => {
  res.render("manager/register", {
    error: null,
    success: null,
    fieldErrors: {},
    oldInput: {},
  });
};

exports.register = async (req, res) => {
  try {
    const result = await managerService.register(req.body, req.session);

    if (!result.success) {
      return res.render("manager/register", {
        error: result.message,
        success: null,
        fieldErrors: result.fieldErrors || {},
        oldInput: {
          name: req.body.name || "",
          email: req.body.email || "",
          phone: req.body.phone || "",
          theaterName: req.body.theaterName || "",
        },
      });
    }

    return res.redirect("/manager/verify-otp");
  } catch (error) {
    console.log(error);

    return res.render("manager/register", {
      error: "Something went wrong.",
      success: null,
      fieldErrors: {},
      oldInput: {
        name: req.body.name || "",
        email: req.body.email || "",
        phone: req.body.phone || "",
        theaterName: req.body.theaterName || "",
      },
    });
  }
};

exports.loadVerifyOtp = (req, res) => {
  try {
    if (!req.session.managerData) {
      return res.redirect("/manager/register");
    }

    res.render("manager/verify-otp", {
      error: null,
      success: null,
    });
  } catch (error) {
    console.log(error);

    res.redirect("/manager/register");
  }
};

exports.verifyOtp = async (req, res) => {
  try {
    const otp =
      (req.body.otp1 || "") +
      (req.body.otp2 || "") +
      (req.body.otp3 || "") +
      (req.body.otp4 || "") +
      (req.body.otp5 || "") +
      (req.body.otp6 || "");

    const result = await managerService.verifyOtp({ otp }, req.session);

    if (!result.success) {
      return res.render("manager/verify-otp", {
        error: result.message,
        success: null,
      });
    }

    return res.redirect("/manager/login?success=Registration successful");
  } catch (error) {
    console.error("Manager OTP Verification Error:", error);
    return res.render("manager/verify-otp", {
      error: "Something went wrong.",
      success: null,
    });
  }
};

exports.loadLogin = (req, res) => {
  const error = req.query.error || null;
  const success = req.query.success || null;
  res.render("manager/login", {
    error,
    success,
  });
};

exports.login = async (req, res) => {
    try {

        const result = await managerService.login(req.body);

        if (!result.success) {
            return res.render("manager/login", {
                error: result.message,
                success: null
            });
        }

        if (result.manager && result.manager.isBlocked) {
            return res.render("manager/login", {
                error: "Your account has been blocked by admin. Contact support.",
                success: null
            });
        }

        const tempUser = req.session.user;
        const tempAdmin = req.session.admin;
        const tempPassport = req.session.passport;

        req.session.regenerate((err) => {
            if (err) console.log("Session regeneration error:", err);
            
            if (tempUser) req.session.user = tempUser;
            if (tempAdmin) req.session.admin = tempAdmin;
            if (tempPassport) req.session.passport = tempPassport;

            req.session.manager = {
                id: result.manager._id,
                theaterId: result.manager.theaterId,
                name: result.manager.name,
                profileImage: result.manager.profileImage || ""
            };

            req.session.save((err) => {
                if (err) {
                    console.log(err);
                    return res.render("manager/login", {
                        error: "Something went wrong. Please try again.",
                        success: null
                    });
                }

                return res.redirect("/manager/dashboard");
            });
        });

    } catch (error) {
        console.log(error);

        return res.render("manager/login", {
            error: "Something went wrong. Please try again.",
            success: null
        });
    }
};

exports.loadForgotPassword = (req, res) => {
  res.render("manager/forgot-password", {
    error: null,
    success: null,
  });
};

exports.forgotPassword = async (req, res) => {
  try {
    const result = await managerService.forgotPassword(req.body, req.session);

    if (!result.success) {
      return res.render("manager/forgot-password", {
        error: result.message,
        success: null,
      });
    }

    return res.redirect("/manager/verify-email");
  } catch (error) {
    console.log(error);

    return res.render("manager/forgot-password", {
      error: "Something went wrong.",
      success: null,
    });
  }
};

exports.loadVerifyEmail = (req, res) => {
  console.log("OTP:", req.session.managerResetOtp);
  console.log("Email:", req.session.managerResetEmail);
  res.render("manager/verify-email", {
    error: null,
    success: null,
  });
};

exports.verifyEmail = async (req, res) => {
  try {
    console.log("Body:", req.body);

    const result = await managerService.verifyEmail(req.body, req.session);

    console.log(result);

    if (!result.success) {
      return res.render("manager/verify-email", {
        error: result.message,
        success: null,
      });
    }

    req.session.managerResetVerified = true;
    return res.redirect("/manager/reset-password");
  } catch (error) {
    console.log(error);
    return res.render("manager/verify-email", {
      error: "Something went wrong.",
      success: null,
    });
  }
};

exports.loadResetPassword = (req, res) => {
  if (!req.session.managerResetVerified) {
    return res.redirect("/manager/forgot-password");
  }

  res.render("manager/reset-password", {
    error: null,
    success: null,
  });
};

exports.resetPassword = async (req, res) => {
  try {
    const result = await managerService.resetPassword(req.body, req.session);

    if (!result.success) {
      return res.render("manager/reset-password", {
        error: result.message,
        success: null,
      });
    }

    return res.redirect("/manager/login");
  } catch (error) {
    console.log("Reset Password Error:", error);

    return res.render("manager/reset-password", {
      error: "Something went wrong.",
      success: null,
    });
  }
};

exports.loadDashboard = (req, res) => {
  res.render("manager/dashboard");
};

exports.logout = (req, res) => {
    delete req.session.manager;

    const saveAndRedirect = () => {
        req.session.save((err) => {
            if (err) {
                return res.redirect("/manager/dashboard");
            }
            return res.redirect("/manager/login");
        });
    };

    if (req.logout) {
        req.logout({ keepSessionInfo: true }, (err) => {
            if (err) console.error("Manager passport logout error:", err);
            saveAndRedirect();
        });
    } else {
        saveAndRedirect();
    }
};



exports.googleCallback = async (req, res) => {
  try {
    const manager = await Manager.findById(req.user._id);

    if (manager && manager.isBlocked) {
      if (req.logout) {
        req.logout({ keepSessionInfo: true }, () => {});
      }
      delete req.session.manager;
      return res.redirect(
        "/manager/login?error=" +
          encodeURIComponent("Your account has been blocked by admin. Contact support.")
      );
    }

    // Store under req.session.manager — the single source of truth for manager identity
    req.session.manager = {
      id: req.user._id,
      name: req.user.name || "",
      email: req.user.email || "",
      profileImage: req.user.profileImage || "",
    };

    req.session.save((err) => {
      if (err) {
        console.log("Google callback session save error:", err);
        return res.redirect("/manager/login");
      }
      res.redirect("/manager/dashboard");
    });
  } catch (error) {
    console.error("Manager Google callback error:", error);
    res.redirect("/manager/login");
  }
};

exports.loadProfile = async (req, res) => {
  try {
    const manager = await managerService.getProfile(req.session.manager.id);

    if (!manager) {
      return res.redirect("/manager/login");
    }

    res.render("manager/profile", { manager });
  } catch (error) {
    console.log(error);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("error");
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const { name, phone, gender } = req.body;

    const updatedManager = await managerService.updateProfile(
      req.session.manager.id,
      { name, phone, gender },
    );

    // Update session cache
    if (req.session.manager) {
      req.session.manager.name = updatedManager.name;
    }

    req.session.save((err) => {
      if (err) console.log("Session save error:", err);
      return res.redirect("/manager/profile");
    });
  } catch (err) {
    console.log(err);
    return res.redirect("/manager/profile");
  }
};

exports.sendChangeEmailOtp = async (req, res) => {
  try {
    const { email } = req.body;
    const result = await managerService.sendChangeEmailOtp(req.session, email); // uses req.session.manager.id internally
    return res.status(HTTP_STATUS.OK).json(result);
  } catch (error) {
    console.log(error);
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message,
    });
  }
};

exports.verifyChangeEmailOtp = async (req, res) => {
  try {
    const { otp } = req.body;
    const result = await managerService.verifyChangeEmailOtp(
      req.session,
      req.session.manager.id,
      otp,
    );

    // Update session email cache
    if (result.success && req.session.manager) {
      req.session.manager.email = result.manager.email;
    }

    req.session.save((err) => {
      if (err) console.log("Session save error:", err);
      return res.status(HTTP_STATUS.OK).json(result);
    });
  } catch (err) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message,
    });
  }
};

exports.changePassword = async (req, res) => {
  try {
    const result = await managerService.changePassword(
      req.session.manager.id,
      req.body,
    );
    return res.status(HTTP_STATUS.OK).json(result);
  } catch (err) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message,
    });
  }
};

exports.uploadProfileImage = async (req, res) => {
  try {
    const result = await managerService.uploadProfileImage(
      req.session.manager.id,
      req.file,
    );

    // Update session profileImage cache
    if (result.success && req.session.manager) {
      req.session.manager.profileImage = result.profileImage;
    }

    req.session.save((err) => {
      if (err) console.log("Session save error:", err);
      return res.status(HTTP_STATUS.OK).json(result);
    });
  } catch (err) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: err.message,
    });
  }
};

exports.loadTheaters = async (req, res) => {
  try {
    const currentManagerId = req.session.manager?.id || req.session.manager?._id || req.session.managerId;

    // Build search filter if ?q= query param is present
    const searchQuery = req.query.q ? req.query.q.trim() : "";
    const filter = {
      managerId: currentManagerId,
      isDeleted: { $ne: true },
    };

    if (searchQuery) {
      const escapedQuery = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name:    { $regex: escapedQuery, $options: "i" } },
        { city:    { $regex: escapedQuery, $options: "i" } },
        { address: { $regex: escapedQuery, $options: "i" } },
      ];
    }

    const theaters = await Theater.find(filter).sort({ createdAt: -1 });

    // Stats are always based on the full (unfiltered) count
    const allTheaters = searchQuery
      ? await Theater.find({ managerId: currentManagerId, isDeleted: { $ne: true } })
      : theaters;

    const totalTheaters = allTheaters.length;
    const totalScreens  = allTheaters.reduce((sum, t) => sum + (Number(t.screens) || 0), 0);

    const success = req.query.success || null;
    const error   = req.query.error   || null;

    res.render("manager/theaters", {
      theaters,
      totalTheaters,
      totalScreens,
      searchQuery,
      success,
      error,
    });
  } catch (error) {
    console.error(error);
    res.render("manager/theaters", {
      theaters: [],
      totalTheaters: 0,
      totalScreens: 0,
      searchQuery: "",
      error: "Failed to load theaters",
      success: null,
    });
  }
};

exports.loadAddTheater = async (req, res) => {
  try {
    res.render("manager/add-theater", {
      theater: {},
      errors: {},
      error: null,
      success: req.query.success || null,
    });
  } catch (error) {
    console.error("Error loading add theater page:", error);
    res.redirect("/manager/theaters?error=" + encodeURIComponent("Failed to load page"));
  }
};


exports.addTheater = async (req, res) => {
  try {
    const {
      name,
      email,
      phone,
      pincode,
      state,
      city,
      district,
      country,
      address,
      latitude,
      longitude
    } = req.body;

    const errors = {};

    // ---------------- VALIDATION ---------------- //

    const validateTheaterName = (rawValue) => {
      const value = typeof rawValue === "string" ? rawValue.trim() : "";
      if (!value) {
        return "Theater name is required.";
      }
      if (value.length < 3) {
        return "Theater name must be at least 3 characters.";
      }
      if (value.length > 100) {
        return "Theater name must not exceed 100 characters.";
      }
      if (!/[A-Za-z]/.test(value)) {
        return "Theater name must contain letters and cannot be only numbers or special characters.";
      }
      if (!/^[A-Za-z0-9\s'’\-.,&():/+!]+$/.test(value)) {
        return "Theater name contains unsupported special characters.";
      }
      const alnumChars = value.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (/(.)\1{3,}/i.test(value) || new Set(alnumChars).size < 2) {
        return "Please enter a valid theater name without repeated meaningless characters.";
      }
      return null;
    };

    const validateStreetAddress = (rawValue) => {
      const value = typeof rawValue === "string" ? rawValue.trim() : "";
      if (!value) {
        return "Street address is required.";
      }
      if (value.length < 5) {
        return "Street address must be at least 5 characters.";
      }
      if (value.length > 250) {
        return "Street address must not exceed 250 characters.";
      }
      if (!/[A-Za-z]/.test(value)) {
        return "Street address must contain a valid street, area, or landmark name.";
      }
      if (!/^[A-Za-z0-9\s,.\-/#&'():]+$/.test(value)) {
        return "Street address contains unsupported special characters.";
      }
      const alnumChars = value.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (/(.)\1{4,}/i.test(value) || new Set(alnumChars).size < 2) {
        return "Please enter a meaningful street address without repeated meaningless characters.";
      }
      return null;
    };

    const nameError = validateTheaterName(name);
    if (nameError) {
      errors.name = nameError;
    }

    if (!state || !state.trim()) {
      errors.state = "State is required. Please select a location.";
    }

    if (!city || !city.trim()) {
      errors.city = "City is required. Please select a location.";
    }

    const addressError = validateStreetAddress(address);
    if (addressError) {
      errors.address = addressError;
    }

    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!email || !email.trim()) {
      errors.email = "Email address is required.";
    } else if (!emailRegex.test(email.trim())) {
      errors.email = "Please enter a valid email address.";
    }

    const phoneRegex = /^\d{10}$/;
    if (!phone || !String(phone).trim()) {
      errors.phone = "Contact number is required.";
    } else if (!phoneRegex.test(String(phone).trim())) {
      errors.phone = "Contact number must be exactly 10 digits.";
    }

    const pincodeRegex = /^\d{6}$/;
    if (!pincode || !String(pincode).trim()) {
      errors.pincode = "Pincode is required.";
    } else if (!pincodeRegex.test(String(pincode).trim())) {
      errors.pincode = "Pincode must be exactly 6 digits.";
    }

    // Validate Geographic Coordinates
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      errors.location = "Please search and select a valid theater location from the suggestions.";
    }

    // ---------------- HANDLE VALIDATION ERRORS ---------------- //

    const isApiOrAjax =
      req.xhr ||
      req.headers["x-requested-with"] === "XMLHttpRequest" ||
      (req.headers.accept && req.headers.accept.includes("application/json")) ||
      (req.headers["content-type"] && req.headers["content-type"].includes("application/json"));

    if (Object.keys(errors).length > 0) {
      const firstErrorMessage = Object.values(errors)[0];

      if (isApiOrAjax) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: firstErrorMessage,
          errors
        });
      }

      return res.status(HTTP_STATUS.BAD_REQUEST).render("manager/add-theater", {
        theater: req.body,
        errors,
        error: firstErrorMessage,
        success: null
      });
    }

    const facilities = req.body.facilities
      ? (Array.isArray(req.body.facilities)
          ? req.body.facilities
          : [req.body.facilities])
      : [];

    // Create theater with GeoJSON coordinates [longitude, latitude] and Cloudinary uploads
    const newTheater = await managerService.createTheater(
      {
        managerId: req.session.manager.id || req.session.manager._id,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: String(phone).trim(),
        pincode: String(pincode).trim(),
        state: state.trim(),
        city: city.trim(),
        district: (district || "").trim(),
        country: (country || "India").trim(),
        address: address.trim(),

        // ⭐ GEOJSON POINT: [longitude, latitude]
        location: {
          type: "Point",
          coordinates: [lng, lat],
        },

        facilities,
        status: "pending",
        screens: 0,
      },
      req.files
    );

    // ---------------- RESPONSE ---------------- //

    if (isApiOrAjax) {
      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: MESSAGES.THEATER.ADDED_SUCCESS,
        theater: newTheater
      });
    }

    return res.redirect(
      "/manager/theaters?success=" +
      encodeURIComponent(MESSAGES.THEATER.ADDED_SUCCESS)
    );

  } catch (err) {
    console.error("Error adding theater:", err);

    const isApiOrAjax =
      req.xhr ||
      req.headers["x-requested-with"] === "XMLHttpRequest" ||
      (req.headers.accept && req.headers.accept.includes("application/json")) ||
      (req.headers["content-type"] && req.headers["content-type"].includes("application/json"));

    if (isApiOrAjax) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: MESSAGES.COMMON.SERVER_ERROR
      });
    }

    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("manager/add-theater", {
      theater: req.body,
      errors: {},
      error: MESSAGES.THEATER.SAVE_ERROR,
      success: null
    });
  }
};

exports.loadEditTheater = async (req, res) => {
  try {
    const { id } = req.params;
    const currentManagerId = req.session.manager?.id || req.session.manager?._id || req.session.managerId;
    const theater = await Theater.findOne({
      _id: id,
      managerId: currentManagerId,
      isDeleted: { $ne: true },
    });

    if (!theater) {
      return res.redirect("/manager/theaters?error=" + encodeURIComponent("Theater not found or unauthorized"));
    }

    res.render("manager/edit-theater", {
      theater,
      error: null,
      errors: {},
      success: req.query.success || null,
    });
  } catch (error) {
    console.error("Error loading edit theater:", error);
    res.redirect("/manager/theaters?error=" + encodeURIComponent("Failed to load theater details"));
  }
};

exports.updateTheater = async (req, res) => {
  const isApiOrAjax =
    req.xhr ||
    req.headers["x-requested-with"] === "XMLHttpRequest" ||
    (req.headers.accept && req.headers.accept.includes("application/json")) ||
    (req.headers["content-type"] && req.headers["content-type"].includes("application/json"));

  try {
    const { id } = req.params;
    const currentManagerId = req.session.manager?.id || req.session.manager?._id || req.session.managerId;

    const theater = await Theater.findOne({
      _id: id,
      managerId: currentManagerId,
      isDeleted: { $ne: true },
    });

    if (!theater) {
      if (isApiOrAjax) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({
          success: false,
          message: MESSAGES.THEATER.UNAUTHORIZED_EDIT,
        });
      }
      return res.redirect("/manager/theaters?error=" + encodeURIComponent(MESSAGES.THEATER.UNAUTHORIZED_EDIT));
    }

    if (theater.status === "approved" && theater.isActive === false) {
      const blockedMsg = "This theater has been blocked by an administrator and cannot be modified.";
      if (isApiOrAjax) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: blockedMsg });
      }
      return res.redirect("/manager/theaters?error=" + encodeURIComponent(blockedMsg));
    }

    const isCurrentlyRejected = theater.status === "rejected";

    const result = isCurrentlyRejected
      ? await managerService.resubmitTheater(id, currentManagerId, req.body, req.files)
      : await managerService.updateTheater(id, currentManagerId, req.body, req.files);

    if (!result.success) {
      if (isApiOrAjax) {
        return res.status(result.statusCode || HTTP_STATUS.BAD_REQUEST).json(result);
      }
      return res.status(result.statusCode || HTTP_STATUS.BAD_REQUEST).render("manager/edit-theater", {
        theater: { ...theater.toObject(), ...req.body, _id: id },
        error: result.message,
        errors: result.errors || {},
        success: null,
      });
    }

    if (isApiOrAjax) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: result.message,
        theater: result.theater,
      });
    }

    return res.redirect("/manager/theaters?success=" + encodeURIComponent(result.message));
  } catch (err) {
    console.error("Error updating theater:", err);
    if (isApiOrAjax) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: MESSAGES.THEATER.UPDATE_ERROR,
      });
    }
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("manager/edit-theater", {
      theater: { ...req.body, _id: req.params.id },
      error: MESSAGES.THEATER.UPDATE_ERROR,
      errors: {},
      success: null,
    });
  }
};

exports.resubmitTheater = async (req, res) => {
  const isApiOrAjax =
    req.xhr ||
    req.headers["x-requested-with"] === "XMLHttpRequest" ||
    (req.headers.accept && req.headers.accept.includes("application/json")) ||
    (req.headers["content-type"] && req.headers["content-type"].includes("application/json"));

  try {
    const { id } = req.params;
    const currentManagerId = req.session.manager?.id || req.session.manager?._id || req.session.managerId;

    const result = await managerService.resubmitTheater(id, currentManagerId, req.body, req.files);

    if (!result.success) {
      if (isApiOrAjax) {
        return res.status(result.statusCode || HTTP_STATUS.BAD_REQUEST).json(result);
      }
      return res.status(result.statusCode || HTTP_STATUS.BAD_REQUEST).render("manager/edit-theater", {
        theater: { ...req.body, _id: id },
        error: result.message,
        errors: result.errors || {},
        success: null,
      });
    }

    if (isApiOrAjax) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: result.message,
        theater: result.theater,
      });
    }

    return res.redirect("/manager/theaters?success=" + encodeURIComponent(result.message));
  } catch (err) {
    console.error("Error resubmitting theater:", err);
    if (isApiOrAjax) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: MESSAGES.THEATER.RESUBMIT_FAILED,
      });
    }
    return res.redirect("/manager/theaters?error=" + encodeURIComponent(MESSAGES.THEATER.RESUBMIT_FAILED));
  }
};

exports.getTheaterByIdApi = async (req, res) => {
  try {
    const { id } = req.params;
    const currentManagerId = req.session.manager?.id || req.session.manager?._id || req.session.managerId;

    const result = await managerService.getTheaterById(id, currentManagerId);

    if (!result.success) {
      return res.status(result.statusCode || HTTP_STATUS.NOT_FOUND).json(result);
    }

    const theater = result.theater;
    const resolveUrl = (v) => (!v ? null : (v.startsWith("http") || v.startsWith("/")) ? v : `/uploads/${v}`);
    const bannerUrl = resolveUrl(theater.banner);
    const licenseUrl = resolveUrl(theater.license);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      theater: {
        _id: theater._id,
        name: theater.name,
        email: theater.email,
        phone: theater.phone,
        address: theater.address,
        city: theater.city,
        district: theater.district,
        state: theater.state,
        country: theater.country,
        pincode: theater.pincode,
        location: theater.location,
        facilities: theater.facilities || [],
        status: theater.status,
        rejectionReason: theater.rejectionReason,
        rejectedAt: theater.rejectedAt,
        resubmittedAt: theater.resubmittedAt,
        approvedAt: theater.approvedAt,
        banner: theater.banner,
        license: theater.license,
        bannerUrl,
        licenseUrl,
        screens: theater.screens,
        createdAt: theater.createdAt,
        updatedAt: theater.updatedAt,
      },
    });
  } catch (err) {
    console.error("Error fetching theater API:", err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: MESSAGES.THEATER.DETAILS_FAILED,
    });
  }
};

exports.deleteTheater = async (req, res) => {
  const isApiOrAjax =
    req.xhr ||
    req.headers["x-requested-with"] === "XMLHttpRequest" ||
    (req.headers.accept && req.headers.accept.includes("application/json")) ||
    (req.headers["content-type"] && req.headers["content-type"].includes("application/json"));

  try {
    const { id } = req.params;

    // Validate ObjectId format
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      if (isApiOrAjax) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: MESSAGES.THEATER.INVALID_ID });
      }
      return res.redirect("/manager/theaters?error=" + encodeURIComponent(MESSAGES.THEATER.INVALID_ID));
    }

    const currentManagerId = (req.session.manager?.id || req.session.manager?._id || req.session.managerId)?.toString();
    if (!currentManagerId) {
      if (isApiOrAjax) {
        return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.AUTH_REQUIRED });
      }
      return res.redirect("/manager/login");
    }

    // Fetch theater
    const theater = await Theater.findById(id);

    // If theater does not exist or already soft-deleted
    if (!theater || theater.isDeleted) {
      if (isApiOrAjax) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: MESSAGES.THEATER.NOT_FOUND });
      }
      return res.redirect("/manager/theaters?error=" + encodeURIComponent(MESSAGES.THEATER.NOT_FOUND));
    }

    // Authorization: only the manager who created the theater can delete it
    const theaterOwnerId = (theater.managerId || theater.manager)?.toString();
    if (theaterOwnerId !== currentManagerId) {
      if (isApiOrAjax) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: MESSAGES.THEATER.UNAUTHORIZED_DELETE });
      }
      return res.redirect("/manager/theaters?error=" + encodeURIComponent(MESSAGES.THEATER.UNAUTHORIZED_DELETE));
    }

    // Check dependencies (screens, shows, bookings)
    let hasActiveData = false;

    // 1. Check screens count on theater document
    if (theater.screens && Number(theater.screens) > 0) {
      hasActiveData = true;
    }

    // 2. Check dynamic models if registered in mongoose
    if (!hasActiveData && mongoose.models.Screen) {
      const screenCount = await mongoose.models.Screen.countDocuments({
        $or: [{ theaterId: theater._id }, { theater: theater._id }],
        isDeleted: { $ne: true },
      });
      if (screenCount > 0) hasActiveData = true;
    }

    if (!hasActiveData && mongoose.models.Show) {
      const showCount = await mongoose.models.Show.countDocuments({
        $or: [{ theaterId: theater._id }, { theater: theater._id }],
        isDeleted: { $ne: true },
      });
      if (showCount > 0) hasActiveData = true;
    }

    if (!hasActiveData && mongoose.models.Booking) {
      const bookingCount = await mongoose.models.Booking.countDocuments({
        $or: [{ theaterId: theater._id }, { theater: theater._id }],
      });
      if (bookingCount > 0) hasActiveData = true;
    }

    if (hasActiveData) {
      if (isApiOrAjax) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: MESSAGES.THEATER.CANNOT_DELETE_ACTIVE });
      }
      return res.redirect("/manager/theaters?error=" + encodeURIComponent(MESSAGES.THEATER.CANNOT_DELETE_ACTIVE));
    }

    // Perform Soft Delete
    theater.isDeleted = true;
    theater.deletedAt = new Date();
    await theater.save();

    console.log(`[Audit] Theater '${theater.name}' (ID: ${theater._id}) soft-deleted by manager ${currentManagerId} at ${theater.deletedAt.toISOString()}`);

    if (isApiOrAjax) {
      return res.status(HTTP_STATUS.OK).json({
        success: true,
        message: MESSAGES.THEATER.DELETE_SUCCESS,
        theaterId: theater._id,
      });
    }

    return res.redirect("/manager/theaters?success=" + encodeURIComponent(MESSAGES.THEATER.DELETE_SUCCESS));
  } catch (error) {
    console.error("Error deleting theater:", error);
    if (isApiOrAjax) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ success: false, message: MESSAGES.THEATER.DELETE_FAILED });
    }
    return res.redirect("/manager/theaters?error=" + encodeURIComponent(MESSAGES.THEATER.DELETE_FAILED));
  }
};

// ─── Screen Management ────────────────────────────────────────────────────────

exports.handleScreensRedirect = async (req, res) => {
  try {
    const currentManagerId = req.session.manager?.id || req.session.manager?._id || req.session.managerId;
    // Prefer finding an approved theater first, then any active theater
    const theater = await Theater.findOne({
      managerId: currentManagerId,
      isDeleted: { $ne: true },
      status: "approved",
    }).sort({ createdAt: -1 }) || await Theater.findOne({
      managerId: currentManagerId,
      isDeleted: { $ne: true },
    }).sort({ createdAt: -1 });

    if (theater) {
      return res.redirect(`/manager/theaters/${theater._id}/screens`);
    }

    return res.redirect("/manager/theaters?error=" + encodeURIComponent("Please register and have an approved theater to manage screens."));
  } catch (err) {
    console.error("Error in handleScreensRedirect:", err);
    return res.redirect("/manager/theaters");
  }
};

exports.loadScreens = async (req, res) => {
  try {
    const { theaterId } = req.params;

    if (!theaterId || !mongoose.Types.ObjectId.isValid(theaterId)) {
      return res.redirect("/manager/theaters?error=" + encodeURIComponent("Invalid theater ID"));
    }

    const currentManagerId = (req.session.manager?.id || req.session.manager?._id || req.session.managerId)?.toString();
    const theater = await Theater.findOne({
      _id: theaterId,
      isDeleted: { $ne: true },
    });

    if (!theater) {
      return res.redirect("/manager/theaters?error=" + encodeURIComponent("Theater not found"));
    }

    const theaterOwnerId = (theater.managerId || theater.manager)?.toString();
    if (theaterOwnerId !== currentManagerId) {
      return res.redirect("/manager/theaters?error=" + encodeURIComponent("Access denied: You do not own this theater"));
    }

    const screens = await Screen.find({
      theater: theater._id,
      isDeleted: { $ne: true },
    }).sort({ createdAt: -1 });

    res.render("manager/screens", {
      theater,
      screens,
      totalScreens: screens.length,
      error: req.query.error || null,
      success: req.query.success || null,
    });
  } catch (err) {
    console.error("Error loading screens:", err);
    res.redirect("/manager/theaters?error=" + encodeURIComponent("Failed to load screens"));
  }
};

exports.createScreen = async (req, res) => {
  const isApiOrAjax =
    req.xhr ||
    req.headers["x-requested-with"] === "XMLHttpRequest" ||
    (req.headers.accept && req.headers.accept.includes("application/json")) ||
    (req.headers["content-type"] && req.headers["content-type"].includes("application/json"));

  const { theaterId } = req.params;

  const respondError = (status, message, field = null) => {
    if (isApiOrAjax) {
      return res.status(status).json({
        success: false,
        message,
        errors: field ? { [field]: message } : {},
      });
    }
    return res.redirect(`/manager/theaters/${theaterId}/screens?error=` + encodeURIComponent(message));
  };

  try {
    const { name, screenType = "2D", totalRows, seatsPerRow } = req.body;

    // 1. Validate theaterId
    if (!theaterId || !mongoose.Types.ObjectId.isValid(theaterId)) {
      return respondError(HTTP_STATUS.BAD_REQUEST, MESSAGES.THEATER.INVALID_ID);
    }

    // 2. Authorization: Fetch theater and check ownership
    const currentManagerId = (req.session.manager?.id || req.session.manager?._id || req.session.managerId)?.toString();
    if (!currentManagerId) {
      return respondError(HTTP_STATUS.UNAUTHORIZED, MESSAGES.AUTH.ACCESS_DENIED);
    }

    const theater = await Theater.findOne({
      _id: theaterId,
      isDeleted: { $ne: true },
    });

    if (!theater) {
      return respondError(HTTP_STATUS.NOT_FOUND, MESSAGES.THEATER.NOT_FOUND);
    }

    const theaterOwnerId = (theater.managerId || theater.manager)?.toString();
    if (theaterOwnerId !== currentManagerId) {
      return respondError(HTTP_STATUS.FORBIDDEN, MESSAGES.AUTH.ACCESS_DENIED);
    }

    // 3. Business Rule: Only allow screen creation if theater.status === 'approved' and not blocked
    if (theater.status !== "approved") {
      return respondError(HTTP_STATUS.BAD_REQUEST, MESSAGES.SCREEN.UNAPPROVED_THEATER + " Theater is currently " + theater.status);
    }
    if (theater.isActive === false) {
      return respondError(HTTP_STATUS.FORBIDDEN, "Cannot add screens to a blocked theater.");
    }

    // 4. Input Validations
    // Screen Name: required, not empty
    const trimmedName = typeof name === "string" ? name.trim() : "";
    if (!trimmedName) {
      return respondError(HTTP_STATUS.BAD_REQUEST, MESSAGES.SCREEN.NAME_REQUIRED, "name");
    }

    // Screen Type: ['2D', '3D', 'IMAX']
    const validTypes = ["2D", "3D", "IMAX"];
    const chosenType = validTypes.includes(screenType) ? screenType : "2D";

    // Total Rows: 1 to 26
    const rowsNum = parseInt(totalRows, 10);
    if (isNaN(rowsNum) || rowsNum < 1 || rowsNum > 26) {
      return respondError(HTTP_STATUS.BAD_REQUEST, MESSAGES.SCREEN.INVALID_ROWS, "totalRows");
    }

    // Seats Per Row: 1 to 50
    const seatsNum = parseInt(seatsPerRow, 10);
    if (isNaN(seatsNum) || seatsNum < 1 || seatsNum > 50) {
      return respondError(HTTP_STATUS.BAD_REQUEST, MESSAGES.SCREEN.INVALID_SEATS_PER_ROW, "seatsPerRow");
    }

    // 5. Duplicate Check: Prevent duplicate screen names within same theater
    const duplicate = await Screen.findOne({
      theater: theater._id,
      name: { $regex: new RegExp("^" + trimmedName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i") },
      isDeleted: { $ne: true },
    });

    if (duplicate) {
      return respondError(HTTP_STATUS.BAD_REQUEST, MESSAGES.SCREEN.NAME_EXISTS, "name");
    }

    // 6. Processing: Calculate totalSeats and save
    const totalSeats = rowsNum * seatsNum;
    const newScreen = await Screen.create({
      theater: theater._id,
      name: trimmedName,
      screenType: chosenType,
      totalRows: rowsNum,
      seatsPerRow: seatsNum,
      totalSeats,
      isDeleted: false,
    });

    // Synchronize theater screens counter
    theater.screens = await Screen.countDocuments({
      theater: theater._id,
      isDeleted: { $ne: true },
    });
    await theater.save();

    console.log(`[Audit] Screen '${newScreen.name}' created for theater '${theater.name}' (ID: ${theater._id}) by manager ${currentManagerId}`);

    if (isApiOrAjax) {
      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: MESSAGES.SCREEN.CREATED,
        screen: newScreen,
      });
    }

    return res.redirect(`/manager/theaters/${theater._id}/screens?success=` + encodeURIComponent(MESSAGES.SCREEN.CREATED));
  } catch (err) {
    console.error("Create Screen Error - Name:", err.name);
    console.error("Create Screen Error - Message:", err.message);
    console.error("Create Screen Error - Stack:", err.stack);
    if (err.name === "ValidationError") {
      const validationErrors = Object.values(err.errors).map(e => e.message).join(", ");
      console.error("Mongoose Validation Errors:", validationErrors);
      if (isApiOrAjax) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: validationErrors });
      }
    }
    if (isApiOrAjax) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: process.env.NODE_ENV === "development"
          ? `Server error: ${err.message}`
          : MESSAGES.SCREEN.CREATE_FAILED
      });
    }
    return res.redirect(`/manager/theaters/${theaterId}/screens?error=` + encodeURIComponent(MESSAGES.SCREEN.CREATE_FAILED));
  }
};


