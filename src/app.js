const express = require("express");
const path = require("path");
const MongoStore = require("connect-mongo").default;
const session = require("express-session");
const cookieParser = require("cookie-parser");
const app = express()
const passport = require("./config/passport");
const authRoutes = require("./routes/authRoutes");
const adminRoutes = require("./routes/adminRoutes");
const managerRoutes = require("./routes/managerRoutes");
const scannerRoutes = require("./routes/scannerRoutes");
const apiRoutes = require("./routes/apiRoutes");
const authController = require("./controllers/authController");
const { checkManagerBlocked, checkUserBlocked } = require("./middleware/checkBlocked");
const nocache = require("nocache");
const multer = require("multer");

app.use(nocache());
app.use(cookieParser());




if (process.env.NODE_ENV === "production") {
    app.set("trust proxy", 1);
}

app.use(session({
    name: "goldenframes.sid",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,

    store: MongoStore.create({
        mongoUrl: process.env.MONGODB_URI,
        collectionName: "sessions",
        ttl: 14 * 24 * 60 * 60,
        autoRemove: "native"
    }),

    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 1000 * 60 * 60 * 24
    }
}));

app.use((req, res, next) => {

    res.locals.user = req.session.user || null;

    res.locals.admin = req.session.admin || null;

    res.locals.manager = req.session.manager || null;

    next();

});

// Role sessions are stored under req.session.user / req.session.admin / req.session.manager.
// All three are already exposed as res.locals above — no extra hydration needed.


app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    next();
});



// Middleware
app.use(express.json({
    verify: (req, res, buf) => {
        req.rawBody = buf;
    }
}));
app.use(express.urlencoded({ extended: true }));


app.use(passport.initialize());
app.use(passport.session());



app.use("/admin", adminRoutes);
app.use("/manager", checkManagerBlocked, managerRoutes);
app.use("/scanner", scannerRoutes);
app.use("/api", apiRoutes);



// Static files
app.use('/uploads', express.static(path.join(__dirname, 'public/uploads')));
app.use(express.static(path.join(__dirname, "public")));



// EJS engine setup
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Routes
// app.use("/", authController.loadHome);
app.use("/", authRoutes);


// Test Route / Redirect
app.get("/", (req, res) => {
    res.redirect("/user/home");
});


// Centralized upload error handling
app.use((err, req, res, next) => {

    // Handle Multer errors
    if (err instanceof multer.MulterError) {

        if (err.code === "LIMIT_FILE_SIZE") {
            return res.status(413).json({
                success: false,
                message: "File is too large. Please choose a smaller file."
            });
        }

        if (err.code === "LIMIT_UNEXPECTED_FILE") {
            return res.status(400).json({
                success: false,
                message: "Unexpected file uploaded."
            });
        }

        return res.status(400).json({
            success: false,
            message: "File upload failed. Please try again."
        });
    }

    next(err);
});


module.exports = app;

