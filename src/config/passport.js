const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;

const User = require("../models/user");
const Manager = require("../models/manager");

// passport.use(
//     "google-user",
//     new GoogleStrategy(
//         {
//             clientID: process.env.GOOGLE_CLIENT_ID,
//             clientSecret: process.env.GOOGLE_CLIENT_SECRET,
//             callbackURL: "http://localhost:3000/auth/google/callback"
//         },
//         async (accessToken, refreshToken, profile, done) => {

//             const email = profile.emails[0].value;

//             let user = await User.findOne({ email });

//             if (!user) {
//                 user = await User.create({
//                     name: profile.displayName,
//                     email,
//                     googleId: profile.id,
//                     authProvider: "google",
//                     isVerified: true
//                 });
//             }

//             return done(null, user);
//         }
//     )
// );
passport.use(
  "google-user",
  new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: "http://localhost:3000/auth/google/callback"
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        const email = profile.emails[0].value;

        let user = await User.findOne({ email });

        if (!user) {
          user = await User.create({
            name: profile.displayName,
            email,
            googleId: profile.id,
            authProvider: "google",
            isVerified: true
          });
        }

        // Check whether the account is blocked
        if (user.isBlocked) {
          return done(null, false, {
            message: "Your account has been blocked by the administrator."
          });
        }

        

        return done(null, user);

      } catch (error) {
        return done(error, null);
      }
    }
  )
);

passport.use(
    "google-manager",
    new GoogleStrategy(
        {
            clientID: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            callbackURL: "http://localhost:3000/manager/auth/google/callback"
        },
        async (accessToken, refreshToken, profile, done) => {

            const email = profile.emails[0].value;

            let manager = await Manager.findOne({ email });

            if (!manager) {
                manager = await Manager.create({
                    name: profile.displayName,
                    email,
                    googleId: profile.id,
                    authProvider: "google",
                    isVerified: true
                });
            }

            return done(null, manager);
        }
    )
);



passport.serializeUser((user, done) => {
  done(null, user._id);
});

passport.deserializeUser(async (id, done) => {
  try {
    const user = await User.findById(id);
    done(null, user);
  } catch (error) {
    done(error, null);
  }
});

module.exports = passport; 