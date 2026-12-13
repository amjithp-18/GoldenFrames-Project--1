const Manager = require("../models/manager");
const HTTP_STATUS = require("../constants/statusCodes");
const MESSAGES = require("../constants/messages");

const isLogin = async (req, res, next) => {
    const isApi =
        req.xhr ||
        (req.headers.accept && req.headers.accept.includes("application/json")) ||
        (req.path && req.path.includes("/api"));

    if (!req.session.manager) {
        if (isApi) {
            return res.status(HTTP_STATUS.UNAUTHORIZED).json({
                success: false,
                message: "Session expired. Please log in again.",
                redirectUrl: "/manager/login"
            });
        }
        return res.redirect("/manager/login");
    }

    const manager = await Manager.findById(req.session.manager.id);

    if (!manager) {
        // Only remove the manager key — never destroy the whole session
        delete req.session.manager;
        if (isApi) {
            return res.status(HTTP_STATUS.UNAUTHORIZED).json({
                success: false,
                message: "Session expired. Please log in again.",
                redirectUrl: "/manager/login"
            });
        }
        return res.redirect("/manager/login");
    }

    if (manager.isBlocked) {
        delete req.session.manager;
        return req.session.save(() => {
            const blockedMessage = MESSAGES.AUTH.ACCOUNT_BLOCKED;
            if (req.xhr || (req.headers.accept && req.headers.accept.includes("application/json"))) {
                return res.status(HTTP_STATUS.FORBIDDEN).json({
                    success: false,
                    isBlocked: true,
                    message: blockedMessage,
                    redirectUrl: "/manager/login?error=" + encodeURIComponent(blockedMessage)
                });
            }
            return res.redirect(
                "/manager/login?error=" + encodeURIComponent(blockedMessage)
            );
        });
    }

    next();
};

const isLogout = (req, res, next) => {
    if (req.session.manager) {
        return res.redirect("/manager/dashboard");
    }

    next();
};

module.exports = {
    isLogin,
    isLogout
};