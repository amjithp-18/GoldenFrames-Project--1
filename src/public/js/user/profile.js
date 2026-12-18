/**
 * GoldenFrames — User Profile Page JavaScript
 * profile.js
 *
 * Responsibilities:
 *  1. Profile picture live preview (no backend)
 *  2. Edit Profile modal — form validation & UI state update
 *  3. Change Email modal — OTP section toggle, OTP box navigation
 *  4. Change Phone modal — OTP section toggle, OTP box navigation
 *  5. Toast notification helper
 *  6. Navbar avatar → /profile link injection
 *  7. OTP box auto-advance & backspace handling (shared util)
 */

"use strict";

/* ─────────────────────────────────────────────
   CONSTANTS & ELEMENT REFS
───────────────────────────────────────────── */
const MAX_PHOTO_MB = 5;
const TOAST_DURATION_MS = 3500;

// Profile picture
const photoInput = document.getElementById("photo-input");
const profileAvatarImg = document.getElementById("profile-avatar-img");
const avatarOverlay = document.getElementById("avatar-overlay");

// Display name / email in avatar card
const displayName = document.getElementById("display-name");
const displayEmail = document.getElementById("display-email");

// Profile detail read-only fields
const infoFullname = document.getElementById("info-fullname");
const infoPhone = document.getElementById("info-phone");
const infoGender = document.getElementById("info-gender");
const infoDob = document.getElementById("info-dob");

// Security display values
const secEmailDisplay = document.getElementById("sec-email-display");
const secPhoneDisplay = document.getElementById("sec-phone-display");

// Edit Profile modal form fields
const editFullname = document.getElementById("edit-fullname");
const editPhone = document.getElementById("edit-phone");
const editGender = document.getElementById("edit-gender");
const editDob = document.getElementById("edit-dob");
const editSaveBtn = document.getElementById("edit-save-btn");

// Change Email modal
const newEmailInput = document.getElementById("new-email");
const emailOtpSection = document.getElementById("email-otp-section");
const sendEmailOtpBtn = document.getElementById("send-email-otp-btn");
const emailResendBtn = document.getElementById("email-resend-btn");

// Change Phone modal
const newPhoneInput = document.getElementById("new-phone");
const phoneOtpSection = document.getElementById("phone-otp-section");
const sendPhoneOtpBtn = document.getElementById("send-phone-otp-btn");
const phoneResendBtn = document.getElementById("phone-resend-btn");

// Toast
const toastEl = document.getElementById("profile-toast");
const toastMsg = document.getElementById("toast-msg");

/* ─────────────────────────────────────────────
   TOAST HELPER
───────────────────────────────────────────── */

/**
 * Show a Bootstrap toast with a custom message.
 * @param {string} message   - HTML string displayed in the toast body
 * @param {'success'|'error'} type - Controls the icon colour class
 */
function showToast(message, type = "success") {
  if (!toastEl || !toastMsg) return;

  const icon =
    type === "error"
      ? '<i class="bi bi-x-circle-fill me-2" style="color:#f87171;"></i>'
      : '<i class="bi bi-check-circle-fill me-2" style="color:#22c55e;"></i>';

  toastMsg.innerHTML = icon + message;
  toastEl.classList.toggle("toast-error", type === "error");

  const bsToast = bootstrap.Toast.getOrCreateInstance(toastEl, {
    delay: TOAST_DURATION_MS,
    autohide: true,
  });
  bsToast.show();
}

/* ─────────────────────────────────────────────
   PROFILE PICTURE — LIVE PREVIEW
───────────────────────────────────────────── */

if (photoInput) {
  photoInput.addEventListener("change", async function () {
    const file = this.files[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith("image/")) {
      showToast("Please select a valid image file (JPG, PNG, GIF).", "error");
      this.value = "";
      return;
    }

    // Validate file size
    if (file.size > MAX_PHOTO_MB * 1024 * 1024) {
      showToast(`Image must be smaller than ${MAX_PHOTO_MB} MB.`, "error");
      this.value = "";
      return;
    }

    const formData = new FormData();
    formData.append("profileImage", file);

    try {
      const response = await fetch("/profile/upload-profile-image", {
        method: "POST",
        body: formData,
      });

      if (response.status === 413) {
        showToast(
          `Image is too large. Please select an image smaller than ${MAX_PHOTO_MB} MB.`,
          "error"
        );
        this.value = "";
        return;
      }

      let data;

      try {
        data = await response.json();
      } catch {
        throw new Error("Invalid server response.");
      }

      if (!response.ok || !data.success) {
        showToast(data.message || "Unable to upload profile image.", "error");
        return;
      }

      showToast("Profile picture updated successfully.", "success");

      window.location.reload();

    } catch (err) {
      console.error("User profile image upload error:", err);
      showToast("Something went wrong. Please try again.", "error");
    }
  });
}

/* ─────────────────────────────────────────────
   OTP BOX — SHARED UTILITY
   Auto-advance to next box, backspace goes back
───────────────────────────────────────────── */

/**
 * Wire up OTP digit boxes within a given container selector.
 * @param {string} containerSelector - CSS selector for the OTP row
 */
function initOtpBoxes(containerSelector) {
  const container = document.querySelector(containerSelector);
  if (!container) return;

  const boxes = Array.from(container.querySelectorAll(".otp-box"));

  boxes.forEach((box, idx) => {
    // Only accept single digits
    box.addEventListener("input", function () {
      // Strip non-numeric characters
      this.value = this.value.replace(/[^0-9]/g, "").slice(-1);

      if (this.value) {
        this.classList.add("filled");
        // Advance to next
        if (idx < boxes.length - 1) {
          boxes[idx + 1].focus();
        }
      } else {
        this.classList.remove("filled");
      }
    });

    box.addEventListener("keydown", function (e) {
      if (e.key === "Backspace") {
        if (!this.value && idx > 0) {
          boxes[idx - 1].focus();
          boxes[idx - 1].value = "";
          boxes[idx - 1].classList.remove("filled");
        } else {
          this.classList.remove("filled");
        }
      }

      // Allow only numeric keys, backspace, tab, arrows
      const allowed = ["Backspace", "Tab", "ArrowLeft", "ArrowRight", "Delete"];
      if (!allowed.includes(e.key) && !/^\d$/.test(e.key)) {
        e.preventDefault();
      }
    });

    // Select all on focus for easy overwrite
    box.addEventListener("focus", function () {
      this.select();
    });

    // Handle paste — spread digits across boxes
    box.addEventListener("paste", function (e) {
      e.preventDefault();
      const paste = (e.clipboardData || window.clipboardData)
        .getData("text")
        .replace(/\D/g, "");
      paste.split("").forEach((digit, i) => {
        if (boxes[idx + i]) {
          boxes[idx + i].value = digit;
          boxes[idx + i].classList.add("filled");
        }
      });
      const nextEmpty = boxes.find((b) => !b.value);
      if (nextEmpty) nextEmpty.focus();
    });
  });
}

// Initialize OTP boxes for both modals
initOtpBoxes("#email-otp-section .otp-input-row");
initOtpBoxes("#phone-otp-section  .otp-input-row");

/* ─────────────────────────────────────────────
   EDIT PROFILE MODAL
───────────────────────────────────────────── */

/**
 * Format a date string (YYYY-MM-DD) → "DD Month YYYY"
 * @param {string} dateStr
 * @returns {string}
 */
function formatDob(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Validate a field element, returns true if valid.
 * Adds / removes Bootstrap-like error class.
 * @param {HTMLInputElement|HTMLSelectElement} field
 * @returns {boolean}
 */
function validateField(field) {
  if (!field) return true;
  const valid = field.value.trim() !== "" && field.checkValidity();
  field.classList.toggle("is-invalid", !valid);
  return valid;
}

// Clear validation state when modal closes
const editModal = document.getElementById("editProfileModal");
if (editModal) {
  editModal.addEventListener("hidden.bs.modal", function () {
    [editFullname, editPhone, editGender, editDob].forEach((f) => {
      if (f) f.classList.remove("is-invalid");
    });
  });
}

const form = document.getElementById("edit-profile-form");

// photoInput = document.getElementById("photo-input");

photoInput.addEventListener("change", async function () {

    const file = this.files[0];

    if (!file) return;

    const formData = new FormData();

    formData.append("profileImage", file);

    try {

        const response = await fetch("/profile/upload-profile-image", {

            method: "POST",

            body: formData

        });

        const data = await response.json();

        if (!data.success) {

            showToast(data.message, "error");

            return;

        }

        showToast("Profile picture updated successfully.", "success");

        window.location.reload();

    } catch (err) {

        console.log(err);

        showToast("Something went wrong.", "error");

    }

});

form.addEventListener("submit", function (e) {
  const name = document.getElementById("edit-fullname").value.trim();

  const nameError = document.getElementById("nameError");

  nameError.textContent = "";

  const nameRegex = /^[A-Za-z]+(?: [A-Za-z]+)*$/;

  if (name.length === 0) {
    nameError.textContent = "Name is required.";
    return;
  }

  if (name.length < 3) {
    nameError.textContent = "Name must be at least 3 characters.";
    return;
  }

  if (!nameRegex.test(name)) {
    nameError.textContent = "Only letters and single spaces are allowed.";
    return;
  }

  form.submit();
});

console.log("profile.js loaded");
/* ─────────────────────────────────────────────
   CHANGE EMAIL MODAL — OTP SECTION TOGGLE
───────────────────────────────────────────── */

let emailOtpSent = false;

async function sendEmailOtp() {
  const emailVal = newEmailInput ? newEmailInput.value.trim() : "";

  const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal);

  if (!emailVal || !isValidEmail) {
    if (newEmailInput) {
      newEmailInput.classList.add("is-invalid");
    }

    return;
  }

  if (newEmailInput) {
    newEmailInput.classList.remove("is-invalid");
  }

  try {
    const response = await fetch("/profile/email/send-otp", {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        email: emailVal,
      }),
    });

    const data = await response.json();

    if (!data.success) {
      showToast(data.message, "error");

      return;
    }

    if (emailOtpSection) {
      emailOtpSection.classList.remove("d-none");

      const firstBox = emailOtpSection.querySelector(".otp-box");

      if (firstBox) {
        setTimeout(() => firstBox.focus(), 80);
      }
    }

    sendEmailOtpBtn.innerHTML = '<i class="bi bi-shield-check"></i> Verify OTP';

    sendEmailOtpBtn.classList.add("otp-sent");

    emailOtpSent = true;

    showToast(data.message, "success");
  } catch (err) {
    console.log(err);

    showToast("Failed to send OTP.", "error");
  }
}

async function verifyEmailOtp() {
  const emailVal = newEmailInput ? newEmailInput.value.trim() : "";

  const otpBoxes = emailOtpSection
    ? Array.from(emailOtpSection.querySelectorAll(".otp-box"))
    : [];
  const otp = otpBoxes.map((b) => b.value).join("");

  if (otp.length < 6) {
    showToast("Please enter the complete 6-digit OTP.", "error");
    return;
  }

  try {
    const response = await fetch("/profile/email/verify-otp", {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        otp,
      }),
    });

    const data = await response.json();

    if (!data.success) {
      showToast(data.message, "error");

      return;
    }

    showToast(data.message, "success");
  } catch (err) {
    console.log(err);

    showToast("Something went wrong.", "error");
  }
    setTimeout(() => {
      window.location.reload();
  }, 1000);

  // // Update email display fields
  // if (infoFullname && displayEmail) {
  //   /* note: email is in separate card, not in edit form */
  // }
  // if (secEmailDisplay) secEmailDisplay.textContent = emailVal;
  // if (displayEmail) displayEmail.textContent = emailVal;

  // showToast("Email address updated successfully!");
}

sendEmailOtpBtn.addEventListener("click", async function () {
  if (!emailOtpSent) {
    await sendEmailOtp();
  } else {
    await verifyEmailOtp();
  }
});

// Validate new email on input
if (newEmailInput) {
  newEmailInput.addEventListener("input", function () {
    const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.value.trim());
    this.classList.toggle("is-invalid", this.value.trim() !== "" && !isValid);
  });
}

// Reset email modal state on close
const changeEmailModal = document.getElementById("changeEmailModal");
if (changeEmailModal) {
  changeEmailModal.addEventListener("hidden.bs.modal", function () {
    emailOtpSent = false;
    if (sendEmailOtpBtn) {
      sendEmailOtpBtn.innerHTML = '<i class="bi bi-send-fill"></i> Send OTP';
      sendEmailOtpBtn.classList.remove("otp-sent");
    }
    if (emailOtpSection) {
      emailOtpSection.classList.add("d-none");
      emailOtpSection.querySelectorAll(".otp-box").forEach((b) => {
        b.value = "";
        b.classList.remove("filled");
      });
    }
    if (newEmailInput) {
      newEmailInput.value = "";
      newEmailInput.classList.remove("is-invalid");
    }
  });
}

// Email resend OTP button
if (emailResendBtn) {
  emailResendBtn.addEventListener("click", function () {
    const emailVal = newEmailInput
      ? newEmailInput.value.trim()
      : "your new email";
    // Clear OTP boxes
    if (emailOtpSection) {
      emailOtpSection.querySelectorAll(".otp-box").forEach((b) => {
        b.value = "";
        b.classList.remove("filled");
      });
      const firstBox = emailOtpSection.querySelector(".otp-box");
      if (firstBox) firstBox.focus();
    }
    showToast(`OTP resent to <strong>${emailVal}</strong>`);
  });
}


/* ─────────────────────────────────────────────
   CHANGE PASSWORD MODAL — TOGGLES, STRENGTH & CHECKLIST
───────────────────────────────────────────── */

// Show/Hide password toggles
document.querySelectorAll(".btn-toggle-password").forEach((btn) => {
  btn.addEventListener("click", function () {
    const targetId = this.getAttribute("data-target");
    const input = document.getElementById(targetId);
    if (!input) return;

    const isPassword = input.type === "password";
    input.type = isPassword ? "text" : "password";

    const icon = this.querySelector("i");
    if (icon) {
      icon.className = isPassword ? "bi bi-eye-slash" : "bi bi-eye";
    }
  });
});

// Password strength & requirement elements
const currentPassInput = document.getElementById("current-password");
const newPassInput = document.getElementById("new-password");
const confirmPassInput = document.getElementById("confirm-password");
const strengthBar = document.getElementById("password-strength-bar");
const strengthText = document.getElementById("password-strength-text");
const updatePassBtn = document.getElementById("update-password-btn");
const changePasswordModal = document.getElementById("changePasswordModal");

/**
 * Toggle requirement checklist item state
 * @param {string} elementId
 * @param {boolean} isMet
 */
function setReqMet(elementId, isMet) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.classList.toggle("met", isMet);
  const icon = el.querySelector("i");
  if (icon) {
    icon.className = isMet ? "bi bi-check-circle-fill" : "bi bi-circle";
  }
}

/**
 * Evaluate password strength and requirement checklist
 */
function evaluatePassword() {
  if (!newPassInput) return;
  const val = newPassInput.value;

  // Requirement checks
  const hasLength = val.length >= 8;
  const hasUpper = /[A-Z]/.test(val);
  const hasLower = /[a-z]/.test(val);
  const hasNum = /[0-9]/.test(val);
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(val);

  setReqMet("req-length", hasLength);
  setReqMet("req-uppercase", hasUpper);
  setReqMet("req-lowercase", hasLower);
  setReqMet("req-number", hasNum);
  setReqMet("req-special", hasSpecial);

  const metCount = [hasLength, hasUpper, hasLower, hasNum, hasSpecial].filter(Boolean).length;

  // Update Strength Bar & Label
  if (!strengthBar || !strengthText) return;

  strengthBar.className = "progress-bar";

  if (val.length === 0) {
    strengthBar.style.width = "0%";
    strengthText.textContent = "Weak";
    strengthText.style.color = "var(--text3)";
  } else if (metCount <= 1) {
    strengthBar.style.width = "20%";
    strengthBar.classList.add("strength-weak");
    strengthText.textContent = "Weak";
    strengthText.style.color = "#f87171";
  } else if (metCount <= 3) {
    strengthBar.style.width = metCount === 2 ? "40%" : "60%";
    strengthBar.classList.add("strength-fair");
    strengthText.textContent = "Medium";
    strengthText.style.color = "#fbbf24";
  } else if (metCount === 4) {
    strengthBar.style.width = "80%";
    strengthBar.classList.add("strength-good");
    strengthText.textContent = "Good";
    strengthText.style.color = "#60a5fa";
  } else {
    strengthBar.style.width = "100%";
    strengthBar.classList.add("strength-strong");
    strengthText.textContent = "Strong";
    strengthText.style.color = "#34d399";
  }
}

if (newPassInput) {
  newPassInput.addEventListener("input", evaluatePassword);
}

// Validate password match in real-time
if (confirmPassInput) {
  confirmPassInput.addEventListener("input", function () {
    if (!newPassInput) return;
    const match = this.value === newPassInput.value && this.value !== "";
    if (this.value.length > 0) {
      this.classList.toggle("is-invalid", !match);
    } else {
      this.classList.remove("is-invalid");
    }
  });
}

// Clear invalid errors on current password input
if (currentPassInput) {
  currentPassInput.addEventListener("input", function () {
    if (this.value.trim() !== "") {
      this.classList.remove("is-invalid");
    }
  });
}

// Handle Update Password Button Click (Frontend simulated)
if (updatePassBtn) {
  updatePassBtn.addEventListener("click", async function () {
    const curVal = currentPassInput ? currentPassInput.value.trim() : "";
    const newVal = newPassInput ? newPassInput.value : "";
    const confirmVal = confirmPassInput ? confirmPassInput.value : "";

    let hasError = false;

    // Validate current password
    if (!curVal) {
      if (currentPassInput) currentPassInput.classList.add("is-invalid");
      hasError = true;
    } else if (currentPassInput) {
      currentPassInput.classList.remove("is-invalid");
    }

    // Validate new password requirements
    const hasLength = newVal.length >= 8;
    const hasUpper = /[A-Z]/.test(newVal);
    const hasLower = /[a-z]/.test(newVal);
    const hasNum = /[0-9]/.test(newVal);
    const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(newVal);
    const isNewPassValid = hasLength && hasUpper && hasLower && hasNum && hasSpecial;

    if (!isNewPassValid) {
      if (newPassInput) newPassInput.classList.add("is-invalid");
      hasError = true;
    } else if (newPassInput) {
      newPassInput.classList.remove("is-invalid");
    }

    // Validate confirm password
    if (!confirmVal || confirmVal !== newVal) {
      if (confirmPassInput) confirmPassInput.classList.add("is-invalid");
      hasError = true;
    } else if (confirmPassInput) {
      confirmPassInput.classList.remove("is-invalid");
    }

    if (hasError) {
      showToast("Please fulfill all password requirements.", "error");
      return;
    }
        try {

        const response = await fetch("/profile/change-password", {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({

                currentPassword: curVal,

                newPassword: newVal,

                confirmPassword: confirmVal

            })

        });

        const data = await response.json();

        if (!data.success) {

            showToast(data.message, "error");

            return;

        }

        if (changePasswordModal) {

            const bsModal =
                bootstrap.Modal.getInstance(changePasswordModal) ||
                new bootstrap.Modal(changePasswordModal);

            bsModal.hide();

        }

        showToast(data.message, "success");

    } catch (err) {

        console.log(err);

        showToast("Something went wrong.", "error");

    }


  });

  
}

// Reset modal state on close
if (changePasswordModal) {
  changePasswordModal.addEventListener("hidden.bs.modal", function () {
    [currentPassInput, newPassInput, confirmPassInput].forEach((input) => {
      if (input) {
        input.value = "";
        input.type = "password";
        input.classList.remove("is-invalid");
      }
    });

    // Reset visibility toggle icons to eye
    document.querySelectorAll(".btn-toggle-password i").forEach((icon) => {
      icon.className = "bi bi-eye";
    });

    // Reset requirements checklist
    ["req-length", "req-uppercase", "req-lowercase", "req-number", "req-special"].forEach((reqId) => {
      setReqMet(reqId, false);
    });

    // Reset strength meter
    if (strengthBar) {
      strengthBar.style.width = "0%";
      strengthBar.className = "progress-bar";
    }
    if (strengthText) {
      strengthText.textContent = "Weak";
      strengthText.style.color = "var(--text3)";
    }
  });
}

/* ─────────────────────────────────────────────
   NAVBAR — Make Avatar clickable → /profile
   (Runtime patch if needed; EJS already links it)
───────────────────────────────────────────── */

document.addEventListener("DOMContentLoaded", function () {
  const avatar = document.querySelector(".gf-avatar");
  if (avatar) {
    // Only add link if not already wrapped
    if (avatar.tagName !== "A") {
      avatar.style.cursor = "pointer";
      avatar.addEventListener("click", function () {
        window.location.href = "/profile";
      });
      avatar.setAttribute("role", "link");
      avatar.setAttribute("aria-label", "Go to My Profile");
      avatar.title = "My Profile";
    }
  }

  // Set the max date for DOB (must be today or earlier)
  if (editDob) {
    const today = new Date().toISOString().split("T")[0];
    editDob.setAttribute("max", today);
  }
});
