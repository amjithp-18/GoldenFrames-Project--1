const bcrypt = require("bcrypt");
const User = require("../models/user");
const { sendOTP } = require("./emailServices");
const emailServices = require("./emailServices");
// const { updateProfile } = require("../controllers/authController");

const register = async (userData) => {
  const existingUser = await User.findOne({
    email: userData.email,
  });

  if (existingUser) {
    return {
      success: false,
      message: "Email already exists !",
    };
  }

  // Strong password validation
  const passwordRegex =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&^#])[A-Za-z\d@$!%*?&^#]{8,}$/;

  if (!passwordRegex.test(userData.password)) {
    return {
      success: false,
      message:
        "Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character (@$!%*?&^#).",
    };
  }

  const hashedPassword = await bcrypt.hash(userData.password, 10);

  // Generate OTP
  const otp = Math.floor(100000 + Math.random() * 900000);
  await sendOTP(userData.email, otp);

  console.log("Generated OTP:", otp);

  return {
    success: true,
    message: "OTP Sent",
    otp,
    userData: {
      name: userData.name,
      email: userData.email,
      password: hashedPassword,
    },
  };
};

const login = async (loginData) => {
  const user = await User.findOne({
    email: loginData.email,
  });

  if (user.isBlocked) {
    throw new Error("Your account has been blocked. Please contact support.");
  }

  if (!user) {
    return {
      success: false,
      message: "Invalid email or password",
    };
  }

  const isPasswordMatch = await bcrypt.compare(
    loginData.password,
    user.password,
  );

  if (!isPasswordMatch) {
    return {
      success: false,
      message: "Invalid email or password",
    };
  }

  return {
    success: true,
    user,
  };
};

const forgotPassword = async (email) => {
  const user = await User.findOne({ email });

  if (!user) {
    return {
      success: false,
      message: "Email not found",
    };
  }

  // Generate OTP
  const otp = Math.floor(100000 + Math.random() * 900000);

  // Send OTP
  await sendOTP(email, otp);

  return {
    success: true,
    otp,
    email,
  };
};

const getProfile = async (userId) => {
  try {
    return await User.findById(userId);
  } catch (error) {
    throw error;
  }
};

const updateProfile = async (userId, data) => {
  return await User.findByIdAndUpdate(
    userId,
    {
      $set: {
        name: data.name,
        phone: data.phone,
        gender: data.gender,
        dob: data.dob,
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

  const existingUser = await User.findOne({ email });

  if (existingUser) {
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

  // 6. Return success
};

const verifyChangeEmailOtp = async (session, userId, enteredOtp) => {
  // Check if OTP session exists
  if (!session.changeEmail) {
    throw new Error("OTP expired. Please request a new OTP.");
  }

  // Check OTP expiry
  if (Date.now() > session.changeEmail.expiresAt) {
    delete session.changeEmail;

    throw new Error("OTP has expired. Please request a new OTP.");
  }

  // Verify OTP
  if (String(session.changeEmail.otp) !== String(enteredOtp)) {
    throw new Error("Invalid OTP. Please enter the correct OTP.");
  }

  // Update user's email
  const updatedUser = await User.findByIdAndUpdate(
    userId,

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

  if (!updatedUser) {
    throw new Error("User not found.");
  }

  // Clear OTP session
  delete session.changeEmail;

  return {
    success: true,

    message: "Email updated successfully.",

    user: updatedUser,
  };
};
const changePassword = async (userId, data) => {
  const { currentPassword, newPassword, confirmPassword } = data;

  // Required field validation
  if (!currentPassword || !newPassword || !confirmPassword) {
    throw new Error("All password fields are required.");
  }

  // New password and confirm password
  if (newPassword !== confirmPassword) {
    throw new Error("New password and confirm password do not match.");
  }

  // Password strength validation
  const passwordRegex =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&^#])[A-Za-z\d@$!%*?&^#]{8,}$/;

  if (!passwordRegex.test(newPassword)) {
    throw new Error(
      "Password must be at least 8 characters long and contain uppercase, lowercase, number and special character.",
    );
  }

  // Find user
  const user = await User.findById(userId);

  if (!user) {
    throw new Error("User not found.");
  }

  // Verify current password
  const isPasswordMatch = await bcrypt.compare(
    currentPassword,

    user.password,
  );

  if (!isPasswordMatch) {
    throw new Error("Current password is incorrect.");
  }

  // Prevent using the same password
  const isSamePassword = await bcrypt.compare(
    newPassword,

    user.password,
  );

  if (isSamePassword) {
    throw new Error("New password cannot be the same as the current password.");
  }

  // Hash new password
  const hashedPassword = await bcrypt.hash(
    newPassword,

    10,
  );

  // Save password
  user.password = hashedPassword;

  await user.save();

  return {
    success: true,

    message: "Password updated successfully.",
  };
};

const uploadProfileImage = async (userId, file) => {
  if (!file) {
    throw new Error("Please select an image.");
  }

  const user = await User.findById(userId);

  if (!user) {
    throw new Error("User not found.");
  }

  user.profileImage = "/uploads/profiles/" + file.filename;

  await user.save();

  return {
    success: true,

    message: "Profile picture updated successfully.",

    profileImage: user.profileImage,
  };
};

module.exports = {
  register,
  login,
  forgotPassword,
  getProfile,
  updateProfile,
  sendChangeEmailOtp,
  verifyChangeEmailOtp,
  changePassword,
  uploadProfileImage,
};


