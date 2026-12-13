document.addEventListener("DOMContentLoaded", function () {
  const registerForm = document.getElementById("registerForm");
  if (!registerForm) return;

  const nameInput = document.getElementById("name");
  const theaterNameInput = document.getElementById("theaterName");
  const emailInput = document.getElementById("email");
  const phoneInput = document.getElementById("phone");
  const passwordInput = document.getElementById("password");
  const confirmPasswordInput = document.getElementById("confirmPassword");
  const termsInput = document.getElementById("terms");

  const NAME_REGEX = /^\p{L}+(?:[ '-]\p{L}+)*$/u;
  const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  const PHONE_REGEX = /^[6-9]\d{9}$/;
  const PASSWORD_REGEX =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).{8,}$/;

  const validators = {
    name: {
      input: nameInput,
      errorEl: document.getElementById("nameError"),
      validate: (val) => {
        const trimmed = val.trim();
        return trimmed.length >= 3 && NAME_REGEX.test(trimmed)
          ? ""
          : "Enter a valid full name with at least 3 characters.";
      },
    },
    theaterName: {
      input: theaterNameInput,
      errorEl: document.getElementById("theaterNameError"),
      optional: true,
      validate: (val) => {
        const trimmed = val.trim();
        if (!trimmed) return "";
        return trimmed.length >= 2 && trimmed.length <= 100
          ? ""
          : "Theater name must contain 2–100 characters.";
      },
    },
    email: {
      input: emailInput,
      errorEl: document.getElementById("emailError"),
      validate: (val) => {
        return EMAIL_REGEX.test(val.trim())
          ? ""
          : "Enter a valid email address (e.g., name@example.com).";
      },
    },
    phone: {
      input: phoneInput,
      errorEl: document.getElementById("phoneError"),
      validate: (val) => {
        return PHONE_REGEX.test(val.trim())
          ? ""
          : "Enter a valid 10-digit Indian mobile number.";
      },
    },
    password: {
      input: passwordInput,
      errorEl: document.getElementById("passwordError"),
      validate: (val) => {
        return PASSWORD_REGEX.test(val)
          ? ""
          : "Password must contain at least 8 characters, including uppercase, lowercase, a number and a special character.";
      },
    },
    confirmPassword: {
      input: confirmPasswordInput,
      errorEl: document.getElementById("confirmPasswordError"),
      validate: (val) => {
        return val.length > 0 && passwordInput && val === passwordInput.value
          ? ""
          : "Passwords do not match.";
      },
    },
    terms: {
      input: termsInput,
      errorEl: document.getElementById("termsError"),
      isCheckbox: true,
      validate: () => {
        return termsInput && termsInput.checked
          ? ""
          : "You must agree to the Terms and Conditions and Privacy Policy.";
      },
    },
  };

  function validateField(key) {
    const rule = validators[key];
    if (!rule || !rule.input) return true;

    const message = rule.validate(rule.input.value);
    const isValid = message === "";

    rule.input.setCustomValidity(message);

    if (rule.optional && !rule.input.value.trim()) {
      rule.input.classList.remove("is-invalid", "is-valid");
    } else {
      rule.input.classList.toggle("is-invalid", !isValid);
      rule.input.classList.toggle("is-valid", isValid);
    }

    if (rule.errorEl) {
      if (!isValid) {
        rule.errorEl.textContent = message;
      }
      rule.errorEl.classList.toggle("d-block", !isValid);
    }

    return isValid;
  }

  Object.keys(validators).forEach((key) => {
    const rule = validators[key];
    const input = rule.input;
    if (!input) return;

    if (rule.isCheckbox) {
      input.addEventListener("change", function () {
        input.dataset.touched = "true";
        validateField(key);
      });
      return;
    }

    input.addEventListener("blur", function () {
      input.dataset.touched = "true";
      validateField(key);
    });

    input.addEventListener("input", function () {
      if (input.dataset.touched === "true" || input.value.length > 0) {
        validateField(key);
      }

      if (
        key === "password" &&
        confirmPasswordInput &&
        (confirmPasswordInput.dataset.touched === "true" ||
          confirmPasswordInput.value.length > 0)
      ) {
        validateField("confirmPassword");
      }
    });
  });

  registerForm.addEventListener("submit", function (event) {
    let firstInvalidInput = null;
    let allValid = true;

    Object.keys(validators).forEach((key) => {
      const rule = validators[key];
      if (!rule.input) return;
      rule.input.dataset.touched = "true";
      const valid = validateField(key);
      if (!valid) {
        allValid = false;
        if (!firstInvalidInput) {
          firstInvalidInput = rule.input;
        }
      }
    });

    if (!allValid || !registerForm.checkValidity()) {
      event.preventDefault();
      event.stopPropagation();
      if (firstInvalidInput) {
        firstInvalidInput.focus();
      }
    }
  });

  function setupPasswordToggle(buttonId, inputEl, iconId) {
    const toggleBtn = document.getElementById(buttonId);
    const eyeIcon = document.getElementById(iconId);
    if (!toggleBtn || !inputEl || !eyeIcon) return;

    toggleBtn.addEventListener("click", function () {
      const isPassword = inputEl.type === "password";
      inputEl.type = isPassword ? "text" : "password";
      eyeIcon.className = isPassword
        ? "fa-regular fa-eye-slash"
        : "fa-regular fa-eye";
    });
  }

  setupPasswordToggle("togglePasswordBtn", passwordInput, "passwordEyeIcon");
  setupPasswordToggle(
    "toggleConfirmPasswordBtn",
    confirmPasswordInput,
    "confirmPasswordEyeIcon"
  );
});
