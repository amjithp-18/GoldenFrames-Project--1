const authService = require("../services/authServices");
const emailService = require("../services/emailServices");
const bcrypt = require("bcrypt");

// exports.getHome = (req, res) => {

//     res.render("user/home");

// };
exports.loadHome = (req, res) => {
  res.render("user/home");
};

exports.getRegister = (req, res) => {
  res.render("user/register");
};

exports.registerUser = async (req, res) => {
  try {
    const result = await authService.register(req.body);

    console.log(result);

    if (!result.success) {
      return res.render("user/register", {
        error: result.message,
      });
    }

    req.session.otp = result.otp;
    req.session.userData = result.userData;

    console.log(req.session);

    return res.redirect("/verify-otp");
  } catch (error) {
    console.error("Register controller error:", error);

    return res.render("user/register", {
      error: "Something went wrong. Please try again.",
    });
  }
};

exports.loadLogin = (req, res) => {
  res.render("user/login");
};

exports.getOtpVerify = (req, res) => {
  res.render("user/otp-verify", {
    maskedEmail: "am****@gmail.com",
    maskedPhone: "+91 ******4321",
  });
};

// exports.loginUser = async (req, res) => {
//   const result = await authService.login(req.body);

//   if (result.success) {
//     req.session.user = result.user;
//     return res.redirect("/home");
//   }

//   return res.render("user/login", {
//     error: result.message,
//   });
// };

exports.loginUser = async (req, res) => {
  const result = await authService.login(req.body);

  if (result.success) {
    // Preserve other sessions
    const tempAdmin = req.session.admin;
    const tempManager = req.session.manager;

    req.session.regenerate((err) => {
      if (err) console.log("Session regeneration error:", err);
      
      if (tempAdmin) req.session.admin = tempAdmin;
      if (tempManager) req.session.manager = tempManager;

      req.session.user = {
        id: result.user._id,
        name: result.user.name,
        email: result.user.email,
        profileImage: result.user.profileImage || "",
      };

      console.log(req.session); // should close
      req.session.save((err) => {
        if (err) {
          console.log(err);
          return res.redirect("/login");
        }
        return res.redirect("/");
      });
    });

    return;
  }

  return res.render("user/login", {
    error: result.message,
  });
};

exports.getOtpVerify = (req, res) => {
  if (!req.session.userData || !req.session.otp) {
    return res.redirect("user/register");
  }

  res.render("user/otp-verify");
};

const User = require("../models/user");
const { find } = require("../models/manager");
const user = require("../models/user");

exports.verifyOtp = async (req, res) => {
  try {
    const enteredOtp = [
      req.body.otp1,
      req.body.otp2,
      req.body.otp3,
      req.body.otp4,
      req.body.otp5,
      req.body.otp6,
    ].join("");

    console.log("Entered OTP:", enteredOtp);
    console.log("Session OTP:", req.session.otp);

    if (enteredOtp !== String(req.session.otp)) {
      return res.render("user/otp-verify", {
        error: "Invalid OTP",
      });
    }

    const userData = req.session.userData;

    console.log("UserData:", userData);

    const newUser = new User({
      name: userData.name,
      email: userData.email,
      password: userData.password,
    });

    console.log("New User:", newUser);

    await newUser.save();

    delete req.session.userData;
    delete req.session.otp;
    delete req.session.otpExpiry;

    return res.redirect("/login");
  } catch (error) {
    console.log(error);
    console.error(error.stack);
    return res.render("user/otp-verify", {
      error: "Something went wrong",
    });
  }
};

exports.loadForgotPassword = (req, res) => {
  res.render("user/forgot-password");
};

exports.forgotPassword = async (req, res) => {
  try {
    const result = await authService.forgotPassword(req.body.email);

    console.log(req.body);
    console.log(req.body.email);

    if (!result.success) {
      return res.render("user/forgot-password", {
        error: result.message,
      });
    }

    // Store OTP in session
    req.session.resetOtp = result.otp;
    req.session.resetEmail = result.email;

    // OTP valid for 5 minutes
    req.session.resetOtpExpiry = Date.now() + 5 * 60 * 1000;

    // Resend allowed after 60 seconds
    req.session.resetOtpResendAt = Date.now() + 60 * 1000;

    console.log("Reset Session:", req.session);

    return res.redirect("/verify-reset-otp");
  } catch (error) {
    console.log(error);

    return res.render("user/forgot-password", {
      error: "Something went wrong",
    });
  }
};

exports.loadResetOtp = (req, res) => {
  if (!req.session.resetOtp) {
    return res.redirect("/forgot-password");
  }

  const email = req.session.resetEmail;

  const maskedEmail =
    email.substring(0, 2) + "****" + email.substring(email.indexOf("@"));

  let remainingTime = 0;

  if (req.session.resetOtpResendAt) {
    remainingTime = Math.max(
      0,
      Math.floor((req.session.resetOtpResendAt - Date.now()) / 1000),
    );
  }

  res.render("user/reset-otp", {
    maskedEmail,
    remainingTime,
  });
};

exports.verifyResetOtp = async (req, res) => {
  // Helper to build the variables reset-otp.ejs always needs
  const buildResetOtpLocals = (req) => {
    const email = req.session.resetEmail || "";
    const maskedEmail = email
      ? email.substring(0, 2) + "****" + email.substring(email.indexOf("@"))
      : "";
    const remainingTime = req.session.resetOtpResendAt
      ? Math.max(
          0,
          Math.floor((req.session.resetOtpResendAt - Date.now()) / 1000),
        )
      : 0;
    return { maskedEmail, remainingTime };
  };

  try {
    const enteredOtp =
      req.body.otp1 +
      req.body.otp2 +
      req.body.otp3 +
      req.body.otp4 +
      req.body.otp5 +
      req.body.otp6;

    if (String(enteredOtp) !== String(req.session.resetOtp)) {
      return res.render("user/reset-otp", {
        ...buildResetOtpLocals(req),
        error: "Invalid OTP. Please try again.",
      });
    }

    // Mark OTP as successfully verified
    req.session.resetOtpVerified = true;

    return res.redirect("/reset-password");
  } catch (error) {
    console.error(error);

    return res.render("user/reset-otp", {
      ...buildResetOtpLocals(req),
      error: "Something went wrong",
    });
  }
};

exports.resendOtp = async (req, res) => {
  try {
    if (!req.session.userData) {
      return res.status(400).json({
        success: false,
        message: "Session expired",
      });
    }

    const otp = Math.floor(100000 + Math.random() * 900000);

    req.session.otp = otp;

    console.log("New OTP:", otp);

    await emailService.sendOTP(req.session.userData.email, otp);

    res.json({
      success: true,
    });
  } catch (err) {
    console.log(err);

    res.status(500).json({
      success: false,
    });
  }
};

exports.loadResetPassword = (req, res) => {
  if (!req.session.resetOtpVerified) {
    return res.redirect("/forgot-password");
  }

  return res.render("user/reset-password");
};



exports.resetPassword = async (req, res) => {
  try {

    console.log("Session at reset:", req.session);
    console.log("Email used for update:", req.session.resetEmail);
    
    const { newPassword, confirmPassword } = req.body;

    console.log("Complete request body:", req.body);

    console.log("New password:", newPassword);

    console.log("Confirm password:", confirmPassword);

    // Check whether OTP was verified
    if (!req.session.resetOtpVerified) {
      return res.redirect("/forgot-password");
    }

    // Check empty fields
    if (!newPassword || !confirmPassword) {
      return res.render("user/reset-password", {
        error: "Please enter both passwords",
      });
    }

    // Check whether passwords match
    if (newPassword !== confirmPassword) {
      return res.render("user/reset-password", {
        error: "Passwords do not match",
      });
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Update user password
    await User.findOneAndUpdate(
      {
        email: req.session.resetEmail,
      },
      {
        $set: {
          password: hashedPassword,
        },
      },
    );

    // Remove reset information
    delete req.session.resetOtp;
    delete req.session.resetEmail;
    delete req.session.resetOtpVerified;

    // Redirect to login
    return res.redirect("/login");
  } catch (error) {
    console.error("Reset password error:", error);

    return res.status(500).render("user/reset-password", {
      error: "Something went wrong",
    });
  }
};

exports.logout = (req, res) => {
  delete req.session.user;

  const saveAndRedirect = () => {
    req.session.save((err) => {
      if (err) {
        console.log(err);
        return res.redirect("/");
      }
      return res.redirect("/login");
    });
  };

  if (req.logout) {
    req.logout({ keepSessionInfo: true }, (err) => {
      if (err) console.error("Passport logout error:", err);
      saveAndRedirect();
    });
  } else {
    saveAndRedirect();
  }
};

exports.googleCallback = (req, res) => {
  const tempAdmin = req.session.admin;
  const tempManager = req.session.manager;
  const tempPassport = req.session.passport;

  req.session.regenerate((err) => {
    if (err) console.log("Session regen error:", err);
    if (tempAdmin) req.session.admin = tempAdmin;
    if (tempManager) req.session.manager = tempManager;
    if (tempPassport) req.session.passport = tempPassport;

    req.session.user = {
      id: req.user._id,
      name: req.user.name || "",
      email: req.user.email || "",
      profileImage: req.user.profileImage || "",
    };

    req.session.save((err) => {
      if (err) console.log("Google callback session error:", err);
      res.redirect("/");
    });
  });
};

exports.loadProfile = async (req, res) => {
  try {
    const user = await authService.getProfile(req.session.user.id);

    if (!user) {
      return res.redirect("/user/login");
    }

    res.render("user/profile", { user });
  } catch (error) {
    console.log(error);

    res.status(500).render("error");
  }
};

exports.updateProfile = async (req, res) => {
  try {
    console.log("Update Profile Controller Called");
    console.log(req.body);

    const { name, phone, gender, dob } = req.body;

    const updatedUser = await authService.updateProfile(req.session.user.id, {
      name,
      phone,
      gender,
      dob,
    });

    console.log("Updated User:");
    console.log(updatedUser);

    // Sync session cache so navbar name updates immediately
    req.session.user.name = updatedUser.name;

    req.session.save((err) => {
      if (err) console.log("Session save error:", err);
      return res.redirect("/profile");
    });
  } catch (err) {
    console.log(err);

    return res.redirect("user/profile");
  }
};

exports.sendChangeEmailOtp = async (req, res) => {
  try {
    const { email } = req.body;

    const result = await authService.sendChangeEmailOtp(req.session, email);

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

    const result = await authService.verifyChangeEmailOtp(
      req.session,
      req.session.user.id,
      otp,
    );

    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      success: false,
      message: err.message,
    });
  }
};

exports.changePassword = async (req, res) => {
  try {
    const result = await authService.changePassword(
      req.session.user.id,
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
    const result = await authService.uploadProfileImage(
      req.session.user.id,
      req.file,
    );

    console.log(req.file);

    // Sync session cache so navbar reflects new image immediately
    if (result.success && req.session.user.profileImage) {
      req.session.user.profileImage = result.profileImage;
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
