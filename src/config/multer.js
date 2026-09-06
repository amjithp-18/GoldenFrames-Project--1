const multer = require("multer");
const path = require("path");

const storage = multer.diskStorage({

    destination: function (req, file, cb) {

        cb(null, "src/public/uploads/profiles");

    },

    filename: function (req, file, cb) {

        const uniqueName = Date.now() + path.extname(file.originalname);

        cb(null, uniqueName);

    }

});

const fileFilter = (req, file, cb) => {

    if (file.mimetype.startsWith("image/")) {

        cb(null, true);

    } else {

        cb(new Error("Only image files are allowed."), false);

    }

};

const upload = multer({
    storage,
    fileFilter
});

const theaterStorage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, "src/public/uploads");
    },
    filename: function (req, file, cb) {
        const uniqueName = Date.now() + path.extname(file.originalname);
        cb(null, uniqueName);
    }
});

const theaterFileFilter = (req, file, cb) => {
    if (file.fieldname === "banner") {
        if (file.mimetype.startsWith("image/")) {
            cb(null, true);
        } else {
            cb(new Error("Banner must be an image file."), false);
        }
    } else if (file.fieldname === "license") {
        if (file.mimetype === "application/pdf") {
            cb(null, true);
        } else {
            cb(new Error("License must be a PDF file."), false);
        }
    } else {
        cb(null, true);
    }
};

const theaterUpload = multer({
    storage: theaterStorage,
    fileFilter: theaterFileFilter
});

module.exports = upload;
module.exports.theaterUpload = theaterUpload;