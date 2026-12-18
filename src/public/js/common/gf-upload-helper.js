(function (root) {
  'use strict';

  var MB = 1024 * 1024;
  var LIMITS = {
    theaterBanner: 10 * MB,
    theaterLicense: 10 * MB,
    offerBanner: 5 * MB,
    combinedRequest: 20 * MB
  };

  function validateUploadFile(file, options) {
    if (!file) {
      return { valid: true };
    }

    var opts = options || {};
    var kind = opts.kind || 'image';
    var maxBytes = typeof opts.maxBytes === 'number' ? opts.maxBytes : LIMITS.theaterBanner;
    var mime = typeof file.type === 'string' ? file.type.toLowerCase() : '';

    if (kind === 'image') {
      if (!mime || mime.indexOf('image/') !== 0) {
        return {
          valid: false,
          reason: 'type',
          message: opts.typeMessage || 'Please select a valid image file (JPG, PNG, WEBP).'
        };
      }
    } else if (kind === 'pdf') {
      if (mime !== 'application/pdf') {
        return {
          valid: false,
          reason: 'type',
          message: opts.typeMessage || 'Please select a valid PDF document.'
        };
      }
    }

    if (typeof file.size === 'number' && file.size > maxBytes) {
      return {
        valid: false,
        reason: 'size',
        message: opts.sizeMessage || 'The selected file is too large.'
      };
    }

    return { valid: true };
  }

  function validateCombinedUploadSize(files, maxBytes, message) {
    var limit = typeof maxBytes === 'number' ? maxBytes : LIMITS.combinedRequest;
    var list = Array.isArray(files) ? files : [];
    var totalBytes = 0;

    for (var i = 0; i < list.length; i++) {
      var f = list[i];
      if (f && typeof f.size === 'number') {
        totalBytes += f.size;
      }
    }

    if (totalBytes > limit) {
      return {
        valid: false,
        totalBytes: totalBytes,
        message: message || 'Combined upload size exceeds the 20 MB limit. Please choose smaller files.'
      };
    }

    return { valid: true, totalBytes: totalBytes };
  }

  async function parseUploadResponse(response, options) {
    var opts = options || {};
    var tooLargeMessage = opts.tooLargeMessage || 'The uploaded file is too large. Please select a smaller file.';
    var fallbackErrorMessage = opts.fallbackErrorMessage || 'An unexpected server error occurred. Please try again.';

    if (!response) {
      return {
        ok: false,
        status: 0,
        isTooLarge: false,
        data: null,
        message: fallbackErrorMessage
      };
    }

    // Handle Nginx / reverse-proxy 413 Payload Too Large before any JSON parsing
    if (response.status === 413) {
      return {
        ok: false,
        status: 413,
        isTooLarge: true,
        data: null,
        message: tooLargeMessage
      };
    }

    var contentType = '';
    if (response.headers && typeof response.headers.get === 'function') {
      contentType = response.headers.get('content-type') || '';
    }

    if (contentType.toLowerCase().indexOf('application/json') !== -1) {
      try {
        var data = await response.json();
        return {
          ok: Boolean(response.ok),
          status: response.status,
          isTooLarge: false,
          data: data,
          message:
            (data && (data.message || data.error)) ||
            (response.ok ? '' : fallbackErrorMessage)
        };
      } catch (err) {
        return {
          ok: false,
          status: response.status,
          isTooLarge: false,
          data: null,
          message: fallbackErrorMessage
        };
      }
    }

    return {
      ok: Boolean(response.ok),
      status: response.status,
      isTooLarge: false,
      data: null,
      message: response.ok ? '' : fallbackErrorMessage
    };
  }

  var api = {
    LIMITS: LIMITS,
    validateUploadFile: validateUploadFile,
    validateCombinedUploadSize: validateCombinedUploadSize,
    parseUploadResponse: parseUploadResponse
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.GFUploadHelper = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
