const Manager = require("../models/manager");
const User = require("../models/user");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");


const checkBlocked = (role = "manager") => {
  return async (req, res, next) => {
    try {
      let sessionEntity = null;
      let Model = null;
      let loginUrl = "/manager/login";
      const blockedMessage = MESSAGES.AUTH.ACCOUNT_BLOCKED;

      if (role === "manager") {
        sessionEntity = req.session?.manager;
        Model = Manager;
        loginUrl = "/manager/login";
      } else if (role === "user") {
        sessionEntity = req.session?.user || (req.user ? { id: req.user._id } : null);
        Model = User;
        loginUrl = "/login";
      }

      // If no active session for this role on this route, continue to next middleware
      if (!sessionEntity || !sessionEntity.id) {
        return next();
      }

      // Fetch fresh record from DB using session ID
      const account = await Model.findById(sessionEntity.id);

      // If account no longer exists
      if (!account) {
        if (role === "manager") {
          delete req.session.manager;
        } else if (role === "user") {
          delete req.session.user;
          if (req.logout) req.logout({ keepSessionInfo: true }, () => {});
        }

        return req.session.save(() => {
          if (req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"))) {
            return res.status(HTTP_STATUS.UNAUTHORIZED).json({
              success: false,
              message: MESSAGES.AUTH.ACCOUNT_NOT_FOUND,
              redirectUrl: loginUrl,
            });
          }
          return res.redirect(`${loginUrl}?error=${encodeURIComponent(MESSAGES.AUTH.ACCOUNT_NOT_FOUND)}`);
        });
      }

      // If account is blocked by admin
      if (account.isBlocked === true) {
        if (role === "manager") {
          delete req.session.manager;
        } else if (role === "user") {
          delete req.session.user;
          if (req.logout) req.logout({ keepSessionInfo: true }, () => {});
        }

        return req.session.save(() => {
          if (req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"))) {
            return res.status(HTTP_STATUS.FORBIDDEN).json({
              success: false,
              isBlocked: true,
              message: blockedMessage,
              redirectUrl: `${loginUrl}?error=${encodeURIComponent(blockedMessage)}`,
            });
          }

          return res.redirect(`${loginUrl}?error=${encodeURIComponent(blockedMessage)}`);
        });
      }

      // Manager is active and not blocked
      next();
    } catch (error) {
      console.error(`Error in checkBlocked (${role}):`, error);
      next(error);
    }
  };
};

const checkManagerBlocked = checkBlocked("manager");
const checkUserBlocked = checkBlocked("user");

module.exports = {
  checkBlocked,
  checkManagerBlocked,
  checkUserBlocked,
};
