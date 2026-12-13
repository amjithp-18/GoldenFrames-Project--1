const mongoose = require("mongoose");
const authService = require("../services/authServices");
const emailService = require("../services/emailServices");
const bcrypt = require("bcrypt");
const Theater = require("../models/theater");
const Movie = require("../models/movies");
const Show = require("../models/show");
const User = require("../models/user");
const { find } = require("../models/manager");
const user = require("../models/user");
const {
  parseTimeToMinutes,
  formatTime12h,
  getDateBounds,
} = require("../services/showServices");
const offerService = require("../services/offerService");
const movieLifecycleService = require("../services/movieLifecycleService");
const walletService = require("../services/walletService");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

exports.loadHome = async (req, res) => {
  try {
    const [offers, heroMovies] = await Promise.all([
      offerService.getActiveValidOffers(6),
      movieLifecycleService.getHeroBannerMovies(5),
    ]);
    res.render("user/home", {
      user: req.session.user || null,
      offers: offers || [],
      heroMovies: heroMovies || [],
    });
  } catch (error) {
    console.error("loadHome error:", error);
    res.render("user/home", {
      user: req.session.user || null,
      offers: [],
      heroMovies: [],
    });
  }
};

exports.loadOffersPage = async (req, res) => {
  try {
    const offers = await offerService.getActiveValidOffers();
    res.render("user/offers", {
      title: "Exclusive Promotional Offers & Movie Deals | GoldenFrames",
      user: req.session.user || null,
      offers: offers || [],
      error: null,
    });
  } catch (error) {
    console.error("loadOffersPage error:", error);
    res.render("user/offers", {
      title: "Offers | GoldenFrames",
      user: req.session.user || null,
      offers: [],
      error:
        "Unable to load promotional offers right now. Please try again later.",
    });
  }
};

exports.loadNearbyTheatersPage = async (req, res) => {
  try {
    const selectedCity =
      req.session.selectedCity ||
      req.session.userCity ||
      (req.session.user &&
        (req.session.user.selectedCity || req.session.user.userCity)) ||
      "";

    const movieParam = req.query.movie || req.query.movieId;
    let selectedMovie = null;

    if (movieParam && typeof movieParam === "string" && movieParam.trim()) {
      const trimmed = movieParam.trim();
      if (mongoose.Types.ObjectId.isValid(trimmed)) {
        selectedMovie = await Movie.findById(trimmed)
          .select(
            "_id title poster backdrop rating genres runtime releaseDate overview language",
          )
          .lean();
      }
      if (!selectedMovie) {
        selectedMovie = await Movie.findOne({
          title: new RegExp(`^${escapeRegex(trimmed)}$`, "i"),
          isActive: true,
        })
          .select(
            "_id title poster backdrop rating genres runtime releaseDate overview language",
          )
          .lean();
      }
    }

    res.render("user/nearby-theaters", {
      user: req.session.user || null,
      initialCity: selectedCity,
      selectedMovie,
      selectedTheater: null,
    });
  } catch (error) {
    console.error("loadNearbyTheatersPage error:", error);
    res.render("user/nearby-theaters", {
      user: req.session.user || null,
      initialCity: "",
      selectedMovie: null,
      selectedTheater: null
    });
  }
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
    req.session.otpExpiry = Date.now() + 5 * 60 * 1000;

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
    // maskedPhone: "+91 ******4321",
  });
};

exports.loginUser = async (req, res) => {
  try {
    const result = await authService.login(req.body);

    if (result.success) {

      // Idempotently ensure user has an initialized wallet
      walletService.getOrCreateWallet(result.user._id).catch((wErr) => {
        console.error("Wallet ensure error on login:", wErr);
      });

      const tempAdmin = req.session.admin;
      const tempManager = req.session.manager;

      req.session.regenerate((err) => {
        if (err) {
          console.log("Session regeneration error:", err);
          return res.redirect("/login");
        }

        if (tempAdmin) req.session.admin = tempAdmin;
        if (tempManager) req.session.manager = tempManager;

        req.session.user = {
          id: result.user._id,
          name: result.user.name,
          email: result.user.email,
          profileImage: result.user.profileImage || "",
        };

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

  } catch (error) {
    console.error("Login error:", error.message);

    return res.status(403).render("user/login", {
      error: error.message,
    });
  }
};



exports.getOtpVerify = (req, res) => {
  if (!req.session.userData || !req.session.otp) {
    return res.redirect("user/register");
  }

  res.render("user/otp-verify");
};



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

    if (!req.session.otp || Date.now() > req.session.otpExpiry) {
      return res.render("user/otp-verify", {
        error: "OTP has expired. Please request a new OTP.",
      });
    }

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

    // Automatically initialize user's wallet
    try {
      await walletService.getOrCreateWallet(newUser._id);
    } catch (walletErr) {
      console.error("Wallet initialization error on registration:", walletErr);
    }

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

exports.resendOTP = async (req, res) => {
    try {
        if (!req.session.userData) {
            return res.status(400).json({
                success: false,
                message: "Registration session expired. Please register again.",
            });
        }

        // Check resend cooldown
        if (Date.now() < req.session.otpResendAt) {
            return res.status(429).json({
                success: false,
                message: "Please wait before requesting another OTP.",
            });
        }

        const result = await authService.resendOTP(
            req.session.userData.email
        );

        // Replace the previous OTP
        req.session.otp = result.otp;

        // Reset OTP validity and resend cooldown
        req.session.otpExpiry = Date.now() + 5 * 60 * 1000;
        req.session.otpResendAt = Date.now() + 45 * 1000;

        return res.json({
            success: true,
            message: "A new OTP has been sent to your email.",
        });

    } catch (error) {
        console.error("Resend OTP error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to resend OTP. Please try again.",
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

    return res
      .status(HTTP_STATUS.INTERNAL_SERVER_ERROR)
      .render("user/reset-password", {
        error: MESSAGES.COMMON.SERVER_ERROR,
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

    // Idempotently ensure Google user has an initialized wallet
    walletService.getOrCreateWallet(req.user._id).catch((wErr) => {
      console.error("Wallet ensure error on Google login:", wErr);
    });

    req.session.save((err) => {
      if (err) console.log("Google callback session error:", err);
      res.redirect("/");
    });
  });
};

exports.loadProfile = async (req, res) => {
  try {
    const userId = req.session?.user?.id || req.session?.user?._id || req.user?._id;
    const user = await authService.getProfile(userId);

    if (!user) {
      return res.redirect("/user/login");
    }

    let wallet = null;
    try {
      wallet = await walletService.getWalletDetails(userId);
    } catch (wErr) {
      console.error("loadProfile wallet error:", wErr);
      wallet = { balancePaise: 0, balanceRupees: 0, currency: "INR", isActive: true };
    }

    res.render("user/profile", { user, wallet });
  } catch (error) {
    console.log(error);

    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).render("error");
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

    const result = await authService.verifyChangeEmailOtp(
      req.session,
      req.session.user.id,
      otp,
    );

    return res.status(HTTP_STATUS.OK).json(result);
  } catch (err) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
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
      return res.status(HTTP_STATUS.OK).json(result);
    });
  } catch (err) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,

      message: err.message,
    });
  }
};



// Helper to escape regex special characters
function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Helper to build city match regex (supporting alias in parentheses like "Calicut (Kozhikode)")

function buildCityRegex(cityName) {
  if (!cityName || typeof cityName !== "string") return null;
  const trimmed = cityName.trim();
  if (!trimmed) return null;

  const parenMatch = trimmed.match(/^(.*?)\s*\((.*?)\)$/);
  let aliases = [];
  if (parenMatch) {
    aliases = [parenMatch[1].trim(), parenMatch[2].trim()];
  } else {
    aliases = [trimmed];
  }

  const pattern = aliases.map((a) => `^${escapeRegex(a)}$`).join("|");
  return new RegExp(pattern, "i");
}



function isShowExpired(show, currentDateTime = new Date()) {
  if (!show || !show.showDate) return true;
  if (show.status && show.status !== "scheduled") return true;
  if (show.isDeleted) return true;

  const showDate = new Date(show.showDate);
  const now = new Date(currentDateTime);

  // Compare calendar days using UTC midnight values
  const showDayVal = Date.UTC(
    showDate.getUTCFullYear(),
    showDate.getUTCMonth(),
    showDate.getUTCDate(),
  );
  const nowDayVal = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );

  // Show date is strictly in the past — expired
  if (showDayVal < nowDayVal) return true;

  // Show date is today — check if the time has passed
  if (showDayVal === nowDayVal) {
    const timeStrToTest = show.endTime || show.startTime;
    if (timeStrToTest) {
      const showMins = parseTimeToMinutes(timeStrToTest);
      if (showMins !== null) {
        // Show times are stored as IST wall-clock strings.
        // Convert current UTC time to IST (UTC+5:30 = 330 minutes offset)
        // to compare apples-to-apples with the stored IST show time.
        const IST_OFFSET_MINS = 330; // UTC+5:30
        const nowUtcMins = now.getUTCHours() * 60 + now.getUTCMinutes();
        const nowIstMins = (nowUtcMins + IST_OFFSET_MINS) % (24 * 60);
        if (showMins <= nowIstMins) return true;
      }
    }
  }

  return false;
}

exports.getNearbyTheaters = async (req, res) => {
  try {
    const { lat, lng, city, state, movie, movieId } = req.query;

    // Optional movie-specific filtering
    const movieParam = movie || movieId;
    let targetMovie = null;
    let eligibleTheaterIds = null;

    if (movieParam && typeof movieParam === "string" && movieParam.trim()) {
      const trimmed = movieParam.trim();
      if (mongoose.Types.ObjectId.isValid(trimmed)) {
        targetMovie = await Movie.findById(trimmed).lean();
      }
      if (!targetMovie) {
        targetMovie = await Movie.findOne({
          title: new RegExp(`^${escapeRegex(trimmed)}$`, "i"),
          isActive: true,
        }).lean();
      }

      if (!targetMovie) {
        return res.json({
          success: true,
          filterType: "city",
          city: city ? city.trim() : "",
          count: 0,
          theaters: [],
          selectedMovie: null,
          movieNotFound: true,
        });
      }

      // Query Show collection for active, eligible, non-expired shows for this movie
      const now = new Date();
      const startOfToday = new Date(now);
      startOfToday.setUTCHours(0, 0, 0, 0);

      const candidateShows = await Show.find({
        movie: targetMovie._id,
        status: "scheduled",
        isDeleted: { $ne: true },
        showDate: { $gte: startOfToday },
      })
        .select("theater showDate startTime endTime status isDeleted")
        .lean();

      const nonExpiredShows = candidateShows.filter(
        (s) => !isShowExpired(s, now),
      );
      eligibleTheaterIds = [
        ...new Set(nonExpiredShows.map((s) => s.theater.toString())),
      ];

      // If no theaters are showing this movie, return empty list immediately
      if (eligibleTheaterIds.length === 0) {
        return res.json({
          success: true,
          filterType: "city",
          city: city ? city.trim() : req.session.selectedCity || "",
          count: 0,
          theaters: [],
          selectedMovie: {
            _id: targetMovie._id,
            title: targetMovie.title,
            poster: targetMovie.poster,
            rating: targetMovie.rating,
            genres: targetMovie.genres,
            runtime: targetMovie.runtime,
          },
        });
      }
    }

    // 1. If city is provided, or if no coordinates provided and session has a selected city
    const targetCity =
      city ||
      (!lat && !lng
        ? req.session.selectedCity ||
          req.session.userCity ||
          (req.session.user &&
            (req.session.user.selectedCity || req.session.user.userCity))
        : null);

    if (targetCity && typeof targetCity === "string" && targetCity.trim()) {
      const cityRegex = buildCityRegex(targetCity);
      const filter = {
        isDeleted: { $ne: true },
        isActive: true,
        status: "approved",
        city: cityRegex,
      };

      if (eligibleTheaterIds !== null) {
        filter._id = { $in: eligibleTheaterIds };
      }

      if (state && typeof state === "string" && state.trim()) {
        filter.state = new RegExp(`^${escapeRegex(state.trim())}$`, "i");
      }

      const theaters = await Theater.find(filter)
        .select(
          "name address city state location pincode phone facilities banner",
        )
        .sort({ name: 1 })
        .lean();

      return res.json({
        success: true,
        filterType: "city",
        city: targetCity.trim(),
        count: theaters.length,
        theaters,
        selectedMovie: targetMovie
          ? {
              _id: targetMovie._id,
              title: targetMovie.title,
              poster: targetMovie.poster,
              rating: targetMovie.rating,
              genres: targetMovie.genres,
              runtime: targetMovie.runtime,
            }
          : null,
      });
    }

    // 2. If coordinates are explicitly provided (e.g. Detect Location button)
    if (lat && lng) {
      const latitude = parseFloat(lat);
      const longitude = parseFloat(lng);

      if (isNaN(latitude) || isNaN(longitude)) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: MESSAGES.AUTH.INVALID_COORDINATES,
        });
      }

      const geoQuery = {
        isDeleted: { $ne: true },
        isActive: true,
        status: "approved",
      };

      if (eligibleTheaterIds !== null) {
        geoQuery._id = {
          $in: eligibleTheaterIds.map((id) => new mongoose.Types.ObjectId(id)),
        };
      }

      const theaters = await Theater.aggregate([
        {
          $geoNear: {
            near: {
              type: "Point",
              coordinates: [longitude, latitude],
            },
            distanceField: "distance",
            maxDistance: 25000, // 25km
            spherical: true,
            query: geoQuery,
          },
        },
        {
          $project: {
            name: 1,
            address: 1,
            city: 1,
            state: 1,
            location: 1,
            banner: 1,
            distance: { $divide: ["$distance", 1000] }, // meters → km
          },
        },
        {
          $sort: { distance: 1 }, // nearest first
        },
      ]);

      return res.status(HTTP_STATUS.OK).json({
        success: true,
        filterType: "coordinates",
        count: theaters.length,
        theaters,
        selectedMovie: targetMovie
          ? {
              _id: targetMovie._id,
              title: targetMovie.title,
              poster: targetMovie.poster,
              rating: targetMovie.rating,
              genres: targetMovie.genres,
              runtime: targetMovie.runtime,
            }
          : null,
      });
    }

    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: MESSAGES.AUTH.SELECT_CITY_OR_COORDS,
    });
  } catch (err) {
    console.error("getNearbyTheaters error:", err);
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: MESSAGES.COMMON.SERVER_ERROR,
    });
  }
};

exports.getTheaterShows = async (req, res) => {
  try {
    const { theaterId } = req.params;
    const { movie, movieId, date } = req.query;

    if (!theaterId || !mongoose.Types.ObjectId.isValid(theaterId)) {
      return res
        .status(HTTP_STATUS.BAD_REQUEST)
        .json({ success: false, message: MESSAGES.THEATER.INVALID_ID });
    }

    const theater = await Theater.findOne({
      _id: theaterId,
      status: "approved",
      isActive: true,
      isDeleted: { $ne: true },
    })
      .select("name address city state banner facilities phone")
      .lean();

    if (!theater) {
      return res
        .status(HTTP_STATUS.NOT_FOUND)
        .json({
          success: false,
          message: MESSAGES.AUTH.THEATER_NOT_FOUND_OR_UNAVAILABLE,
        });
    }

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setUTCHours(0, 0, 0, 0);

    const query = {
      theater: theaterId,
      status: "scheduled",
      isDeleted: { $ne: true },
      showDate: { $gte: startOfToday },
    };

    // Filter by movie if provided
    const movieParam = movie || movieId;
    let targetMovie = null;
    if (movieParam && typeof movieParam === "string" && movieParam.trim()) {
      const trimmed = movieParam.trim();
      if (mongoose.Types.ObjectId.isValid(trimmed)) {
        targetMovie = await Movie.findById(trimmed).lean();
      }
      if (!targetMovie) {
        targetMovie = await Movie.findOne({
          title: new RegExp(`^${escapeRegex(trimmed)}$`, "i"),
          isActive: true,
        }).lean();
      }
      if (targetMovie) {
        query.movie = targetMovie._id;
      }
    }

    if (date) {
      const { startOfDay, endOfDay } = getDateBounds(date);
      query.showDate = { $gte: startOfDay, $lte: endOfDay };
    }

    const rawShows = await Show.find(query)
      .populate("movie", "title poster rating genres runtime language certification")
      .populate("screen", "name screenType totalSeats")
      .sort({ showDate: 1, startTime: 1 })
      .lean();

    // Filter out shows on today's date that have already passed
    const eligibleShows = rawShows
      .filter((s) => !isShowExpired(s, now))
      .map((s) => ({
        _id: s._id,
        showDate: s.showDate,
        startTime: formatTime12h(s.startTime),
        endTime: formatTime12h(s.endTime),
        rawStartTime: s.startTime,
        rawEndTime: s.endTime,
        ticketPrice: s.ticketPrice,
        status: s.status,
        screen: s.screen
          ? {
              _id: s.screen._id,
              name: s.screen.name,
              screenType: s.screen.screenType,
            }
          : null,
        movie: s.movie
          ? {
              _id: s.movie._id,
              title: s.movie.title,
              poster: s.movie.poster,
              rating: s.movie.rating,
              runtime: s.movie.runtime,
              genres: s.movie.genres,
              language: s.movie.language,
              certification: s.movie.certification,
            }
          : null,
      }));

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      theater,
      selectedMovie:
        targetMovie || (eligibleShows[0] ? eligibleShows[0].movie : null),
      count: eligibleShows.length,
      shows: eligibleShows,
    });
  } catch (err) {
    console.error("getTheaterShows error:", err);
    return res
      .status(HTTP_STATUS.INTERNAL_SERVER_ERROR)
      .json({ success: false, message: MESSAGES.SHOW.FETCH_SHOWTIMES_FAILED });
  }
};


exports.loadTheaterShowsPage = async (req, res) => {
  try {
    const { theaterId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(theaterId)) {
      return res.status(400).render("404");
    }

    const theater = await Theater.findOne({
      _id: theaterId,
      status: "approved",
      isActive: true,
      isDeleted: { $ne: true },
    })
      .select("name address city state banner facilities phone")
      .lean();

    if (!theater) {
      return res.status(404).render("404");
    }

    return res.render("user/nearby-theaters", {
      user: req.session.user || null,
      selectedMovie: null,
      selectedTheater: theater,
    });

  } catch (error) {
    console.error("loadTheaterShowsPage error:", error);
    return res.status(500).render("500");
  }
};

exports.getSessionStatus = async (req, res) => {
  try {
    const userId = req.session?.user?.id || req.session?.user?._id || req.user?._id;
    if (!userId) {
      return res.status(200).json({
        authenticated: false,
        isBlocked: false,
      });
    }

    const user = await User.findById(userId).select("isBlocked").lean();
    if (!user) {
      if (req.session) delete req.session.user;
      if (req.logout) {
        return req.logout({ keepSessionInfo: true }, () => {
          return res.status(200).json({
            authenticated: false,
            isBlocked: false,
          });
        });
      }
      return res.status(200).json({
        authenticated: false,
        isBlocked: false,
      });
    }

    if (user.isBlocked) {
      if (req.session) delete req.session.user;
      const blockedMsg = MESSAGES.AUTH.USER_BLOCKED;
      const payload = {
        authenticated: false,
        isBlocked: true,
        message: blockedMsg,
        redirectUrl: `/login?error=${encodeURIComponent(blockedMsg)}`,
      };

      if (req.logout) {
        return req.logout({ keepSessionInfo: true }, () => {
          return res.status(403).json(payload);
        });
      }
      return res.status(403).json(payload);
    }

    return res.status(200).json({
      authenticated: true,
      isBlocked: false,
    });
  } catch (error) {
    console.error("getSessionStatus error:", error);
    return res.status(500).json({
      authenticated: false,
      isBlocked: false,
    });
  }
};