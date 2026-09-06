const User = require("../models/user");

const isLogin = async (req, res, next) => {
  // Check standard user session OR passport google session
  const userId = req.session.user?.id || req.user?._id;

  if (!userId) {
    return res.redirect("/login");
  }

  const user = await User.findById(userId);

  if (!user) {
    delete req.session.user;
    if (req.logout) {
      req.logout({ keepSessionInfo: true }, (err) => {
        return res.redirect("/login");
      });
    } else {
      return res.redirect("/login");
    }
  }

  if (user.isBlocked) {
    delete req.session.user;
    if (req.logout) {
      req.logout({ keepSessionInfo: true }, (err) => {
        return res.redirect("/login?error=Your account has been restricted. Please contact support.");
      });
    } else {
      return res.redirect("/login?error=Your account has been restricted. Please contact support.");
    }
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
