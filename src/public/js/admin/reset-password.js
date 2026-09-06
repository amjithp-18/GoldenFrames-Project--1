document.addEventListener("DOMContentLoaded", () => {
  const passwordInput = document.getElementById("password");
  const confirmPasswordInput = document.getElementById("confirmPassword");
  const resetForm = document.getElementById("resetForm");
  const matchFeedback = document.getElementById("matchFeedback");
  const submitBtn = document.getElementById("resetBtn");

  // Requirement elements
  const reqLength = document.getElementById("req-length");
  const reqSpecial = document.getElementById("req-special");
  const reqUpper = document.getElementById("req-uppercase");

  // Strength elements
  const bars = [
    document.getElementById("bar1"),
    document.getElementById("bar2"),
    document.getElementById("bar3"),
    document.getElementById("bar4"),
  ];
  const strengthLabel = document.getElementById("strengthLabel");

  // Password visibility toggle
  const toggleButtons = document.querySelectorAll(".btn-toggle-password");
  toggleButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-target");
      const targetInput = document.getElementById(targetId);
      const icon = btn.querySelector("i");

      if (targetInput.type === "password") {
        targetInput.type = "text";
        icon.classList.remove("fa-eye-slash");
        icon.classList.add("fa-eye");
      } else {
        targetInput.type = "password";
        icon.classList.remove("fa-eye");
        icon.classList.add("fa-eye-slash");
      }
    });
  });

  // Evaluate Password
  function evaluatePassword() {
    const val = passwordInput.value;

    // Rules
    const hasLength = val.length >= 8;
    const hasSpecial = /[!@#$%^&*(),.?":{}|<>\_\-\+=/\\]/.test(val);
    const hasUpper = /[A-Z]/.test(val);
    const hasLowerOrNum = /[a-z0-9]/.test(val);

    // Update Requirement indicators
    updateReqStatus(reqLength, hasLength);
    updateReqStatus(reqSpecial, hasSpecial);
    updateReqStatus(reqUpper, hasUpper);

    // Calculate Strength
    let score = 0;
    if (hasLength) score++;
    if (hasSpecial) score++;
    if (hasUpper) score++;
    if (hasLowerOrNum && val.length > 0) score++;

    if (val.length === 0) {
      score = 0;
    }

    updateStrengthMeter(score);
    checkMatch();
  }

  function updateReqStatus(element, isValid) {
    if (!element) return;
    const icon = element.querySelector("i");
    if (isValid) {
      element.classList.add("valid");
      if (icon) {
        icon.className = "fa-solid fa-circle-check text-success";
      }
    } else {
      element.classList.remove("valid");
      if (icon) {
        icon.className = "fa-solid fa-circle text-muted";
      }
    }
  }

  function updateStrengthMeter(score) {
    const colors = ["#ef4444", "#f97316", "#eab308", "#10b981"];
    const labels = ["Weak", "Fair", "Good", "Strong"];

    bars.forEach((bar, index) => {
      if (bar) {
        if (index < score) {
          bar.style.backgroundColor = colors[score - 1] || "#e2e8f0";
        } else {
          bar.style.backgroundColor = "#e2e8f0";
        }
      }
    });

    if (strengthLabel) {
      if (score === 0) {
        strengthLabel.textContent = "";
        strengthLabel.style.color = "";
      } else {
        strengthLabel.textContent = labels[score - 1];
        strengthLabel.style.color = colors[score - 1];
      }
    }
  }

  // Check password match
  function checkMatch() {
    const p1 = passwordInput.value;
    const p2 = confirmPasswordInput.value;

    if (!confirmPasswordInput || !matchFeedback) return;

    if (p2.length === 0) {
      matchFeedback.textContent = "";
      matchFeedback.className = "field-feedback";
      return false;
    }

    if (p1 === p2) {
      matchFeedback.textContent = "Passwords match";
      matchFeedback.className = "field-feedback is-success";
      return true;
    } else {
      matchFeedback.textContent = "Passwords do not match";
      matchFeedback.className = "field-feedback is-error";
      return false;
    }
  }

  // Listeners
  if (passwordInput) {
    passwordInput.addEventListener("input", evaluatePassword);
  }

  if (confirmPasswordInput) {
    confirmPasswordInput.addEventListener("input", checkMatch);
  }

  // Form submission check
  if (resetForm) {
    resetForm.addEventListener("submit", (e) => {
      const val = passwordInput.value;
      const hasLength = val.length >= 8;
      const hasSpecial = /[!@#$%^&*(),.?":{}|<>\_\-\+=/\\]/.test(val);
      const hasUpper = /[A-Z]/.test(val);
      const isMatch = checkMatch();

      if (!hasLength || !hasSpecial || !hasUpper) {
        e.preventDefault();

        const errorBox = document.getElementById("errorBox");
        errorBox.textContent = "Password does not meet the required criteria.";
        errorBox.classList.remove("d-none");

        return;
      }

      if (!isMatch) {
        e.preventDefault();

        const errorBox = document.getElementById("errorBox");
        errorBox.textContent = "Passwords do not match.";
        errorBox.classList.remove("d-none");

        return;
      }
    });
  }
});
