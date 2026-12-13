const {
    connectTestDB,
    disconnectTestDB
} = require("./database");

beforeAll(async () => {
    await connectTestDB();
});

afterAll(async () => {
    await disconnectTestDB();
});