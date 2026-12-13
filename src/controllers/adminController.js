const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const adminService = require("../services/adminServices");
const movieLifecycleService = require("../services/movieLifecycleService");
const Theater = require("../models/theater");
const Manager = require("../models/manager");
const Movie = require("../models/movies");
const user = require("../models/user");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

exports.loadLogin = (req, res) => {
  const success = req.session.success;
  req.session.success = null; // Clear after showing once

  res.render("admin/login", {
    success,
    error: null,
  });
};
exports.login = async (req, res) => {
  try {
    const result = await adminService.login(req.body);

    if (result.success) {
      const tempUser = req.session.user;
      const tempManager = req.session.manager;
      const tempPassport = req.session.passport;

      req.session.regenerate((err) => {
        if (err) console.log("Session regeneration error:", err);

        if (tempUser) req.session.user = tempUser;
        if (tempManager) req.session.manager = tempManager;
        if (tempPassport) req.session.passport = tempPassport;

        req.session.admin = {
          id: result.admin._id,
          email: result.admin.email,
        };

        req.session.save((err) => {
          if (err) {
            console.log(err);
            return res.render("admin/login", {
              error: "Session error",
              success: null,
            });
          }
          return res.redirect("/admin/dashboard");
        });
      });

      return;
    }

    return res.render("admin/login", { error: result.message, success: null });
  } catch (error) {
    console.error("Error during admin login:", error);
    return res.render("admin/login", {
      error: "An error occurred while logging in.",
      success: null,
    });
  }
};

exports.loadDashboard = async (req, res) => {
  try {
    const pendingCount = await Theater.countDocuments({
      status: "pending",
      isDeleted: { $ne: true },
    });
    res.render("admin/dashboard", { pendingCount });
  } catch (err) {
    res.render("admin/dashboard", { pendingCount: 0 });
  }
};

exports.loadUserManagement = (req, res) => {
  // Redirect to the unified /admin/users handler which supports pagination & filters
  const qs = new URLSearchParams(req.query).toString();
  return res.redirect("/admin/users" + (qs ? "?" + qs : ""));
};

exports.logout = (req, res) => {
  delete req.session.admin;

  req.session.save((err) => {
    if (err) {
      return res.redirect("/admin/dashboard");
    }

    return res.redirect("/admin/login");
  });
};

exports.loadForgotPassword = async (req, res) => {
  try {
    res.render("admin/forgot-password");
  } catch (error) {
    console.log(error);
    res.redirect("/admin/login");
  }
};

exports.forgotPassword = async (req, res) => {
  try {
    console.log("Forgot Password Controller");
    console.log(req.body);

    const result = await adminService.forgotPassword(
      req.body.email,
      req.session,
    );

    console.log(result);

    if (!result.success) {
      return res.render("admin/forgot-password", { error: result.message });
    }

    return res.redirect("/admin/verify-otp");
  } catch (error) {
    console.log(error);
    return res.render("admin/forgot-password", {
      error: "Something went wrong.",
    });
  }
};

exports.loadVerifyOtp = async (req, res) => {
  try {
    // res.render("admin/verify-otp");
    res.render("admin/verify-otp", {
      error: null,
    });
  } catch (error) {
    console.log(error);
    res.redirect("admin/forgot-password");
  }
};

exports.verifyOtp = async (req, res) => {
  try {
    const otp =
      req.body.otp1 +
      req.body.otp2 +
      req.body.otp3 +
      req.body.otp4 +
      req.body.otp5 +
      req.body.otp6;

    // const result = await adminService.verifyOtp(req.body.otp, req.session);
    console.log(req.body);
    const result = await adminService.verifyOtp(otp, req.session);

    if (!result.success) {
      return res.render("admin/verify-otp", { error: result.message });
      console.log(error);
    }
    return res.redirect("/admin/reset-password");
  } catch (error) {
    console.log("OTP Verification Error:", error);
    return res.render("admin/verify-otp", {
      error: "Something went wrong.",
    });
  }
};

exports.loadResetPassword = async (req, res) => {
  try {
    console.log("Session:", req.session);
    console.log("adminOtpVerified:", req.session.adminOtpVerified);
    console.log("adminEmail:", req.session.adminEmail);
    // res.render("admin/reset-password");
    if (!req.session.adminOtpVerified) {
      return res.redirect("/admin/forgot-password");
    }

    res.render("admin/reset-password", {
      error: null,
      success: null,
    });
  } catch (error) {
    console.log(error);
    res.redirect("/admin/login");
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { password, confirmPassword } = req.body;

    const result = await adminService.resetPassword(
      {
        password,
        confirmPassword,
      },

      req.session,
    );

    if (!result.success) {
      return res.render("admin/reset-password", {
        error: result.message,
        success: null,
      });
    }

    req.session.adminOtp = null;
    req.session.adminOtpVerified = null;
    req.session.adminEmail = null;
    req.session.success =
      "Password reset successfully. Please login with your new password.";

    return res.redirect("/admin/login");

    // return res.redirect("/admin/login");
  } catch (error) {
    console.log(error);

    return res.render("admin/reset-password", {
      error: "Something went wrong.",
      success: null,
    });
  }
};

exports.loadUsers = async (req, res) => {
  try {
    const toast = req.session.toast || null;
    req.session.toast = null;

    const result = await adminService.getUsers(req.query);

    if (!result.success) {
      return res.render("admin/user-management", {
        users: [],
        pagination: null,
        stats: {
          totalUsers: 0,
          activeUsers: 0,
          blockedUsers: 0,
          newUsersThisMonth: 0,
        },
        filters: { search: "", status: "all", sort: "newest" },
        pendingCount: 0,
        error: result.message,
        toast,
      });
    }

    const pendingCount = await Theater.countDocuments({
      status: "pending",
      isDeleted: { $ne: true },
    });
    return res.render("admin/user-management", {
      users: result.users,
      pagination: result.pagination,
      stats: result.stats,
      filters: result.filters,
      pendingCount,
      error: null,
      toast,
    });
  } catch (error) {
    console.log(error);

    return res.render("admin/user-management", {
      users: [],
      pagination: null,
      stats: {
        totalUsers: 0,
        activeUsers: 0,
        blockedUsers: 0,
        newUsersThisMonth: 0,
      },
      filters: { search: "", status: "all", sort: "newest" },
      pendingCount: 0,
      error: "Something went wrong.",
      toast: null,
    });
  }
};

exports.toggleBlockUser = async (req, res) => {
  try {
    const result = await adminService.toggleBlockUser(req.params.id);

    const isAjax = req.xhr || (req.headers.accept && req.headers.accept.includes("application/json")) || req.is("json");
    if (isAjax) {
      if (!result.success) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json(result);
      }
      return res.status(HTTP_STATUS.OK).json(result);
    }

    req.session.toast = {
      message: result.message,
      type: result.success ? "success" : "error",
    };
    return res.redirect(req.get("Referrer") || "/admin/users");
  } catch (err) {
    const isAjax = req.xhr || (req.headers.accept && req.headers.accept.includes("application/json")) || req.is("json");
    if (isAjax) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: err.message || MESSAGES.AUTH.UPDATE_BLOCK_STATUS_FAILED,
      });
    }

    req.session.toast = {
      message: err.message || MESSAGES.AUTH.UPDATE_BLOCK_STATUS_FAILED,
      type: "error",
    };
    return res.redirect(req.get("Referrer") || "/admin/users");
  }
};

exports.loadManagers = async (req, res) => {
  try {
    const toast = req.session.toast || null;
    req.session.toast = null;

    const result = await adminService.getManagers(req.query);

    if (!result.success) {
      return res.render("admin/manager-management", {
        managers: [],
        pagination: null,
        stats: {
          totalManagers: 0,
          activeManagers: 0,
          pendingManagers: 0,
          blockedManagers: 0,
        },
        filters: { search: "", status: "all", sort: "newest" },
        pendingCount: 0,
        error: result.message,
        toast,
      });
    }

    const pendingCount = await Theater.countDocuments({
      status: "pending",
      isDeleted: { $ne: true },
    });
    return res.render("admin/manager-management", {
      managers: result.managers,
      pagination: result.pagination,
      stats: result.stats,
      filters: result.filters,
      pendingCount,
      error: null,
      toast,
    });
  } catch (error) {
    console.log(error);

    return res.render("admin/manager-management", {
      managers: [],
      pagination: null,
      stats: {
        totalManagers: 0,
        activeManagers: 0,
        pendingManagers: 0,
        blockedManagers: 0,
      },
      filters: { search: "", status: "all", sort: "newest" },
      pendingCount: 0,
      error: "Something went wrong.",
      toast: null,
    });
  }
};

exports.blockManager = async (req, res) => {
  try {
    const result = await adminService.blockManager(req.params.id);
    const isAjax = req.xhr || (req.headers.accept && req.headers.accept.includes("application/json")) || req.is("json");
    if (isAjax) {
      if (!result.success) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json(result);
      }
      return res.status(HTTP_STATUS.OK).json(result);
    }

    req.session.toast = {
      message: result.message,
      type: result.success ? "success" : "error",
    };
    return res.redirect(req.get("Referrer") || "/admin/managers");
  } catch (err) {
    const isAjax = req.xhr || (req.headers.accept && req.headers.accept.includes("application/json")) || req.is("json");
    if (isAjax) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: err.message || MESSAGES.AUTH.BLOCK_MANAGER_FAILED,
      });
    }

    req.session.toast = {
      message: err.message || MESSAGES.AUTH.BLOCK_MANAGER_FAILED,
      type: "error",
    };
    return res.redirect(req.get("Referrer") || "/admin/managers");
  }
};

exports.unblockManager = async (req, res) => {
  try {
    const result = await adminService.unblockManager(req.params.id);
    const isAjax = req.xhr || (req.headers.accept && req.headers.accept.includes("application/json")) || req.is("json");
    if (isAjax) {
      if (!result.success) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json(result);
      }
      return res.status(HTTP_STATUS.OK).json(result);
    }

    req.session.toast = {
      message: result.message,
      type: result.success ? "success" : "error",
    };
    return res.redirect(req.get("Referrer") || "/admin/managers");
  } catch (err) {
    const isAjax = req.xhr || (req.headers.accept && req.headers.accept.includes("application/json")) || req.is("json");
    if (isAjax) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: err.message || MESSAGES.AUTH.UNBLOCK_MANAGER_FAILED,
      });
    }

    req.session.toast = {
      message: err.message || MESSAGES.AUTH.UNBLOCK_MANAGER_FAILED,
      type: "error",
    };
    return res.redirect(req.get("Referrer") || "/admin/managers");
  }
};

exports.toggleBlockManager = async (req, res) => {
  try {
    const result = await adminService.toggleBlockManager(req.params.id);
    const isAjax = req.xhr || (req.headers.accept && req.headers.accept.includes("application/json")) || req.is("json");
    if (isAjax) {
      if (!result.success) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json(result);
      }
      return res.status(HTTP_STATUS.OK).json(result);
    }

    req.session.toast = {
      message: result.message,
      type: result.success ? "success" : "error",
    };
    return res.redirect(req.get("Referrer") || "/admin/managers");
  } catch (err) {
    const isAjax = req.xhr || (req.headers.accept && req.headers.accept.includes("application/json")) || req.is("json");
    if (isAjax) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: err.message || MESSAGES.AUTH.TOGGLE_BLOCK_FAILED,
      });
    }

    req.session.toast = {
      message: err.message || MESSAGES.AUTH.TOGGLE_BLOCK_FAILED,
      type: "error",
    };
    return res.redirect(req.get("Referrer") || "/admin/managers");
  }
};

// ─── Theater Approval Management ─────────────────────────────────────────────

exports.loadTheaters = async (req, res) => {
  try {
    const {
      status = "all",
      manager = "",
      managerId = "",
      search = "",
      page = 1,
      limit = 8,
    } = req.query;

    const selectedManager = manager || managerId || "";
    const validStatuses = new Set(["all", "pending", "approved", "rejected"]);
    const activeStatus = validStatuses.has(status) ? status : "all";
    const pageSize = Math.min(50, Math.max(1, parseInt(limit, 10) || 8));

    const baseFilter = { isDeleted: { $ne: true } };
    if (selectedManager) {
      if (mongoose.Types.ObjectId.isValid(selectedManager)) {
        baseFilter.managerId = new mongoose.Types.ObjectId(selectedManager);
      } else {
        baseFilter.managerId = { $in: [] };
      }
    }
    if (search && String(search).trim()) {
      const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      baseFilter.$or = [{ name: rx }, { city: rx }, { address: rx }];
    }

    const filter = { ...baseFilter };
    if (activeStatus !== "all") filter.status = activeStatus;

    const [total, pendingCount, approvedCount, rejectedCount, managers] =
      await Promise.all([
        Theater.countDocuments(filter),
        Theater.countDocuments({ ...baseFilter, status: "pending" }),
        Theater.countDocuments({ ...baseFilter, status: "approved" }),
        Theater.countDocuments({ ...baseFilter, status: "rejected" }),
        Manager.find({}).select("name email").sort({ name: 1 }).lean(),
      ]);

    const totalPages = Math.ceil(total / pageSize) || 1;
    const currentPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));

    const theaters = await Theater.find(filter)
      .populate("managerId", "name email phone")
      .sort({ createdAt: -1, _id: -1 })
      .skip((currentPage - 1) * pageSize)
      .limit(pageSize)
      .lean();

    return res.render("admin/theater-management", {
      theaters,
      managers,
      pagination: {
        currentPage,
        totalPages,
        total,
        limit: pageSize,
        hasPrevPage: currentPage > 1,
        hasNextPage: currentPage < totalPages,
      },
      counts: {
        all: pendingCount + approvedCount + rejectedCount,
        pending: pendingCount,
        approved: approvedCount,
        rejected: rejectedCount,
      },
      pendingCount,
      filters: {
        status: activeStatus,
        manager: selectedManager,
        search: String(search || "").trim(),
        limit: pageSize,
      },
      error: null,
    });
  } catch (error) {
    console.error("loadTheaters error:", error);
    return res.render("admin/theater-management", {
      theaters: [],
      managers: [],
      pagination: { currentPage: 1, totalPages: 1, total: 0, limit: 8, hasPrevPage: false, hasNextPage: false },
      counts: { all: 0, pending: 0, approved: 0, rejected: 0 },
      pendingCount: 0,
      filters: { status: "all", manager: "", search: "", limit: 8 },
      error: MESSAGES.THEATER.FETCH_FAILED,
    });
  }
};

exports.getTheatersApi = async (req, res) => {
  try {
    const {
      status = "all",
      manager = "",
      managerId = "",
      search = "",
      page = 1,
      limit = 8,
    } = req.query;

    const selectedManager = manager || managerId || "";
    const validStatuses = new Set(["all", "pending", "approved", "rejected"]);
    const activeStatus = validStatuses.has(status) ? status : "all";
    const pageSize = Math.min(50, Math.max(1, parseInt(limit, 10) || 8));

    const filter = { isDeleted: { $ne: true } };
    if (activeStatus !== "all") filter.status = activeStatus;
    if (selectedManager) {
      if (mongoose.Types.ObjectId.isValid(selectedManager)) {
        filter.managerId = new mongoose.Types.ObjectId(selectedManager);
      } else {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid manager ID" });
      }
    }
    if (search && String(search).trim()) {
      const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ name: rx }, { city: rx }, { address: rx }];
    }

    const total = await Theater.countDocuments(filter);
    const totalPages = Math.ceil(total / pageSize) || 1;
    const currentPage = Math.max(1, Math.min(parseInt(page, 10) || 1, totalPages));

    const theaters = await Theater.find(filter)
      .populate("managerId", "name email phone")
      .sort({ createdAt: -1, _id: -1 })
      .skip((currentPage - 1) * pageSize)
      .limit(pageSize)
      .lean();

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      theaters,
      pagination: { currentPage, totalPages, total, limit: pageSize },
    });
  } catch (err) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: MESSAGES.THEATER.FETCH_FAILED,
    });
  }
};

exports.getTheaterManagersApi = async (req, res) => {
  try {
    const managers = await Manager.find({}).select("name email").sort({ name: 1 }).lean();
    return res.status(HTTP_STATUS.OK).json({ success: true, managers });
  } catch (err) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Failed to fetch managers",
    });
  }
};

exports.approveTheater = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: "Invalid theater ID" });
    }

    const theater = await Theater.findOneAndUpdate(
      { _id: req.params.id, status: "pending", isDeleted: { $ne: true } },
      {
        $set: {
          status: "approved",
          rejectionReason: "",
          approvedAt: new Date(),
          approvalNotificationPending: true,
        },
      },
      { returnDocument: "after" }
    );

    if (!theater) {
      const existing = await Theater.findOne({ _id: req.params.id, isDeleted: { $ne: true } })
        .select("status")
        .lean();
      if (!existing) {
        return res
          .status(HTTP_STATUS.NOT_FOUND)
          .json({ success: false, message: MESSAGES.THEATER.NOT_FOUND });
      }
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: `Only pending theaters can be approved (current status: '${existing.status}').`,
      });
    }

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: MESSAGES.THEATER.APPROVAL_SUCCESS,
      theater,
    });
  } catch (err) {
    console.error("approveTheater error:", err);
    return res
      .status(HTTP_STATUS.INTERNAL_SERVER_ERROR)
      .json({ success: false, message: MESSAGES.COMMON.SERVER_ERROR });
  }
};

exports.blockTheater = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: "Invalid theater ID" });
    }

    const reason = String(req.body?.reason || "").trim().slice(0, 300);
    const adminId = req.session?.admin?.id || req.session?.admin?._id || null;
    const now = new Date();

    const theater = await Theater.findOneAndUpdate(
      {
        _id: req.params.id,
        status: "approved",
        isActive: { $ne: false },
        isDeleted: { $ne: true },
      },
      {
        $set: {
          isActive: false,
          blockReason: reason,
          blockedAt: now,
          blockedBy: adminId,
        },
      },
      { returnDocument: "after" }
    );

    if (!theater) {
      const existing = await Theater.findOne({ _id: req.params.id, isDeleted: { $ne: true } })
        .select("status isActive")
        .lean();
      if (!existing) {
        return res
          .status(HTTP_STATUS.NOT_FOUND)
          .json({ success: false, message: MESSAGES.THEATER.NOT_FOUND });
      }
      if (existing.status !== "approved") {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: `Only approved theaters can be blocked (current status: '${existing.status}').`,
        });
      }
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Theater is already blocked.",
      });
    }

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Theater has been blocked successfully.",
      theater,
    });
  } catch (err) {
    console.error("blockTheater error:", err);
    return res
      .status(HTTP_STATUS.INTERNAL_SERVER_ERROR)
      .json({ success: false, message: MESSAGES.COMMON.SERVER_ERROR });
  }
};

exports.unblockTheater = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: "Invalid theater ID" });
    }

    const theater = await Theater.findOneAndUpdate(
      {
        _id: req.params.id,
        status: "approved",
        isActive: false,
        isDeleted: { $ne: true },
      },
      {
        $set: {
          isActive: true,
          unblockedAt: new Date(),
        },
      },
      { returnDocument: "after" }
    );

    if (!theater) {
      const existing = await Theater.findOne({ _id: req.params.id, isDeleted: { $ne: true } })
        .select("status isActive")
        .lean();
      if (!existing) {
        return res
          .status(HTTP_STATUS.NOT_FOUND)
          .json({ success: false, message: MESSAGES.THEATER.NOT_FOUND });
      }
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only blocked theaters can be unblocked.",
      });
    }

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Theater has been unblocked and restored to active status.",
      theater,
    });
  } catch (err) {
    console.error("unblockTheater error:", err);
    return res
      .status(HTTP_STATUS.INTERNAL_SERVER_ERROR)
      .json({ success: false, message: MESSAGES.COMMON.SERVER_ERROR });
  }
};

exports.rejectTheater = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: "Invalid theater ID" });
    }

    const { reason } = req.body;

    if (!reason || !reason.trim()) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: MESSAGES.THEATER.REJECTION_REASON_REQUIRED });
    }

    const theater = await Theater.findOneAndUpdate(
      { _id: req.params.id, status: "pending", isDeleted: { $ne: true } },
      {
        $set: {
          status: "rejected",
          rejectionReason: reason.trim(),
          rejectedAt: new Date(),
        },
      },
      { returnDocument: "after" }
    );

    if (!theater) {
      const existing = await Theater.findOne({ _id: req.params.id, isDeleted: { $ne: true } })
        .select("status")
        .lean();
      if (!existing) {
        return res
          .status(HTTP_STATUS.NOT_FOUND)
          .json({ success: false, message: MESSAGES.THEATER.NOT_FOUND });
      }
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: `Only pending theaters can be rejected (current status: '${existing.status}').`,
      });
    }

    return res.status(HTTP_STATUS.OK).json({ success: true, message: MESSAGES.THEATER.REJECTION_SUCCESS, theater });
  } catch (err) {
    console.error("rejectTheater error:", err);
    return res
      .status(HTTP_STATUS.INTERNAL_SERVER_ERROR)
      .json({ success: false, message: MESSAGES.COMMON.SERVER_ERROR });
  }
};

/**
 * API: GET /admin/theaters/:id/details
 * Returns full theater details (with manager) for the admin approval modal.
 * Protected by adminAuth.isAdminLogin middleware in the route.
 */
exports.getTheaterDetails = async (req, res) => {
  try {
    const theater = await Theater.findById(req.params.id)
      .populate('managerId', 'name email phone profileImage');

    if (!theater) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: MESSAGES.THEATER.NOT_FOUND });
    }

    // Build browser-accessible URLs for uploaded files.
    // Files are stored as plain filenames in src/public/uploads/
    // and served by Express static at /uploads/<filename>.
    const bannerUrl  = theater.banner  ? `/uploads/${theater.banner}`  : null;
    const licenseUrl = theater.license ? `/uploads/${theater.license}` : null;

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      theater: {
        _id:             theater._id,
        name:            theater.name,
        address:         theater.address,
        city:            theater.city,
        district:        theater.district,
        state:           theater.state,
        country:         theater.country,
        pincode:         theater.pincode,
        location:        theater.location,
        phone:           theater.phone,
        email:           theater.email,
        facilities:      theater.facilities || [],
        status:          theater.status,
        isActive:        theater.isActive !== false,
        blockReason:     theater.blockReason || '',
        blockedAt:       theater.blockedAt || null,
        unblockedAt:     theater.unblockedAt || null,
        rejectionReason: theater.rejectionReason,
        rejectedAt:      theater.rejectedAt,
        resubmittedAt:   theater.resubmittedAt,
        approvedAt:      theater.approvedAt,
        bannerUrl,
        licenseUrl,
        licenseIsImage:  theater.license ? /\.(jpe?g|png|webp|gif)$/i.test(theater.license) : false,
        manager:         theater.managerId
          ? {
              name:   theater.managerId.name  || 'N/A',
              email:  theater.managerId.email || 'N/A',
              phone:  theater.managerId.phone || 'N/A',
            }
          : null,
        createdAt: theater.createdAt,
        updatedAt: theater.updatedAt,
      }
    });
  } catch (err) {
    console.error('getTheaterDetails error:', err);
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ success: false, message: MESSAGES.THEATER.DETAILS_FAILED });
  }
};

/**
 * Load Add Movie page in Admin Dashboard
 */
exports.loadAddMovie = async (req, res) => {
  try {
    const pendingCount = await Theater.countDocuments({
      status: "pending",
      isDeleted: { $ne: true },
    });

    const totalMovies = await Movie.countDocuments({ isActive: true });

    return res.render("admin/add-movie", {
      pendingCount,
      totalMovies,
      admin: req.session.admin || null,
      editMovie: null,
      error: null,
    });
  } catch (error) {
    console.error("loadAddMovie error:", error);
    return res.render("admin/add-movie", {
      pendingCount: 0,
      totalMovies: 0,
      admin: req.session.admin || null,
      editMovie: null,
      error: MESSAGES.MOVIE.LOAD_ADD_FAILED,
    });
  }
};

exports.loadMovieManagement = async (req, res) => {
  try {
    const pendingCount = await Theater.countDocuments({
      status: "pending",
      isDeleted: { $ne: true },
    });

    return res.render("admin/movie-management", {
      pendingCount,
      admin: req.session.admin || null,
      error: null,
    });
  } catch (error) {
    console.error("loadMovieManagement error:", error);
    return res.render("admin/movie-management", {
      pendingCount: 0,
      admin: req.session.admin || null,
      error: MESSAGES.MOVIE.LOAD_MANAGEMENT_FAILED,
    });
  }
};

exports.getAdminMovies = async (req, res) => {
  try {
    const movies = await Movie.find({})
      .sort({ createdAt: -1 })
      .select(
        "_id title poster backdrop rating genres releaseDate runtime language certification country director cast productionCompanies trailerUrl isActive isFeatured isTrending tmdbId overview source createdAt",
      );

    return res.status(HTTP_STATUS.OK).json({ success: true, movies });
  } catch (error) {
    console.error("getAdminMovies error:", error);
    return res
      .status(HTTP_STATUS.INTERNAL_SERVER_ERROR)
      .json({ success: false, message: MESSAGES.COMMON.SERVER_ERROR });
  }
};

/**
 * API: DELETE /api/admin/movies/:id
 * Soft deletes a movie — sets isActive = false
 */
exports.deleteAdminMovie = async (req, res) => {
  try {
    const result = await movieLifecycleService.removeMovie(req.params.id);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      movie: result.movie,
    });
  } catch (error) {
    console.error("deleteAdminMovie error:", error);
    return res
      .status(error.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR)
      .json({
        success: false,
        message: error.message || MESSAGES.COMMON.SERVER_ERROR,
      });
  }
};

/**
 * API: PATCH /api/admin/movies/:id/restore
 * Restores a soft-removed movie — sets isActive = true
 */
exports.restoreAdminMovie = async (req, res) => {
  try {
    const result = await movieLifecycleService.restoreMovie(req.params.id);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      movie: result.movie,
    });
  } catch (error) {
    console.error("restoreAdminMovie error:", error);
    return res
      .status(error.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR)
      .json({
        success: false,
        message: error.message || MESSAGES.COMMON.SERVER_ERROR,
      });
  }
};

/**
 * API: DELETE /api/admin/movies/:id/permanent
 * Permanently deletes a movie only if no shows, bookings, or offers depend on it.
 */
exports.permanentlyDeleteAdminMovie = async (req, res) => {
  try {
    const result = await movieLifecycleService.permanentlyDeleteMovie(req.params.id);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    console.error("permanentlyDeleteAdminMovie error:", error);
    return res
      .status(error.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR)
      .json({
        success: false,
        message: error.message || MESSAGES.COMMON.SERVER_ERROR,
        dependencies: error.dependencies || null,
      });
  }
};

exports.addMovie = async (req, res) => {
  try {
    const {
      title,
      overview,
      poster,
      backdrop,
      releaseDate,
      tmdbId,
      rating,
      genres,
      runtime,
    } = req.body;

    if (!title || !tmdbId) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: MESSAGES.MOVIE.TITLE_TMDB_REQUIRED,
      });
    }

    const parsedTmdbId = Number(tmdbId);
    if (isNaN(parsedTmdbId)) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: MESSAGES.MOVIE.INVALID_TMDB_ID,
      });
    }

    // Check duplicate (active or removed)
    const existing = await Movie.findOne({ tmdbId: parsedTmdbId });
    if (existing) {
      if (existing.isActive === false) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "This movie was previously removed from the catalog. Please restore it instead of creating a duplicate.",
          isDuplicate: true,
          isRemoved: true,
          dbMovieId: existing._id,
          movie: existing,
        });
      }
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: MESSAGES.MOVIE.ALREADY_EXISTS,
        isDuplicate: true,
        isRemoved: false,
        dbMovieId: existing._id,
        movie: existing,
      });
    }

    const newMovie = new Movie({
      title: title.trim(),
      overview: overview || "",
      poster: poster || "",
      backdrop: backdrop || "",
      releaseDate: releaseDate ? new Date(releaseDate) : null,
      tmdbId: parsedTmdbId,
      rating: typeof rating === "number" ? rating : parseFloat(rating) || 0,
      genres: Array.isArray(genres)
        ? genres
        : typeof genres === "string" && genres.length
          ? genres.split(",").map((g) => g.trim())
          : [],
      runtime: Number(runtime) || 0,
      isActive: true,
    });

    await newMovie.save();

    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: MESSAGES.MOVIE.ADDED_SUCCESS,
      movie: newMovie,
    });
  } catch (error) {
    console.error("addMovie error:", error);

    // Handle Mongo duplicate key error if race condition occurs
    if (error.code === 11000) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: MESSAGES.MOVIE.ALREADY_EXISTS,
        isDuplicate: true,
      });
    }

    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: MESSAGES.MOVIE.ADD_SERVER_ERROR,
    });
  }
};

/**
 * Helper to remove uploaded files on validation failure
 */
function cleanupMovieFiles(files) {
  if (!files) return;
  const allFiles = [
    ...(Array.isArray(files.poster) ? files.poster : []),
    ...(Array.isArray(files.backdrop) ? files.backdrop : []),
  ];
  allFiles.forEach((f) => {
    if (f && f.path && fs.existsSync(f.path)) {
      fs.unlink(f.path, (err) => {
        if (err) console.error("Failed to remove temp upload:", f.path, err.message);
      });
    }
  });
}

/**
 * Helper to parse string list / array / JSON array inputs cleanly
 */
function parseStringList(input) {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((v) => String(v).trim()).filter(Boolean);
        }
      } catch (_) {}
    }
    return trimmed.split(",").map((v) => v.trim()).filter(Boolean);
  }
  return [];
}

/**
 * POST /admin/movies/manual
 * Manually create a new movie in the same `movies` collection with source: "manual".
 */
exports.addManualMovie = async (req, res) => {
  try {
    const {
      title,
      overview,
      releaseDate,
      runtime,
      language,
      certification,
      country,
      director,
      genres,
      cast,
      productionCompanies,
      trailerUrl,
      isActive,
      isFeatured,
      isTrending,
    } = req.body;

    const posterFile = req.files && Array.isArray(req.files.poster) ? req.files.poster[0] : null;
    const backdropFile = req.files && Array.isArray(req.files.backdrop) ? req.files.backdrop[0] : null;

    const errors = [];

    const cleanTitle = typeof title === "string" ? title.trim() : "";
    const cleanOverview = typeof overview === "string" ? overview.trim() : "";
    const cleanLanguage = typeof language === "string" ? language.trim() : "";
    const cleanCertification = typeof certification === "string" ? certification.trim() : "";
    const cleanCountry = typeof country === "string" ? country.trim() : "";
    const cleanDirector = typeof director === "string" ? director.trim() : "";
    const cleanTrailerUrl = typeof trailerUrl === "string" ? trailerUrl.trim() : "";

    if (!cleanTitle) {
      errors.push({ field: "title", message: "Movie title is required." });
    }
    if (!cleanOverview) {
      errors.push({ field: "overview", message: "Movie overview is required." });
    }

    let parsedReleaseDate = null;
    if (!releaseDate) {
      errors.push({ field: "releaseDate", message: "Release date is required." });
    } else {
      parsedReleaseDate = new Date(releaseDate);
      if (isNaN(parsedReleaseDate.getTime())) {
        errors.push({ field: "releaseDate", message: "Please provide a valid release date." });
      }
    }

    const parsedRuntime = Number(runtime);
    if (!runtime || isNaN(parsedRuntime) || parsedRuntime <= 0) {
      errors.push({ field: "runtime", message: "Runtime must be a positive number in minutes." });
    }

    if (!cleanLanguage) {
      errors.push({ field: "language", message: "Language is required." });
    }

    if (!posterFile) {
      errors.push({ field: "poster", message: "Movie poster image is required." });
    }

    if (cleanTrailerUrl) {
      try {
        const urlObj = new URL(cleanTrailerUrl);
        if (!["http:", "https:"].includes(urlObj.protocol)) {
          errors.push({ field: "trailerUrl", message: "Trailer URL must start with http:// or https://." });
        }
      } catch (_) {
        errors.push({ field: "trailerUrl", message: "Please enter a valid trailer URL." });
      }
    }

    if (errors.length > 0) {
      cleanupMovieFiles(req.files);
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: errors[0].message,
        errors,
      });
    }

    const posterPath = `/uploads/movies/${posterFile.filename}`;
    const backdropPath = backdropFile ? `/uploads/movies/${backdropFile.filename}` : "";

    const parsedGenres = parseStringList(genres);
    const parsedCast = parseStringList(cast);
    const parsedProductionCompanies = parseStringList(productionCompanies);

    const boolActive = isActive === "true" || isActive === true || isActive === "on";
    const boolFeatured = isFeatured === "true" || isFeatured === true || isFeatured === "on";
    const boolTrending = isTrending === "true" || isTrending === true || isTrending === "on";

    const newMovie = new Movie({
      title: cleanTitle,
      overview: cleanOverview,
      poster: posterPath,
      backdrop: backdropPath,
      releaseDate: parsedReleaseDate,
      tmdbId: null,
      source: "manual",
      rating: 0,
      genres: parsedGenres,
      runtime: Math.round(parsedRuntime),
      language: cleanLanguage,
      director: cleanDirector,
      cast: parsedCast,
      certification: cleanCertification,
      country: cleanCountry,
      productionCompanies: parsedProductionCompanies,
      trailerUrl: cleanTrailerUrl,
      isActive: boolActive,
      isFeatured: boolFeatured,
      isTrending: boolTrending,
    });

    await newMovie.save();

    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: "Movie added manually successfully.",
      movie: newMovie,
      redirectUrl: "/admin/movies/manage",
    });
  } catch (error) {
    console.error("addManualMovie error:", error);
    cleanupMovieFiles(req.files);

    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || MESSAGES.MOVIE.ADD_SERVER_ERROR || "Failed to save movie.",
    });
  }
};

/**
 * GET /admin/movies/:id/edit
 * Load manual movie edit form prepopulated with existing movie data.
 * Strictly blocks editing TMDB-imported movies.
 */
exports.loadEditManualMovie = async (req, res) => {
  try {
    const movie = await movieLifecycleService.getMovieById(req.params.id);

    if (movie.source !== "manual") {
      return res.redirect(
        "/admin/movies/manage?error=" +
          encodeURIComponent("TMDB-imported movies cannot be edited manually.")
      );
    }

    const [pendingCount, totalMovies] = await Promise.all([
      Theater.countDocuments({ status: "pending", isDeleted: { $ne: true } }),
      Movie.countDocuments({ isActive: true }),
    ]);

    return res.render("admin/add-movie", {
      pendingCount,
      totalMovies,
      admin: req.session.admin || null,
      editMovie: movie,
      error: null,
    });
  } catch (error) {
    console.error("loadEditManualMovie error:", error.message);
    return res.redirect(
      "/admin/movies/manage?error=" + encodeURIComponent(error.message || "Movie not found.")
    );
  }
};

/**
 * POST /admin/movies/:id/edit
 * Update an existing manually created movie.
 */
exports.updateManualMovie = async (req, res) => {
  try {
    const result = await movieLifecycleService.updateManualMovie(
      req.params.id,
      req.body,
      req.files
    );

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: result.message,
      movie: result.movie,
      redirectUrl: "/admin/movies/manage",
    });
  } catch (error) {
    console.error("updateManualMovie error:", error.message);
    return res.status(error.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || "Failed to update movie.",
      errors: error.errors || null,
    });
  }
};
