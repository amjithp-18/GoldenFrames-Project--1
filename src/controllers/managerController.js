const managerService = require("../services/managerServices");
const Theater = require("../models/theater");

exports.loadRegister = (req, res) => {
  res.render("manager/register", {
    error: null,
    success: null,
  });
};

exports.register = async (req, res) => {
  try {
    const result = await managerService.register(req.body, req.session);

    if (!result.success) {
      return res.render("manager/register", {
        error: result.message,
        success: null,
      });
    }

    return res.redirect("/manager/verify-otp");
  } catch (error) {
    console.log(error);

    return res.render("manager/register", {
      error: "Something went wrong.",
      success: null,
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
  res.render("manager/login", {
    error: null,
    success: null,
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

// exports.googleCallback = async (req, res) => {

//     req.session.managerId = req.user._id;

//     req.session.manager = {
//         id: req.user._id,
//         name: req.user.name,
//         email: req.user.email
//     };

//     return res.redirect("/manager/dashboard");

// };

exports.googleCallback = (req, res) => {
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
    res.status(500).render("error");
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
    return res.status(200).json(result);
  } catch (error) {
    console.log(error);
    return res.status(400).json({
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
      return res.status(200).json(result);
    });
  } catch (err) {
    return res.status(400).json({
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
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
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
      return res.status(200).json(result);
    });
  } catch (err) {
    return res.status(400).json({
      success: false,
      message: err.message,
    });
  }
};

exports.loadTheaters = async (req, res) => {
  try {
    const theaters = await Theater.find({
      managerId: req.session.manager.id,
    });

    const totalTheaters = theaters.length;
    const totalScreens = theaters.reduce((sum, t) => sum + (Number(t.screens) || 0), 0);

    res.render("manager/theaters", {
      theaters,
      totalTheaters,
      totalScreens,
    });
  } catch (error) {
    console.error(error);
    res.render("manager/theaters", {
      theaters: [],
      totalTheaters: 0,
      totalScreens: 0,
      error: "Failed to load theaters",
    });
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
      address
    } = req.body;

    const facilities = req.body.facilities ? (Array.isArray(req.body.facilities) ? req.body.facilities : [req.body.facilities]) : [];

    // Validate required fields
    if (!name || !email || !phone || !pincode || !state || !city || !address) {
      return res.status(400).json({ success: false, message: "All fields required" });
    }

    if (!req.files || !req.files.banner || !req.files.license) {
      return res.status(400).json({ success: false, message: "Files required" });
    }

    const newTheater = await Theater.create({
      managerId: req.session.manager.id,
      name,
      email,
      phone,
      pincode,
      state,
      city,
      address,
      facilities,
      banner: req.files.banner[0].filename,
      license: req.files.license[0].filename,
      status: "pending",
      screens: 0
    });

    res.json({ success: true, theater: newTheater });

  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
};
