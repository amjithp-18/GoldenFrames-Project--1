const bcrypt = require("bcrypt");
const emailServices = require("./emailServices");
const { sendOTP } = require("./emailServices");

const Manager = require("../models/manager");
// const sendOTP = require("../utils/sendOTP");

const register = async (data, session) => {
  try {
    const { name, email, phone, theaterName, password, confirmPassword } = data;

    // Required field validation
    if (!name || !email || !phone || !password || !confirmPassword) {
      return {
        success: false,
        message: "Please fill all required fields.",
      };
    }

    // Password match validation
    if (password !== confirmPassword) {
      return {
        success: false,
        message: "Passwords do not match.",
      };
    }

    // Check if email already exists
    const existingManager = await Manager.findOne({
      email: email.toLowerCase(),
    });

    if (existingManager) {
      return {
        success: false,
        message: "Email already exists.",
      };
    }

    // Generate OTP
    const otp = Math.floor(100000 + Math.random() * 900000);

    // Send OTP email
    await sendOTP(email, otp);

    // Store OTP and manager data in session
    session.managerOtp = otp;
    session.managerData = {
      name,
      email: email.toLowerCase(),
      phone,
      theaterName,
      password,
    };

    return {
      success: true,
      message: "OTP sent successfully.",
    };
  } catch (error) {
    console.error("Manager Registration Error:", error);

    return {
      success: false,
      message: "Something went wrong. Please try again.",
    };
  }
};

const verifyOtp = async (data, session) => {
  try {
    const { otp } = data;

    if (!otp) {
      return {
        success: false,
        message: "Please enter OTP.",
      };
    }

    if (!session.managerOtp || !session.managerData) {
      return {
        success: false,
        message: "Session expired.",
      };
    }

    if (Number(otp) !== Number(session.managerOtp)) {
      return {
        success: false,
        message: "Invalid OTP.",
      };
    }

    const hashedPassword = await bcrypt.hash(session.managerData.password, 10);

    const manager = new Manager({
      name: session.managerData.name,
      email: session.managerData.email,
      phone: session.managerData.phone,
      theaterName: session.managerData.theaterName,
      password: hashedPassword,
      isVerified: true,
    });

    await manager.save();

    delete session.managerOtp;
    delete session.managerData;

    return {
      success: true,
      message: "Registration successful.",
    };
  } catch (error) {
    console.log("Verify OTP Error:", error);

    return {
      success: false,
      message: "Something went wrong.",
    };
  }
};

const login = async (data) => {
  try {
    const { email, password } = data;

    if (!email || !password) {
      return {
        success: false,
        message: "Please enter email and password.",
      };
    }

    const manager = await Manager.findOne({
      email: email.toLowerCase(),
    });

    if (!manager) {
      return {
        success: false,
        message: "Invalid email or password.",
      };
    }

    if (manager.isBlocked) {
      return {
        success: false,
        message:
          "Your account has been blocked. Please contact the administrator.",
      };
    }

    if (!manager.isVerified) {
      return {
        success: false,
        message: "Please verify your email before logging in.",
      };
    }

    const isMatch = await bcrypt.compare(password, manager.password);

    if (!isMatch) {
      return {
        success: false,
        message: "Invalid email or password.",
      };
    }

    return {
      success: true,
      manager,
    };
  } catch (error) {
    console.log("Manager Login Error:", error);

    return {
      success: false,
      message: "Something went wrong.",
    };
  }
};

const googleLogin = async (profile) => {
  let manager = await Manager.findOne({
    email: profile.emails[0].value,
  });

  if (!manager) {
    manager = await Manager.create({
      name: profile.displayName,
      email: profile.emails[0].value,
      phone: "",
      theaterName: "",
      password: "",
      isVerified: true,
    });
  }

  return manager;
};

const forgotPassword = async (data, session) => {
  try {
    const { email } = data;

    if (!email) {
      return {
        success: false,
        message: "Please enter your email.",
      };
    }

    const manager = await Manager.findOne({
      email: email.toLowerCase(),
    });

    if (!manager) {
      return {
        success: false,
        message: "Manager not found.",
      };
    }

    // Generate OTP
    const otp = Math.floor(100000 + Math.random() * 900000);

    // Store in session
    session.managerResetOtp = otp;
    session.managerResetEmail = manager.email;

    console.log("Reset OTP:", session.managerResetOtp);
    console.log("Reset Email:", session.managerResetEmail);

    // Send OTP
    await emailServices.sendOTP(manager.email, otp);

    return {
      success: true,
      message: "OTP sent successfully.",
    };
  } catch (error) {
    console.log("Forgot Password Error:", error);

    return {
      success: false,
      message: "Something went wrong.",
    };
  }
};

const verifyEmail = async (data, session) => {
  try {

    console.log("Request Data:", data);
    const otp =
    data.otp1 +
    data.otp2 +
    data.otp3 +
    data.otp4 +
    data.otp5 +
    data.otp6;

    console.log("Entered OTP:", otp);
    console.log("Session OTP:", session.managerResetOtp);

    if (!otp) {
      return {
        success: false,
        message: "Please enter the OTP.",
      };
    }

    if (!session.managerResetOtp || !session.managerResetEmail) {
      return {
        success: false,
        message: "OTP has expired. Please request a new one.",
      };
    }

    if (Number(otp) !== Number(session.managerResetOtp)) {
      return {
        success: false,
        message: "Invalid OTP.",
      };
    }

    // OTP Verified
    session.managerResetVerified = true;

    // Remove OTP after successful verification
    delete session.managerResetOtp;

    return {
      success: true,
      message: "OTP verified successfully.",
    };
  } catch (error) {
    console.log("Verify Email Error:", error);

    return {
      success: false,
      message: "Something went wrong.",
    };
  }
};

const resetPassword = async (data, session) => {

    try {

        const { password, confirmPassword } = data;

        if (!password || !confirmPassword) {

            return {
                success: false,
                message: "Please fill all fields."
            };

        }

        if (password !== confirmPassword) {

            return {
                success: false,
                message: "Passwords do not match."
            };

        }

        if (!session.managerResetVerified) {

            return {
                success: false,
                message: "Unauthorized request."
            };

        }

        const hashedPassword = await bcrypt.hash(password, 10);

        await Manager.updateOne(
            {
                email: session.managerResetEmail
            },
            {
                $set: {
                    password: hashedPassword
                }
            }
        );

        // Clear reset session
        delete session.managerResetEmail;
        delete session.managerResetOtp;
        delete session.managerResetVerified;

        return {
            success: true,
            message: "Password reset successfully."
        };

    } catch (error) {

        console.log("Reset Password Error:", error);

        return {
            success: false,
            message: "Something went wrong."
        };

    }

};

const getProfile = async (managerId) => {
  try {
    return await Manager.findById(managerId);
  } catch (error) {
    throw error;
  }
};

const updateProfile = async (managerId, data) => {
  return await Manager.findByIdAndUpdate(
    managerId,
    {
      $set: {
        name: data.name,
        phone: data.phone,
        gender: data.gender,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );
};

const sendChangeEmailOtp = async (session, email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailRegex.test(email)) {
    throw new Error("Please enter a valid email.");
  }

  const existingManager = await Manager.findOne({ email });

  if (existingManager) {
    throw new Error("Email already exists.");
  }

  const otp = Math.floor(100000 + Math.random() * 900000).toString();

  session.changeEmail = {
    email,
    otp,
    expiresAt: Date.now() + 5 * 60 * 1000,
  };

  await emailServices.sendOTP(email, otp);

  return {
    success: true,
    message: "OTP sent successfully.",
  };
};

const verifyChangeEmailOtp = async (session, managerId, enteredOtp) => {
  if (!session.changeEmail) {
    throw new Error("OTP expired. Please request a new OTP.");
  }

  if (Date.now() > session.changeEmail.expiresAt) {
    delete session.changeEmail;
    throw new Error("OTP has expired. Please request a new OTP.");
  }

  if (String(session.changeEmail.otp) !== String(enteredOtp)) {
    throw new Error("Invalid OTP. Please enter the correct OTP.");
  }

  const updatedManager = await Manager.findByIdAndUpdate(
    managerId,
    {
      $set: {
        email: session.changeEmail.email,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  if (!updatedManager) {
    throw new Error("Manager not found.");
  }

  delete session.changeEmail;

  return {
    success: true,
    message: "Email updated successfully.",
    manager: updatedManager,
  };
};

const changePassword = async (managerId, data) => {
  const { currentPassword, newPassword, confirmPassword } = data;

  if (!currentPassword || !newPassword || !confirmPassword) {
    throw new Error("All password fields are required.");
  }

  if (newPassword !== confirmPassword) {
    throw new Error("New password and confirm password do not match.");
  }

  const passwordRegex =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&^#])[A-Za-z\d@$!%*?&^#]{8,}$/;

  if (!passwordRegex.test(newPassword)) {
    throw new Error(
      "Password must be at least 8 characters long and contain uppercase, lowercase, number and special character.",
    );
  }

  const manager = await Manager.findById(managerId);

  if (!manager) {
    throw new Error("Manager not found.");
  }

  const isPasswordMatch = await bcrypt.compare(
    currentPassword,
    manager.password,
  );

  if (!isPasswordMatch) {
    throw new Error("Current password is incorrect.");
  }

  const isSamePassword = await bcrypt.compare(
    newPassword,
    manager.password,
  );

  if (isSamePassword) {
    throw new Error("New password cannot be the same as the current password.");
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);
  manager.password = hashedPassword;
  await manager.save();

  return {
    success: true,
    message: "Password updated successfully.",
  };
};

const uploadProfileImage = async (managerId, file) => {
  if (!file) {
    throw new Error("Please select an image.");
  }

  const manager = await Manager.findById(managerId);

  if (!manager) {
    throw new Error("Manager not found.");
  }

  manager.profileImage = "/uploads/profiles/" + file.filename;
  await manager.save();

  return {
    success: true,
    message: "Profile picture updated successfully.",
    profileImage: manager.profileImage,
  };
};

module.exports = {
  register,
  verifyOtp,
  login,
  verifyEmail,
  googleLogin,
  forgotPassword,
  resetPassword,
  getProfile,
  updateProfile,
  sendChangeEmailOtp,
  verifyChangeEmailOtp,
  changePassword,
  uploadProfileImage
};
