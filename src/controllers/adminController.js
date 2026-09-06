const adminService = require("../services/adminServices");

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
    console.log(result);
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
            return res.render("admin/login", { error: "Session error", success: null });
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

exports.loadDashboard = (req, res) => {
  res.render("admin/dashboard");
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
        error: result.message,
      });
    }

    return res.render("admin/user-management", {
      users: result.users,
      pagination: result.pagination,
      stats: result.stats,
      filters: result.filters,
      error: null,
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
      error: "Something went wrong.",
    });
  }
};

// exports.toggleBlockUser = async (req, res) => {
//   try {
//     const userId = req.params.id;

//     const result = await adminService.toggleBlockUser(userId);

//     if (!result.success) {
//       return res.status(400).json({
//         success: false,
//         message: result.message,
//       });
//     }

//     return res.json({
//       success: true,
//       message: result.message,
//       isBlocked: result.isBlocked,
//     });
//   } catch (error) {
//     console.log(error);

//     return res.status(500).json({
//       success: false,
//       message: "Internal Server Error",
//     });
//   }
// };

exports.toggleBlockUser = async (req, res) => {
  try {
    const result = await adminService.toggleBlockUser(req.params.id);

    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      success: false,
      message: err.message,
    });
  }
};

exports.loadManagers = async (req, res) => {
  try {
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
        error: result.message,
      });
    }

    return res.render("admin/manager-management", {
      managers: result.managers,
      pagination: result.pagination,
      stats: result.stats,
      filters: result.filters,
      error: null,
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
      error: "Something went wrong.",
    });
  }
};

exports.toggleBlockManager = async (req, res) => {
  try {
    const result = await adminService.toggleBlockManager(req.params.id);
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      success: false,
      message: err.message,
    });
  }
};
