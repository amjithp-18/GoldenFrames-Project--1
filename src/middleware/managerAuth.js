const Manager = require("../models/manager");

const isLogin = async (req, res, next) => {

    if (!req.session.manager) {
        return res.redirect("/manager/login");
    }

    const manager = await Manager.findById(req.session.manager.id);

    if (!manager) {
        // Only remove the manager key — never destroy the whole session
        delete req.session.manager;
        return res.redirect("/manager/login");
    }

    if (manager.isBlocked) {
        // Only remove the manager key — never destroy the whole session
        delete req.session.manager;
        return res.redirect(
            "/manager/login?error=Your account has been blocked. Please contact the administrator."
        );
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