require("dotenv/config");
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const User = require("../src/models/user");
const Manager = require("../src/models/manager");
const Movie = require("../src/models/movies");
const Theater = require("../src/models/theater");
const Offer = require("../src/models/offer");
const cloudinaryService = require("../src/services/cloudinaryService");

const UPLOADS_ROOT = path.join(__dirname, "../src/public/uploads");
const DRY_RUN = process.argv.includes("--dry-run");

function isRemoteOrAlreadyMigrated(value, publicId) {
  if (!value || typeof value !== "string") return true;
  if (publicId && String(publicId).trim()) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return true;
  return false;
}

function resolveLocalFilePath(storedValue, defaultSubdir = "") {
  const raw = String(storedValue || "").trim();
  if (raw.startsWith("/uploads/")) {
    const rel = raw.replace(/^\/uploads\//, "");
    return path.join(UPLOADS_ROOT, rel);
  }
  if (defaultSubdir) {
    const candidate = path.join(UPLOADS_ROOT, defaultSubdir, path.basename(raw));
    if (fs.existsSync(candidate)) return candidate;
  }
  return path.join(UPLOADS_ROOT, path.basename(raw));
}

async function migrateField({
  modelName,
  doc,
  urlField,
  publicIdField,
  folder,
  resourceType = "image",
  defaultSubdir = "",
  stats,
}) {
  const currentVal = doc[urlField];
  const currentPubId = doc[publicIdField];

  if (isRemoteOrAlreadyMigrated(currentVal, currentPubId)) {
    stats.skipped++;
    return false;
  }

  const localPath = resolveLocalFilePath(currentVal, defaultSubdir);
  if (!fs.existsSync(localPath)) {
    stats.missing++;
    console.warn(`[MISSING] ${modelName} ${doc._id} (${urlField}): ${localPath}`);
    return false;
  }

  const deterministicPublicId = `migrated-${modelName.toLowerCase()}-${urlField}-${doc._id}`;
  if (DRY_RUN) {
    stats.migrated++;
    console.log(`[DRY-RUN] Would upload ${localPath} -> ${folder}/${deterministicPublicId} (${resourceType})`);
    return false;
  }

  const result = await cloudinaryService.uploadLocalFile(localPath, {
    folder,
    publicId: deterministicPublicId,
    resourceType,
  });

  doc[urlField] = result.secure_url;
  doc[publicIdField] = result.public_id;
  stats.migrated++;
  console.log(`[MIGRATED] ${modelName} ${doc._id} (${urlField}) -> ${result.public_id}`);
  return true;
}

async function runMigration() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    throw new Error("MONGO_URI is required in environment variables.");
  }

  await mongoose.connect(mongoUri);
  console.log(`Connected to MongoDB. Dry run: ${DRY_RUN}`);

  const stats = { migrated: 0, skipped: 0, missing: 0, errors: 0 };

  const tasks = [
    {
      modelName: "User",
      Model: User,
      fields: [
        { urlField: "profileImage", publicIdField: "profileImagePublicId", folder: "goldenframes/profiles", defaultSubdir: "profiles" },
      ],
    },
    {
      modelName: "Manager",
      Model: Manager,
      fields: [
        { urlField: "profileImage", publicIdField: "profileImagePublicId", folder: "goldenframes/profiles", defaultSubdir: "profiles" },
      ],
    },
    {
      modelName: "Movie",
      Model: Movie,
      fields: [
        { urlField: "poster", publicIdField: "posterPublicId", folder: "goldenframes/movies", defaultSubdir: "movies" },
        { urlField: "backdrop", publicIdField: "backdropPublicId", folder: "goldenframes/movies", defaultSubdir: "movies" },
      ],
    },
    {
      modelName: "Theater",
      Model: Theater,
      fields: [
        { urlField: "banner", publicIdField: "bannerPublicId", folder: "goldenframes/theaters", defaultSubdir: "" },
        { urlField: "license", publicIdField: "licensePublicId", folder: "goldenframes/documents", resourceType: "raw", defaultSubdir: "" },
      ],
    },
    {
      modelName: "Offer",
      Model: Offer,
      fields: [
        { urlField: "image", publicIdField: "imagePublicId", folder: "goldenframes/offers", defaultSubdir: "offers" },
      ],
    },
  ];

  for (const group of tasks) {
    const docs = await group.Model.find();
    for (const doc of docs) {
      let dirty = false;
      for (const f of group.fields) {
        try {
          const changed = await migrateField({
            modelName: group.modelName,
            doc,
            ...f,
            stats,
          });
          if (changed) dirty = true;
        } catch (err) {
          stats.errors++;
          console.error(`[ERROR] ${group.modelName} ${doc._id} (${f.urlField}):`, err.message);
        }
      }
      if (dirty && !DRY_RUN) {
        await doc.save();
      }
    }
  }

  console.log("Migration Summary:", stats);
  await mongoose.disconnect();
}

runMigration().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
