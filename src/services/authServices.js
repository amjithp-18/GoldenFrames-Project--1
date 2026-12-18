const bcrypt = require("bcrypt");
const User = require("../models/user");
const emailServices = require("./emailServices");
const MESSAGES = require("../constants/messages");
const cloudinary = require("../config/cloudinary");

const register = async (userData) => {
  const existingUser = await User.findOne({
    email: userData.email,
  });

  if (existingUser) {
    return {
      success: false,
      message: MESSAGES.AUTH.EMAIL_EXISTS,
    };
  }

  // Strong password validation
  const passwordRegex =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&^#])[A-Za-z\d@$!%*?&^#]{8,}$/;

  if (!passwordRegex.test(userData.password)) {
    return {
      success: false,
      message: MESSAGES.AUTH.PASSWORD_REQUIREMENTS,
    };
  }

  const hashedPassword = await bcrypt.hash(userData.password, 10);

  const otp = Math.floor(100000 + Math.random() * 900000);
  await emailServices.sendOTP(userData.email, otp);

  console.log("Generated OTP:", otp);

  return {
    success: true,
    message: MESSAGES.AUTH.OTP_SENT,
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

  if (!user) {
    return {
      success: false,
      message: MESSAGES.AUTH.INVALID_CREDENTIALS,
    };
  }

  if (user.isBlocked) {
    throw new Error(MESSAGES.AUTH.USER_BLOCKED);
  }

  const isPasswordMatch = await bcrypt.compare(
    loginData.password,
    user.password,
  );

  if (!isPasswordMatch) {
    return {
      success: false,
      message: MESSAGES.AUTH.INVALID_CREDENTIALS,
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
      message: MESSAGES.AUTH.EMAIL_NOT_FOUND,
    };
  }

  // Generate OTP
  const otp = Math.floor(100000 + Math.random() * 900000);

  // Send OTP
  await emailServices.sendOTP(email, otp);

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
    throw new Error(MESSAGES.AUTH.INVALID_EMAIL);
  }

  const existingUser = await User.findOne({ email });

  if (existingUser) {
    throw new Error(MESSAGES.AUTH.EMAIL_EXISTS);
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
    message: MESSAGES.AUTH.OTP_SENT,
  };
};

const verifyChangeEmailOtp = async (session, userId, enteredOtp) => {
  // Check if OTP session exists
  if (!session.changeEmail) {
    throw new Error(MESSAGES.AUTH.OTP_EXPIRED);
  }

  // Check OTP expiry
  if (Date.now() > session.changeEmail.expiresAt) {
    delete session.changeEmail;
    throw new Error(MESSAGES.AUTH.OTP_EXPIRED);
  }

  // Verify OTP
  if (String(session.changeEmail.otp) !== String(enteredOtp)) {
    throw new Error(MESSAGES.AUTH.INVALID_OTP);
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
    throw new Error(MESSAGES.AUTH.USER_NOT_FOUND);
  }

  // Clear OTP session
  delete session.changeEmail;

  return {
    success: true,
    message: MESSAGES.AUTH.EMAIL_UPDATED,
    user: updatedUser,
  };
};

const changePassword = async (userId, data) => {
  const { currentPassword, newPassword, confirmPassword } = data;

  // Required field validation
  if (!currentPassword || !newPassword || !confirmPassword) {
    throw new Error(MESSAGES.AUTH.PASSWORDS_REQUIRED);
  }

  // New password and confirm password
  if (newPassword !== confirmPassword) {
    throw new Error(MESSAGES.AUTH.PASSWORD_MISMATCH);
  }

  // Password strength validation
  const passwordRegex =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&^#])[A-Za-z\d@$!%*?&^#]{8,}$/;

  if (!passwordRegex.test(newPassword)) {
    throw new Error(MESSAGES.AUTH.PASSWORD_REQUIREMENTS);
  }

  // Find user
  const user = await User.findById(userId);

  if (!user) {
    throw new Error(MESSAGES.AUTH.USER_NOT_FOUND);
  }

  // Verify current password
  const isPasswordMatch = await bcrypt.compare(currentPassword, user.password);

  if (!isPasswordMatch) {
    throw new Error(MESSAGES.AUTH.CURRENT_PASSWORD_INCORRECT);
  }

  // Prevent using the same password
  const isSamePassword = await bcrypt.compare(newPassword, user.password);

  if (isSamePassword) {
    throw new Error(MESSAGES.AUTH.SAME_PASSWORD);
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);

  user.password = hashedPassword;
  await user.save();

  return {
    success: true,
    message: MESSAGES.AUTH.PASSWORD_UPDATED,
  };
};

const uploadToCloudinary = (buffer, folder, publicId) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: publicId,
        resource_type: "image",
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      },
    );

    stream.end(buffer);
  });
};

const uploadProfileImage = async (userId, file) => {
  if (!file || !file.buffer) {
    throw new Error(MESSAGES.AUTH.SELECT_IMAGE);
  }

  const user = await User.findById(userId);

  if (!user) {
    throw new Error(MESSAGES.AUTH.USER_NOT_FOUND);
  }

  // Upload new image to Cloudinary
  const result = await uploadToCloudinary(
    file.buffer,
    "goldenframes/profiles",
    `user-${userId}-${Date.now()}`,
  );

  const oldPublicId = user.profileImagePublicId;

  try {
    user.profileImage = result.secure_url;
    user.profileImagePublicId = result.public_id;

    await user.save();
  } catch (error) {
    await cloudinary.uploader.destroy(result.public_id);
    throw error;
  }

  if (oldPublicId) {
    try {
      await cloudinary.uploader.destroy(oldPublicId);
    } catch (error) {
      console.error("Old profile image deletion failed:", error.message);
    }
  }

  return {
    success: true,
    message: MESSAGES.AUTH.PROFILE_IMAGE_UPDATED,
    profileImage: user.profileImage,
  };
};

const resendOTP = async (email) => {
  const otp = Math.floor(100000 + Math.random() * 900000);

  await emailServices.sendOTP(email, otp);

  return {
    success: true,
    otp,
  };
};

module.exports = {
  register,
  login,
  forgotPassword,
  resendOTP,
  getProfile,
  updateProfile,
  sendChangeEmailOtp,
  verifyChangeEmailOtp,
  changePassword,
  uploadProfileImage,
  uploadToCloudinary,
};
