/**
 * GoldenFrames — Theater Manager Profile Page JavaScript
 * profile.js
 */

"use strict";

const MAX_PHOTO_MB = 5;
const TOAST_DURATION_MS = 3500;

// Element references
const photoInput = document.getElementById("photo-input");
const profileAvatarImg = document.getElementById("profile-avatar-img");
const avatarOverlay = document.querySelector(".avatar-overlay");
const displayEmail = document.getElementById("display-email");
const displayName = document.getElementById("display-name");

const infoFullname = document.getElementById("info-fullname");
const infoPhone = document.getElementById("info-phone");

const secEmailDisplay = document.getElementById("sec-email-display");

const editFullname = document.getElementById("edit-fullname");
const editPhone = document.getElementById("edit-phone");

const newEmailInput = document.getElementById("new-email");
const emailOtpSection = document.getElementById("email-otp-section");
const sendEmailOtpBtn = document.getElementById("send-email-otp-btn");
const emailResendBtn = document.getElementById("email-resend-btn");

const toastEl = document.getElementById("profile-toast");
const toastMsg = document.getElementById("toast-msg");

/**
 * Toast Helper
 */
function showToast(message, type = "success") {
  if (!toastEl || !toastMsg) return;

  const icon =
    type === "error"
      ? '<i class="fa-solid fa-circle-xmark me-2" style="color:#f87171;"></i>'
      : '<i class="fa-solid fa-circle-check me-2" style="color:#22c55e;"></i>';

  toastMsg.innerHTML = icon + message;
  
  if (type === "error") {
    toastEl.classList.add("bg-danger");
    toastEl.classList.remove("bg-dark");
  } else {
    toastEl.classList.add("bg-dark");
    toastEl.classList.remove("bg-danger");
  }

  const bsToast = bootstrap.Toast.getOrCreateInstance(toastEl, {
    delay: TOAST_DURATION_MS,
    autohide: true,
  });
  bsToast.show();
}

/**
 * Profile Picture Upload & Live Update
 */
// if (photoInput) {
//   photoInput.addEventListener("change", async function () {
//     const file = this.files[0];
//     if (!file) return;

//     // Validate type
//     if (!file.type.startsWith("image/")) {
//       showToast("Please select a valid image file (JPG, PNG, GIF).", "error");
//       this.value = "";
//       return;
//     }

//     // Validate size
//     if (file.size > MAX_PHOTO_MB * 1024 * 1024) {
//       showToast(`Image must be smaller than ${MAX_PHOTO_MB} MB.`, "error");
//       this.value = "";
//       return;
//     }

//     const formData = new FormData();
//     formData.append("profileImage", file);

//     try {
//       const response = await fetch("/manager/profile/upload-profile-image", {
//         method: "POST",
//         body: formData,
//       });

//       const data = await response.json();

//       if (!data.success) {
//         showToast(data.message, "error");
//         return;
//       }

//       showToast("Profile picture updated successfully.", "success");
      
//       // Update image sources on page
//       if (profileAvatarImg) {
//         profileAvatarImg.src = data.profileImage;
//       }

      
//       // Remove placeholder div if present and show image
//       const placeholder = document.getElementById("profile-avatar-placeholder");
//       if (placeholder) {
//         placeholder.style.display = "none";
        
//         // If the img element doesn't exist, build and append it
//         if (!profileAvatarImg) {
//           const wrapper = document.getElementById("avatar-wrapper");
//           const img = document.createElement("img");
//           img.src = data.profileImage;
//           img.className = "avatar-img rounded-circle";
//           img.id = "profile-avatar-img";
//           img.alt = "Profile Picture";
//           img.width = 130;
//           img.height = 130;
//           img.style.objectFit = "cover";
//           wrapper.insertBefore(img, wrapper.firstChild);
//         }
//       }

//       // Briefly animate glow
//       const ring = document.querySelector(".avatar-glow-ring");
//       if (ring) {
//         ring.style.boxShadow = "0 0 42px rgba(242, 181, 68, 0.6)";
//         setTimeout(() => {
//           ring.style.boxShadow = "";
//         }, 1200);
//       }

//     } catch (err) {
//       console.error(err);
//       showToast("Failed to upload image.", "error");
//     }
//   });
// }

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
      const response = await fetch("/manager/profile/upload-profile-image", {
        method: "POST",
        body: formData,
      });

      // Handle Nginx 413 response
      if (response.status === 413) {
        showToast(
          `Image is too large. Please select an image smaller than ${MAX_PHOTO_MB} MB.`,
          "error"
        );
        this.value = "";
        return;
      }

      // Safely parse response
      let data;

      try {
        data = await response.json();
      } catch {
        throw new Error("Invalid server response.");
      }

      // Handle backend errors
      if (!response.ok || !data.success) {
        showToast(data.message || "Unable to upload profile image.", "error");
        return;
      }

      showToast("Profile picture updated successfully.", "success");

      // Update existing image
      if (profileAvatarImg) {
        profileAvatarImg.src = data.profileImage;
      }

      // Remove placeholder and display image
      const placeholder = document.getElementById("profile-avatar-placeholder");

      if (placeholder) {
        placeholder.style.display = "none";

        if (!profileAvatarImg) {
          const wrapper = document.getElementById("avatar-wrapper");

          const img = document.createElement("img");
          img.src = data.profileImage;
          img.className = "avatar-img rounded-circle";
          img.id = "profile-avatar-img";
          img.alt = "Profile Picture";
          img.width = 130;
          img.height = 130;
          img.style.objectFit = "cover";

          wrapper.insertBefore(img, wrapper.firstChild);
        }
      }

      // Briefly animate glow
      const ring = document.querySelector(".avatar-glow-ring");

      if (ring) {
        ring.style.boxShadow = "0 0 42px rgba(242, 181, 68, 0.6)";

        setTimeout(() => {
          ring.style.boxShadow = "";
        }, 1200);
      }

    } catch (err) {
      console.error("Profile image upload error:", err);
      showToast("Failed to upload image. Please try again.", "error");
    }
  });
}


/**
 * Native Form Validation & Submit for Profile details
 */
const profileForm = document.getElementById("edit-profile-form");
if (profileForm) {
  profileForm.addEventListener("submit", function (e) {
    const nameVal = editFullname ? editFullname.value.trim() : "";
    const nameError = document.getElementById("nameError");

    if (nameError) nameError.textContent = "";

    const nameRegex = /^[A-Za-z]+(?: [A-Za-z]+)*$/;

    if (nameVal.length === 0) {
      e.preventDefault();
      if (nameError) nameError.textContent = "Name is required.";
      editFullname.classList.add("is-invalid");
      return;
    }

    if (nameVal.length < 3) {
      e.preventDefault();
      if (nameError) nameError.textContent = "Name must be at least 3 characters.";
      editFullname.classList.add("is-invalid");
      return;
    }

    if (!nameRegex.test(nameVal)) {
      e.preventDefault();
      if (nameError) nameError.textContent = "Only letters and single spaces are allowed.";
      editFullname.classList.add("is-invalid");
      return;
    }

    editFullname.classList.remove("is-invalid");
  });
}

/**
 * OTP Digit Advance & Backspace Helper
 */
function initOtpBoxes(containerSelector) {
  const container = document.querySelector(containerSelector);
  if (!container) return;

  const boxes = Array.from(container.querySelectorAll(".otp-box"));

  boxes.forEach((box, idx) => {
    box.addEventListener("input", function () {
      this.value = this.value.replace(/[^0-9]/g, "").slice(-1);

      if (this.value) {
        this.classList.add("filled");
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

      const allowed = ["Backspace", "Tab", "ArrowLeft", "ArrowRight", "Delete"];
      if (!allowed.includes(e.key) && !/^\d$/.test(e.key)) {
        e.preventDefault();
      }
    });

    box.addEventListener("focus", function () {
      this.select();
    });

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

initOtpBoxes("#email-otp-section .otp-input-row");

/**
 * Change Email AJAX flow
 */
let emailOtpSent = false;

async function sendEmailOtp() {
  const emailVal = newEmailInput ? newEmailInput.value.trim() : "";
  const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal);

  if (!emailVal || !isValidEmail) {
    if (newEmailInput) newEmailInput.classList.add("is-invalid");
    return;
  }

  if (newEmailInput) newEmailInput.classList.remove("is-invalid");

  try {
    const response = await fetch("/manager/profile/email/send-otp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email: emailVal }),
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

    sendEmailOtpBtn.innerHTML = '<i class="fa-solid fa-shield-halved me-2"></i>Verify OTP';
    sendEmailOtpBtn.classList.add("btn-success");
    sendEmailOtpBtn.classList.remove("btn-gold");
    emailOtpSent = true;

    showToast(data.message, "success");
  } catch (err) {
    console.error(err);
    showToast("Failed to send OTP.", "error");
  }
}

async function verifyEmailOtp() {
  const emailVal = newEmailInput ? newEmailInput.value.trim() : "";
  const otpBoxes = emailOtpSection ? Array.from(emailOtpSection.querySelectorAll(".otp-box")) : [];
  const otp = otpBoxes.map((b) => b.value).join("");

  if (otp.length < 6) {
    showToast("Please enter the complete 6-digit OTP.", "error");
    return;
  }

  try {
    const response = await fetch("/manager/profile/email/verify-otp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ otp }),
    });

    const data = await response.json();

    if (!data.success) {
      showToast(data.message, "error");
      return;
    }

    showToast(data.message, "success");

    if (secEmailDisplay) secEmailDisplay.textContent = emailVal;
    if (displayEmail) displayEmail.textContent = emailVal;
    const navName = document.getElementById("navbar-user-name"); // triggers UI sync
    
    // Hide modal and refresh
    setTimeout(() => {
      window.location.reload();
    }, 1000);

  } catch (err) {
    console.error(err);
    showToast("Something went wrong.", "error");
  }
}

if (sendEmailOtpBtn) {
  sendEmailOtpBtn.addEventListener("click", async function () {
    if (!emailOtpSent) {
      await sendEmailOtp();
    } else {
      await verifyEmailOtp();
    }
  });
}

if (emailResendBtn) {
  emailResendBtn.addEventListener("click", async function () {
    const emailVal = newEmailInput ? newEmailInput.value.trim() : "";
    if (emailOtpSection) {
      emailOtpSection.querySelectorAll(".otp-box").forEach((b) => {
        b.value = "";
        b.classList.remove("filled");
      });
      const firstBox = emailOtpSection.querySelector(".otp-box");
      if (firstBox) firstBox.focus();
    }
    // Re-send OTP
    await sendEmailOtp();
  });
}

// Reset email modal state on close
const changeEmailModal = document.getElementById("changeEmailModal");
if (changeEmailModal) {
  changeEmailModal.addEventListener("hidden.bs.modal", function () {
    emailOtpSent = false;
    if (sendEmailOtpBtn) {
      sendEmailOtpBtn.innerHTML = '<i class="fa-solid fa-paper-plane me-2"></i>Send OTP';
      sendEmailOtpBtn.classList.remove("btn-success");
      sendEmailOtpBtn.classList.add("btn-gold");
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

/**
 * Change Password Logic & Validators
 */
const currentPassInput = document.getElementById("current-password");
const newPassInput = document.getElementById("new-password");
const confirmPassInput = document.getElementById("confirm-password");
const strengthBar = document.getElementById("password-strength-bar");
const strengthText = document.getElementById("password-strength-text");
const updatePassBtn = document.getElementById("update-password-btn");
const changePasswordModal = document.getElementById("changePasswordModal");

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
      icon.className = isPassword ? "fa-regular fa-eye-slash" : "fa-regular fa-eye";
    }
  });
});

function setReqMet(elementId, isMet) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.classList.toggle("text-success", isMet);
  el.classList.toggle("text-muted", !isMet);
  const icon = el.querySelector("i");
  if (icon) {
    icon.className = isMet ? "fa-regular fa-circle-check me-2" : "fa-regular fa-circle me-2";
  }
}

function evaluatePassword() {
  if (!newPassInput) return;
  const val = newPassInput.value;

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

  if (!strengthBar || !strengthText) return;

  strengthBar.className = "progress-bar";

  if (val.length === 0) {
    strengthBar.style.width = "0%";
    strengthBar.classList.add("bg-danger");
    strengthText.textContent = "Weak";
    strengthText.className = "small font-weight-semibold text-danger";
  } else if (metCount <= 1) {
    strengthBar.style.width = "20%";
    strengthBar.classList.add("bg-danger");
    strengthText.textContent = "Weak";
    strengthText.className = "small font-weight-semibold text-danger";
  } else if (metCount <= 3) {
    strengthBar.style.width = metCount === 2 ? "40%" : "60%";
    strengthBar.classList.add("bg-warning");
    strengthText.textContent = "Medium";
    strengthText.className = "small font-weight-semibold text-warning";
  } else if (metCount === 4) {
    strengthBar.style.width = "80%";
    strengthBar.classList.add("bg-info");
    strengthText.textContent = "Good";
    strengthText.className = "small font-weight-semibold text-info";
  } else {
    strengthBar.style.width = "100%";
    strengthBar.classList.add("bg-success");
    strengthText.textContent = "Strong";
    strengthText.className = "small font-weight-semibold text-success";
  }
}

if (newPassInput) {
  newPassInput.addEventListener("input", evaluatePassword);
}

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

if (currentPassInput) {
  currentPassInput.addEventListener("input", function () {
    if (this.value.trim() !== "") {
      this.classList.remove("is-invalid");
    }
  });
}

if (updatePassBtn) {
  updatePassBtn.addEventListener("click", async function () {
    const curVal = currentPassInput ? currentPassInput.value.trim() : "";
    const newVal = newPassInput ? newPassInput.value : "";
    const confirmVal = confirmPassInput ? confirmPassInput.value : "";

    let hasError = false;

    if (!curVal) {
      if (currentPassInput) currentPassInput.classList.add("is-invalid");
      hasError = true;
    } else if (currentPassInput) {
      currentPassInput.classList.remove("is-invalid");
    }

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
      const response = await fetch("/manager/profile/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          currentPassword: curVal,
          newPassword: newVal,
          confirmPassword: confirmVal,
        }),
      });

      const data = await response.json();

      if (!data.success) {
        showToast(data.message, "error");
        return;
      }

      if (changePasswordModal) {
        const bsModal = bootstrap.Modal.getInstance(changePasswordModal);
        if (bsModal) bsModal.hide();
      }

      showToast(data.message, "success");
    } catch (err) {
      console.error(err);
      showToast("Something went wrong.", "error");
    }
  });
}

if (changePasswordModal) {
  changePasswordModal.addEventListener("hidden.bs.modal", function () {
    [currentPassInput, newPassInput, confirmPassInput].forEach((input) => {
      if (input) {
        input.value = "";
        input.type = "password";
        input.classList.remove("is-invalid");
      }
    });

    document.querySelectorAll(".btn-toggle-password i").forEach((icon) => {
      icon.className = "fa-regular fa-eye";
    });

    ["req-length", "req-uppercase", "req-lowercase", "req-number", "req-special"].forEach((reqId) => {
      setReqMet(reqId, false);
    });

    if (strengthBar) {
      strengthBar.style.width = "0%";
      strengthBar.className = "progress-bar bg-danger";
    }
    if (strengthText) {
      strengthText.textContent = "Weak";
      strengthText.className = "small font-weight-semibold text-danger";
    }
  });
}
