const cloudinary = require("../config/cloudinary");

/**
 * Upload an in-memory Multer file buffer to Cloudinary using upload_stream.
 *
 * @param {Buffer} buffer
 * @param {Object} options
 * @param {string} options.folder
 * @param {string} [options.publicId]
 * @param {"image"|"raw"|"video"|"auto"} [options.resourceType="image"]
 * @returns {Promise<{ secure_url: string, public_id: string, resource_type: string }>}
 */
function uploadBuffer(buffer, { folder, publicId, resourceType = "image" } = {}) {
  return new Promise((resolve, reject) => {
    if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
      return reject(new Error("Empty or invalid file buffer for Cloudinary upload."));
    }
    if (!folder) {
      return reject(new Error("Cloudinary target folder is required."));
    }

    const uploadOptions = {
      folder,
      resource_type: resourceType,
    };
    if (publicId) {
      uploadOptions.public_id = publicId;
    }

    const stream = cloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
      if (error) return reject(error);
      if (!result || !result.secure_url || !result.public_id) {
        return reject(new Error("Cloudinary upload returned an incomplete response."));
      }
      resolve(result);
    });

    stream.end(buffer);
  });
}

/**
 * Upload a local file from disk to Cloudinary (used by migration scripts).
 */
async function uploadLocalFile(filePath, { folder, publicId, resourceType = "image" } = {}) {
  const options = {
    folder,
    resource_type: resourceType,
  };
  if (publicId) {
    options.public_id = publicId;
  }
  return cloudinary.uploader.upload(filePath, options);
}

/**
 * Safely delete a single Cloudinary asset by public_id.
 * Swallows errors and logs so cleanup never crashes primary request flows.
 */
async function deleteAsset(publicId, { resourceType = "image" } = {}) {
  if (!publicId || typeof publicId !== "string" || !publicId.trim()) {
    return null;
  }
  try {
    return await cloudinary.uploader.destroy(publicId.trim(), {
      resource_type: resourceType,
    });
  } catch (err) {
    console.error(`Cloudinary destroy failed for ${publicId} (${resourceType}):`, err.message);
    return null;
  }
}

/**
 * Safely delete multiple Cloudinary assets (used for rollback on DB save failure
 * or cleanup on record deletion).
 */
async function deleteAssets(assets = []) {
  const tasks = [];
  for (const item of assets) {
    if (item && item.publicId) {
      tasks.push(deleteAsset(item.publicId, { resourceType: item.resourceType || "image" }));
    }
  }
  if (tasks.length === 0) return [];
  return Promise.all(tasks);
}

/**
 * Resolve a stored URL or legacy local filename into a browser-accessible URL.
 */
function resolveAssetUrl(storedValue, legacyPrefix = "/uploads/") {
  if (!storedValue || !String(storedValue).trim()) return null;
  const raw = String(storedValue).trim();
  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/")) {
    return raw;
  }
  return `${legacyPrefix}${raw}`;
}

module.exports = {
  uploadBuffer,
  uploadLocalFile,
  deleteAsset,
  deleteAssets,
  resolveAssetUrl,
};
