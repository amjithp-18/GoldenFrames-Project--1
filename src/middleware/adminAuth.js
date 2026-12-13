const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

exports.isAdminLogin = (req, res, next) => {
    if (req.session.admin) {
        return next();
    }

    if (req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"))) {
        return res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, message: MESSAGES.AUTH.ADMIN_AUTH_REQUIRED });
    }

    return res.redirect("/admin/login");
};

exports.isAdminLogout = (req, res, next) => {
    if (req.session.admin) {
        return res.redirect("/admin/dashboard");
    }

    next();
};
