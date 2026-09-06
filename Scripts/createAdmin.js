require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const Admin = require("../src/models/admin");

const connectDB = require("../src/config/db");

connectDB();

async function createAdmin() {
    try {
        const existingAdmin = await Admin.findOne({
            email: "admingoldenframes@gmail.com"
        });

        if (existingAdmin) {
            console.log("Admin already exists.");
            process.exit();
        }
       
        const hashedPassword = await bcrypt.hash("Admin@123", 10);

        await Admin.create({
            email: "admingoldenframes@gmail.com",
            password: hashedPassword
        });

        console.log("Admin created successfully.");
        process.exit();

    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}

createAdmin();