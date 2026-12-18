const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const emailServices = require("./emailServices");
const { sendOTP } = require("./emailServices");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

const Manager = require("../models/manager");
const Theater = require("../models/theater");
const cloudinaryService = require("./cloudinaryService");

const NAME_REGEX = /^\p{L}+(?:[ '-]\p{L}+)*$/u;

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

const PHONE_REGEX = /^[6-9]\d{9}$/;

const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).{8,}$/;


const register = async (data, session) => {
  try {
    let {
      name,
      email,
      phone,
      theaterName,
      password,
      confirmPassword
    } = data;

    name = typeof name === "string" ? name.trim() : "";
    email = typeof email === "string" ? email.trim().toLowerCase() : "";
    phone = typeof phone === "string" ? phone.trim() : "";
    theaterName = typeof theaterName === "string" ? theaterName.trim() : "";
    password = typeof password === "string" ? password : "";
    confirmPassword = typeof confirmPassword === "string" ? confirmPassword : "";

    const fieldErrors = {};

    if (!name || name.length < 3 || !NAME_REGEX.test(name)) {
      fieldErrors.name = "Enter a valid full name with at least 3 characters.";
    }

    if (!email || !EMAIL_REGEX.test(email)) {
      fieldErrors.email = "Enter a valid email address (e.g., name@example.com).";
    }

    if (!phone || !PHONE_REGEX.test(phone)) {
      fieldErrors.phone = "Enter a valid 10-digit Indian mobile number.";
    }

    if (theaterName && (theaterName.length < 2 || theaterName.length > 100)) {
      fieldErrors.theaterName = "Theater name must contain 2–100 characters.";
    }

    if (!password || !PASSWORD_REGEX.test(password)) {
      fieldErrors.password =
        "Password must contain at least 8 characters, including uppercase, lowercase, a number and a special character.";
    }

    if (!confirmPassword || password !== confirmPassword) {
      fieldErrors.confirmPassword = "Passwords do not match.";
    }

    const firstError = Object.values(fieldErrors)[0];
    if (firstError) {
      return {
        success: false,
        message: firstError,
        fieldErrors
      };
    }

    const existingManager = await Manager.findOne({ email });

    if (existingManager) {
      return {
        success: false,
        message: MESSAGES.AUTH.EMAIL_EXISTS
      };
    }

    const otp = Math.floor(100000 + Math.random() * 900000);

    await sendOTP(email, otp);

    // Store registration details
    session.managerOtp = otp;

    session.managerData = {
      name,
      email,
      phone,
      theaterName,
      password
    };

    return {
      success: true,
      message: MESSAGES.AUTH.OTP_SENT
    };

  } catch (error) {
    console.error("Manager Registration Error:", error);

    return {
      success: false,
      message: MESSAGES.COMMON.SERVER_ERROR
    };
  }
};
// const register = async (data, session) => {
//   try {
//     const { name, email, phone, theaterName, password, confirmPassword } = data;

//     // Required field validation
//     if (!name || !email || !phone || !password || !confirmPassword) {
//       return {
//         success: false,
//         message: MESSAGES.AUTH.FILL_ALL_FIELDS,
//       };
//     }

//     if (password !== confirmPassword) {
//       return {
//         success: false,
//         message: MESSAGES.AUTH.PASSWORD_MISMATCH,
//       };
//     }

//     const existingManager = await Manager.findOne({
//       email: email.toLowerCase(),
//     });

//     if (existingManager) {
//       return {
//         success: false,
//         message: MESSAGES.AUTH.EMAIL_EXISTS,
//       };
//     }

//     // Generate OTP
//     const otp = Math.floor(100000 + Math.random() * 900000);

//     // Send OTP email
//     await sendOTP(email, otp);

//     // Store OTP and manager data in session
//     session.managerOtp = otp;
//     session.managerData = {
//       name,
//       email: email.toLowerCase(),
//       phone,
//       theaterName,
//       password,
//     };

//     return {
//       success: true,
//       message: MESSAGES.AUTH.OTP_SENT,
//     };
//   } catch (error) {
//     console.error("Manager Registration Error:", error);

//     return {
//       success: false,
//       message: MESSAGES.COMMON.SERVER_ERROR,
//     };
//   }
// };

const verifyOtp = async (data, session) => {
  try {
    const { otp } = data;

    if (!otp) {
      return {
        success: false,
        message: MESSAGES.AUTH.ENTER_OTP,
      };
    }

    if (!session.managerOtp || !session.managerData) {
      return {
        success: false,
        message: MESSAGES.AUTH.SESSION_EXPIRED,
      };
    }

    if (Number(otp) !== Number(session.managerOtp)) {
      return {
        success: false,
        message: MESSAGES.AUTH.INVALID_OTP,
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
      message: MESSAGES.AUTH.REGISTER_SUCCESS,
    };
  } catch (error) {
    console.log("Verify OTP Error:", error);

    return {
      success: false,
      message: MESSAGES.COMMON.SERVER_ERROR,
    };
  }
};

const login = async (data) => {
  try {
    const { email, password } = data;

    if (!email || !password) {
      return {
        success: false,
        message: MESSAGES.AUTH.ENTER_EMAIL_PASSWORD,
      };
    }

    const manager = await Manager.findOne({
      email: email.toLowerCase(),
    });

    if (!manager) {
      return {
        success: false,
        message: MESSAGES.AUTH.INVALID_CREDENTIALS,
      };
    }

    if (manager.isBlocked) {
      return {
        success: false,
        message: MESSAGES.AUTH.ACCOUNT_BLOCKED,
      };
    }

    if (!manager.isVerified) {
      return {
        success: false,
        message: MESSAGES.AUTH.VERIFY_EMAIL_FIRST,
      };
    }

    const isMatch = await bcrypt.compare(password, manager.password);

    if (!isMatch) {
      return {
        success: false,
        message: MESSAGES.AUTH.INVALID_CREDENTIALS,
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
      message: MESSAGES.COMMON.SERVER_ERROR,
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
        message: MESSAGES.AUTH.ENTER_EMAIL,
      };
    }

    const manager = await Manager.findOne({
      email: email.toLowerCase(),
    });

    if (!manager) {
      return {
        success: false,
        message: MESSAGES.AUTH.MANAGER_NOT_FOUND,
      };
    }

    // Generate OTP
    const otp = Math.floor(100000 + Math.random() * 900000);

    session.managerResetOtp = otp;
    session.managerResetEmail = manager.email;

    console.log("Reset OTP:", session.managerResetOtp);
    console.log("Reset Email:", session.managerResetEmail);

    // Send OTP
    await emailServices.sendOTP(manager.email, otp);

    return {
      success: true,
      message: MESSAGES.AUTH.OTP_SENT,
    };
  } catch (error) {
    console.log("Forgot Password Error:", error);

    return {
      success: false,
      message: MESSAGES.COMMON.SERVER_ERROR,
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
        message: MESSAGES.AUTH.ENTER_OTP,
      };
    }

    if (!session.managerResetOtp || !session.managerResetEmail) {
      return {
        success: false,
        message: MESSAGES.AUTH.OTP_EXPIRED,
      };
    }

    if (Number(otp) !== Number(session.managerResetOtp)) {
      return {
        success: false,
        message: MESSAGES.AUTH.INVALID_OTP,
      };
    }

    // OTP Verified
    session.managerResetVerified = true;

    // Remove OTP after successful verification
    delete session.managerResetOtp;

    return {
      success: true,
      message: MESSAGES.AUTH.OTP_SENT,
    };
  } catch (error) {
    console.log("Verify Email Error:", error);

    return {
      success: false,
      message: MESSAGES.COMMON.SERVER_ERROR,
    };
  }
};

const resetPassword = async (data, session) => {
  try {
    const { password, confirmPassword } = data;

    if (!password || !confirmPassword) {
      return {
        success: false,
        message: MESSAGES.AUTH.FILL_ALL_FIELDS,
      };
    }

    if (password !== confirmPassword) {
      return {
        success: false,
        message: MESSAGES.AUTH.PASSWORD_MISMATCH,
      };
    }

    if (!session.managerResetVerified) {
      return {
        success: false,
        message: MESSAGES.COMMON.FORBIDDEN,
      };
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    await Manager.updateOne(
      {
        email: session.managerResetEmail,
      },
      {
        $set: {
          password: hashedPassword,
        },
      },
    );

    // Clear reset session
    delete session.managerResetEmail;
    delete session.managerResetOtp;
    delete session.managerResetVerified;

    return {
      success: true,
      message: MESSAGES.AUTH.PASSWORD_RESET_SUCCESS,
    };
  } catch (error) {
    console.log("Reset Password Error:", error);

    return {
      success: false,
      message: MESSAGES.COMMON.SERVER_ERROR,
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
    throw new Error(MESSAGES.AUTH.INVALID_EMAIL);
  }

  const existingManager = await Manager.findOne({ email });

  if (existingManager) {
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

const verifyChangeEmailOtp = async (session, managerId, enteredOtp) => {
  if (!session.changeEmail) {
    throw new Error(MESSAGES.AUTH.OTP_EXPIRED);
  }

  if (Date.now() > session.changeEmail.expiresAt) {
    delete session.changeEmail;
    throw new Error(MESSAGES.AUTH.OTP_EXPIRED);
  }

  if (String(session.changeEmail.otp) !== String(enteredOtp)) {
    throw new Error(MESSAGES.AUTH.INVALID_OTP);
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
    throw new Error(MESSAGES.AUTH.MANAGER_NOT_FOUND);
  }

  delete session.changeEmail;

  return {
    success: true,
    message: MESSAGES.AUTH.EMAIL_UPDATED,
    manager: updatedManager,
  };
};

const changePassword = async (managerId, data) => {
  const { currentPassword, newPassword, confirmPassword } = data;

  if (!currentPassword || !newPassword || !confirmPassword) {
    throw new Error(MESSAGES.AUTH.PASSWORDS_REQUIRED);
  }

  if (newPassword !== confirmPassword) {
    throw new Error(MESSAGES.AUTH.PASSWORD_MISMATCH);
  }

  const passwordRegex =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&^#])[A-Za-z\d@$!%*?&^#]{8,}$/;

  if (!passwordRegex.test(newPassword)) {
    throw new Error(MESSAGES.AUTH.PASSWORD_REQUIREMENTS);
  }

  const manager = await Manager.findById(managerId);

  if (!manager) {
    throw new Error(MESSAGES.AUTH.MANAGER_NOT_FOUND);
  }

  const isPasswordMatch = await bcrypt.compare(
    currentPassword,
    manager.password,
  );

  if (!isPasswordMatch) {
    throw new Error(MESSAGES.AUTH.CURRENT_PASSWORD_INCORRECT);
  }

  const isSamePassword = await bcrypt.compare(
    newPassword,
    manager.password,
  );

  if (isSamePassword) {
    throw new Error(MESSAGES.AUTH.SAME_PASSWORD);
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);
  manager.password = hashedPassword;
  await manager.save();

  return {
    success: true,
    message: MESSAGES.AUTH.PASSWORD_UPDATED,
  };
};

const uploadProfileImage = async (managerId, file) => {
  if (!file || !file.buffer) {
    throw new Error(MESSAGES.AUTH.SELECT_IMAGE);
  }

  const manager = await Manager.findById(managerId);

  if (!manager) {
    throw new Error(MESSAGES.AUTH.MANAGER_NOT_FOUND);
  }

  const result = await cloudinaryService.uploadBuffer(file.buffer, {
    folder: "goldenframes/profiles",
    publicId: `manager-${managerId}-${Date.now()}`,
    resourceType: "image",
  });

  const oldPublicId = manager.profileImagePublicId;

  try {
    manager.profileImage = result.secure_url;
    manager.profileImagePublicId = result.public_id;
    await manager.save();
  } catch (err) {
    await cloudinaryService.deleteAsset(result.public_id, { resourceType: "image" });
    throw err;
  }

  if (oldPublicId) {
    await cloudinaryService.deleteAsset(oldPublicId, { resourceType: "image" });
  }

  return {
    success: true,
    message: MESSAGES.AUTH.PROFILE_IMAGE_UPDATED,
    profileImage: manager.profileImage,
  };
};

async function applyTheaterMediaReplacements(theater, files) {
  const newlyUploaded = [];
  const oldAssets = [];

  try {
    if (files && files.banner && files.banner[0] && files.banner[0].buffer) {
      const bannerRes = await cloudinaryService.uploadBuffer(files.banner[0].buffer, {
        folder: "goldenframes/theaters",
        publicId: `theater-banner-${theater._id}-${Date.now()}`,
        resourceType: "image",
      });
      newlyUploaded.push({ publicId: bannerRes.public_id, resourceType: "image" });
      if (theater.bannerPublicId) {
        oldAssets.push({ publicId: theater.bannerPublicId, resourceType: "image" });
      }
      theater.banner = bannerRes.secure_url;
      theater.bannerPublicId = bannerRes.public_id;
    }

    if (files && files.license && files.license[0] && files.license[0].buffer) {
      const licenseRes = await cloudinaryService.uploadBuffer(files.license[0].buffer, {
        folder: "goldenframes/documents",
        publicId: `theater-license-${theater._id}-${Date.now()}.pdf`,
        resourceType: "raw",
      });
      newlyUploaded.push({ publicId: licenseRes.public_id, resourceType: "raw" });
      if (theater.licensePublicId) {
        oldAssets.push({ publicId: theater.licensePublicId, resourceType: "raw" });
      }
      theater.license = licenseRes.secure_url;
      theater.licensePublicId = licenseRes.public_id;
    }
  } catch (uploadErr) {
    await cloudinaryService.deleteAssets(newlyUploaded);
    throw uploadErr;
  }

  return { newlyUploaded, oldAssets };
}

const createTheater = async (theaterPayload, files) => {
  const newlyUploaded = [];
  let banner = null;
  let bannerPublicId = "";
  let license = null;
  let licensePublicId = "";

  try {
    if (files && files.banner && files.banner[0] && files.banner[0].buffer) {
      const bannerRes = await cloudinaryService.uploadBuffer(files.banner[0].buffer, {
        folder: "goldenframes/theaters",
        publicId: `theater-banner-${Date.now()}-${Math.round(Math.random() * 1e4)}`,
        resourceType: "image",
      });
      banner = bannerRes.secure_url;
      bannerPublicId = bannerRes.public_id;
      newlyUploaded.push({ publicId: bannerPublicId, resourceType: "image" });
    }

    if (files && files.license && files.license[0] && files.license[0].buffer) {
      const licenseRes = await cloudinaryService.uploadBuffer(files.license[0].buffer, {
        folder: "goldenframes/documents",
        publicId: `theater-license-${Date.now()}-${Math.round(Math.random() * 1e4)}.pdf`,
        resourceType: "raw",
      });
      license = licenseRes.secure_url;
      licensePublicId = licenseRes.public_id;
      newlyUploaded.push({ publicId: licensePublicId, resourceType: "raw" });
    }

    const newTheater = await Theater.create({
      ...theaterPayload,
      banner,
      bannerPublicId,
      license,
      licensePublicId,
    });

    return newTheater;
  } catch (err) {
    await cloudinaryService.deleteAssets(newlyUploaded);
    throw err;
  }
};

const getTheaterById = async (theaterId, managerId) => {
  if (!theaterId || !mongoose.Types.ObjectId.isValid(theaterId)) {
    return {
      success: false,
      message: MESSAGES.THEATER.INVALID_ID,
      statusCode: HTTP_STATUS.BAD_REQUEST,
    };
  }

  const theater = await Theater.findOne({
    _id: theaterId,
    managerId,
    isDeleted: { $ne: true },
  });

  if (!theater) {
    return {
      success: false,
      message: MESSAGES.THEATER.UNAUTHORIZED_VIEW,
      statusCode: HTTP_STATUS.NOT_FOUND,
    };
  }

  return {
    success: true,
    theater,
  };
};

const updateTheater = async (theaterId, managerId, data, files) => {
  if (!theaterId || !mongoose.Types.ObjectId.isValid(theaterId)) {
    return {
      success: false,
      message: MESSAGES.THEATER.INVALID_ID,
      statusCode: HTTP_STATUS.BAD_REQUEST,
    };
  }

  const theater = await Theater.findOne({
    _id: theaterId,
    managerId,
    isDeleted: { $ne: true },
  });

  if (!theater) {
    return {
      success: false,
      message: MESSAGES.THEATER.UNAUTHORIZED_EDIT,
      statusCode: HTTP_STATUS.NOT_FOUND,
    };
  }

  const {
    name,
    email,
    phone,
    pincode,
    state,
    city,
    district,
    address,
    latitude,
    longitude,
    facilities,
  } = data;

  if (name) theater.name = name.trim();
  if (email) theater.email = email.trim().toLowerCase();
  if (phone) theater.phone = String(phone).trim();
  if (pincode) theater.pincode = String(pincode).trim();
  if (city) theater.city = city.trim();
  if (district !== undefined) theater.district = String(district).trim();
  if (state) theater.state = state.trim();
  if (address) theater.address = address.trim();

  if (facilities !== undefined) {
    theater.facilities = Array.isArray(facilities)
      ? facilities
      : facilities
      ? [facilities]
      : [];
  }

  if (
    latitude !== undefined &&
    longitude !== undefined &&
    latitude !== "" &&
    longitude !== ""
  ) {
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    if (
      !isNaN(lat) &&
      !isNaN(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      theater.location = {
        type: "Point",
        coordinates: [lng, lat],
      };
    }
  }

  // Handle optional replacement files via Cloudinary
  const { newlyUploaded, oldAssets } = await applyTheaterMediaReplacements(theater, files);

  try {
    await theater.save();
  } catch (saveErr) {
    await cloudinaryService.deleteAssets(newlyUploaded);
    throw saveErr;
  }

  await cloudinaryService.deleteAssets(oldAssets);

  return {
    success: true,
    message: MESSAGES.THEATER.UPDATED_SUCCESS,
    theater,
  };
};

const resubmitTheater = async (theaterId, managerId, data, files) => {
  if (!theaterId || !mongoose.Types.ObjectId.isValid(theaterId)) {
    return {
      success: false,
      message: MESSAGES.THEATER.INVALID_ID,
      statusCode: HTTP_STATUS.BAD_REQUEST,
    };
  }

  const theater = await Theater.findOne({
    _id: theaterId,
    managerId,
    isDeleted: { $ne: true },
  });

  if (!theater) {
    return {
      success: false,
      message: MESSAGES.THEATER.UNAUTHORIZED_EDIT,
      statusCode: HTTP_STATUS.NOT_FOUND,
    };
  }

  // Verify that the theater is currently rejected
  if (theater.status !== "rejected") {
    return {
      success: false,
      message: MESSAGES.THEATER.NOT_ELIGIBLE_RESUBMISSION,
      statusCode: HTTP_STATUS.BAD_REQUEST,
    };
  }

  const {
    name,
    email,
    phone,
    pincode,
    state,
    city,
    district,
    address,
    latitude,
    longitude,
    facilities,
  } = data;

  if (name) theater.name = name.trim();
  if (email) theater.email = email.trim().toLowerCase();
  if (phone) theater.phone = String(phone).trim();
  if (pincode) theater.pincode = String(pincode).trim();
  if (city) theater.city = city.trim();
  if (district !== undefined) theater.district = String(district).trim();
  if (state) theater.state = state.trim();
  if (address) theater.address = address.trim();

  if (facilities !== undefined) {
    theater.facilities = Array.isArray(facilities)
      ? facilities
      : facilities
      ? [facilities]
      : [];
  }

  if (
    latitude !== undefined &&
    longitude !== undefined &&
    latitude !== "" &&
    longitude !== ""
  ) {
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    if (
      !isNaN(lat) &&
      !isNaN(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      theater.location = {
        type: "Point",
        coordinates: [lng, lat],
      };
    }
  }

  // Handle optional replacement files via Cloudinary (preserve existing if not replaced)
  const { newlyUploaded, oldAssets } = await applyTheaterMediaReplacements(theater, files);

  // State Transition to Pending & Record resubmittedAt
  theater.status = "pending";
  theater.rejectionReason = "";
  theater.resubmittedAt = new Date();

  try {
    await theater.save();
  } catch (saveErr) {
    await cloudinaryService.deleteAssets(newlyUploaded);
    throw saveErr;
  }

  await cloudinaryService.deleteAssets(oldAssets);

  return {
    success: true,
    message: MESSAGES.THEATER.RESUBMIT_SUCCESS,
    theater,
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
  uploadProfileImage,
  createTheater,
  getTheaterById,
  updateTheater,
  resubmitTheater,
};
