const User = require("../models/user");
const MESSAGES = require("../constants/messages");

const isLogin = async (req, res, next) => {
  // Check standard user session OR passport google session
  const userId = req.session.user?.id || req.user?._id;

  const isApi = req.xhr || (req.headers.accept && req.headers.accept.includes("application/json")) || req.baseUrl?.startsWith("/api") || req.path?.startsWith("/api");

  if (!userId) {
    if (isApi) {
      return res.status(401).json({
        success: false,
        message: "Please log in to continue",
        redirectUrl: "/login",
      });
    }
    return res.redirect("/login");
  }

  const user = await User.findById(userId);

  if (!user) {
    delete req.session.user;
    if (req.logout) {
      req.logout({ keepSessionInfo: true }, (err) => {
        if (isApi) {
          return res.status(401).json({
            success: false,
            message: "User session expired. Please log in again.",
            redirectUrl: "/login",
          });
        }
        return res.redirect("/login");
      });
    } else {
      if (isApi) {
        return res.status(401).json({
          success: false,
          message: "User session expired. Please log in again.",
          redirectUrl: "/login",
        });
      }
      return res.redirect("/login");
    }
    return;
  }

  if (user.isBlocked) {
    delete req.session.user;
    const blockedMsg = MESSAGES.AUTH.USER_BLOCKED;
    if (req.logout) {
      req.logout({ keepSessionInfo: true }, (err) => {
        if (isApi) {
          return res.status(403).json({
            success: false,
            isBlocked: true,
            message: blockedMsg,
            redirectUrl: `/login?error=${encodeURIComponent(blockedMsg)}`,
          });
        }
        return res.redirect(`/login?error=${encodeURIComponent(blockedMsg)}`);
      });
    } else {
      if (isApi) {
        return res.status(403).json({
          success: false,
          isBlocked: true,
          message: blockedMsg,
          redirectUrl: `/login?error=${encodeURIComponent(blockedMsg)}`,
        });
      }
      return res.redirect(`/login?error=${encodeURIComponent(blockedMsg)}`);
    }
    return;
  }

  // Ensure req.session.user exists for Google users to act like normal users
  if (!req.session.user && req.user) {
    req.session.user = {
      id: req.user._id,
      name: req.user.name || "",
      email: req.user.email || "",
      profileImage: req.user.profileImage || "",
    };
  }

  next();
};

const isLogout = (req, res, next) => {
  if (req.session.user || req.user) {
    return res.redirect("/");
  }

  next();
};

module.exports = {
  isLogin,
  isLogout,
};
