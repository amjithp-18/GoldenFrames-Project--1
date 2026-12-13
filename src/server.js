// const dns = require("node:dns");
// dns.setServers(["8.8.8.8", "8.8.4.4"]);

// const dotenv = require("dotenv");
// dotenv.config();


// const connectDB = require("./config/db");
// const app = require("./app");
// const financeService = require("./services/financeService");

// connectDB();

// // Periodically mark past scheduled shows as completed and unlock pending theater earnings
// const SHOW_SYNC_INTERVAL_MS = 5 * 60 * 1000;
// setTimeout(() => {
//   financeService.syncCompletedShowsAndReleaseEarnings().catch((err) => {
//     console.error("Initial show completion sync error:", err.message);
//   });
// }, 5000);
// setInterval(() => {
//   financeService.syncCompletedShowsAndReleaseEarnings().catch((err) => {
//     console.error("Scheduled show completion sync error:", err.message);
//   });
// }, SHOW_SYNC_INTERVAL_MS);

// const PORT = process.env.PORT || 3000;

// app.listen(PORT, () => {
//     console.log(`Server running on port ${PORT}`);
// });

const dns = require("node:dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);

require("dotenv").config();

const connectDB = require("./config/db");
const app = require("./app");
const financeService = require("./services/financeService");

// Periodically mark past scheduled shows as completed
// and release pending theater earnings.
const SHOW_SYNC_INTERVAL_MS = 5 * 60 * 1000;

const startServer = async () => {
    try {
        // Wait until MongoDB connects successfully.
        await connectDB();

        const PORT = process.env.PORT || 3000;

        // Start Express only after database connection.
        app.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });

        // Initial finance synchronisation.
        setTimeout(() => {
            financeService.syncCompletedShowsAndReleaseEarnings().catch((err) => {
                console.error("Initial show completion sync error:", err.message);
            });
        }, 5000);

        // Recurring finance synchronisation.
        setInterval(() => {
            financeService.syncCompletedShowsAndReleaseEarnings().catch((err) => {
                console.error("Scheduled show completion sync error:", err.message);
            });
        }, SHOW_SYNC_INTERVAL_MS);

    } catch (error) {
        console.error("Application startup failed:", error.message);
        process.exit(1);
    }
};

startServer();