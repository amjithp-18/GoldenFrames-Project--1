exports.isAdminLogin = (req, res, next) => {

    if (req.session.admin) {
        return next();
    }

    return res.redirect("/admin/login");
};

exports.isAdminLogout = (req, res, next) => {

    if (req.session.admin) {
        return res.redirect("/admin/dashboard");
    }

    next();
};

