/**
 * GoldenFrames Admin — Offer Form Validation Engine
 * Reusable client-side validation and submission management for
 * Promotional Offer creation and editing.
 */

(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    const form = document.getElementById("offerForm");
    if (!form) return;

    // Elements
    const titleInput = document.getElementById("title");
    const descriptionInput = document.getElementById("description");
    const imageInput = document.getElementById("image");
    const discountTypeSelect = document.getElementById("discountType");
    const discountValueInput = document.getElementById("discountValue");
    const discountUnitSymbol = document.getElementById("discountUnitSymbol");
    const discountValueHelp = document.getElementById("discountValueHelp");
    const maxDiscountCol = document.getElementById("maxDiscountCol");
    const maxDiscountInput = document.getElementById("maxDiscount");
    const minBookingAmountInput = document.getElementById("minBookingAmount");
    const statusSelect = document.getElementById("status");

    const movieScopeAll = document.getElementById("movieScopeAll");
    const movieScopeSelected = document.getElementById("movieScopeSelected");
    const movieSelectContainer = document.getElementById("movieSelectContainer");
    const movieScrollBox = movieSelectContainer ? movieSelectContainer.querySelector(".selection-scroll-box") : null;

    const theaterScopeAll = document.getElementById("theaterScopeAll");
    const theaterScopeSelected = document.getElementById("theaterScopeSelected");
    const theaterSelectContainer = document.getElementById("theaterSelectContainer");
    const theaterScrollBox = theaterSelectContainer ? theaterSelectContainer.querySelector(".selection-scroll-box") : null;

    const startDateInput = document.getElementById("startDate");
    const expiryDateInput = document.getElementById("expiryDate");
    const btnSubmit = document.getElementById("btnSubmit");

    let isSubmitting = false;
    const isEditMode = form.dataset.mode === "edit" || window.location.pathname.includes("/edit");
    const initialStartVal = startDateInput ? startDateInput.value.trim() : "";
    const originalSubmitHtml = btnSubmit ? btnSubmit.innerHTML : "";

    function getTodayDateIST() {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
    }

    function applyDatePickerMins() {
      const todayMin = `${getTodayDateIST()}T00:00`;
      if (startDateInput) {
        if (!isEditMode || !initialStartVal || initialStartVal.slice(0, 10) >= getTodayDateIST()) {
          startDateInput.min = todayMin;
        }
      }
      if (expiryDateInput) {
        expiryDateInput.min = (startDateInput && startDateInput.value) || todayMin;
      }
    }
    applyDatePickerMins();

    if (imageInput) {
      imageInput.addEventListener("change", function () {
        const file = imageInput.files && imageInput.files[0];
        if (!file) {
          clearFieldError(imageInput);
          return;
        }

        const check = window.GFUploadHelper
          ? window.GFUploadHelper.validateUploadFile(file, {
              kind: "image",
              maxBytes: window.GFUploadHelper.LIMITS.offerBanner,
              typeMessage: "Offer banner must be an image file (JPG, PNG, WebP).",
              sizeMessage: "Your offer banner is too large. Please select a smaller image."
            })
          : { valid: true };

        if (!check.valid) {
          setFieldError(imageInput, check.message);
          if (typeof window.showToast === "function") {
            window.showToast(check.message, "error", 4000);
          }
          imageInput.value = "";
        } else {
          clearFieldError(imageInput);
        }
      });
    }

    // ─── Inline Error Helpers ───

    function escapeHtml(str) {
      if (!str) return "";
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    }

    function setFieldError(fieldEl, message, containerEl) {
      if (!fieldEl) return;
      fieldEl.classList.add("is-invalid");

      const parent = containerEl || fieldEl.closest(".col-md-12, .col-md-6, .col-md-4") || fieldEl.parentElement;
      if (!parent) return;

      // Remove existing custom feedback
      const existing = parent.querySelector(".invalid-feedback-custom");
      if (existing) existing.remove();

      const errEl = document.createElement("div");
      errEl.className = "invalid-feedback-custom";
      errEl.innerHTML = `<i class="fa-solid fa-circle-exclamation me-1"></i><span>${escapeHtml(message)}</span>`;

      const inputGroup = fieldEl.closest(".input-group");
      if (inputGroup && inputGroup.parentElement === parent) {
        inputGroup.insertAdjacentElement("afterend", errEl);
      } else if (fieldEl.classList.contains("selection-scroll-box")) {
        fieldEl.insertAdjacentElement("afterend", errEl);
      } else {
        parent.appendChild(errEl);
      }
    }

    function clearFieldError(fieldEl, containerEl) {
      if (!fieldEl) return;
      fieldEl.classList.remove("is-invalid");

      const parent = containerEl || fieldEl.closest(".col-md-12, .col-md-6, .col-md-4") || fieldEl.parentElement;
      if (parent) {
        const existing = parent.querySelector(".invalid-feedback-custom");
        if (existing) existing.remove();
      }
    }

    function clearAllErrors() {
      form.querySelectorAll(".is-invalid").forEach(el => el.classList.remove("is-invalid"));
      form.querySelectorAll(".invalid-feedback-custom").forEach(el => el.remove());
    }

    // ─── Discount Type UI Toggling ───

    function updateDiscountTypeUI() {
      if (!discountTypeSelect) return;
      const isPercentage = discountTypeSelect.value === "percentage";

      if (isPercentage) {
        if (discountUnitSymbol) discountUnitSymbol.textContent = "%";
        if (discountValueHelp) discountValueHelp.textContent = "Percentage discount between 1% and 100%.";
        if (maxDiscountCol) maxDiscountCol.style.display = "block";
        if (maxDiscountInput) maxDiscountInput.disabled = false;
      } else {
        if (discountUnitSymbol) discountUnitSymbol.textContent = "₹";
        if (discountValueHelp) discountValueHelp.textContent = "Fixed amount in Rupees to be deducted.";
        if (maxDiscountCol) maxDiscountCol.style.display = "none";
        if (maxDiscountInput) {
          maxDiscountInput.value = "";
          maxDiscountInput.disabled = true;
          clearFieldError(maxDiscountInput);
        }
      }
      clearFieldError(discountValueInput);
    }

    if (discountTypeSelect) {
      discountTypeSelect.addEventListener("change", updateDiscountTypeUI);
      updateDiscountTypeUI();
    }

    // ─── Movie Scope Toggling ───

    if (movieScopeAll && movieScopeSelected && movieSelectContainer) {
      movieScopeAll.addEventListener("change", function () {
        if (this.checked) {
          movieSelectContainer.classList.add("d-none");
          movieSelectContainer.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = false);
          if (movieScrollBox) clearFieldError(movieScrollBox, movieSelectContainer);
        }
      });

      movieScopeSelected.addEventListener("change", function () {
        if (this.checked) {
          movieSelectContainer.classList.remove("d-none");
        }
      });
    }

    // ─── Theater Scope Toggling ───

    if (theaterScopeAll && theaterScopeSelected && theaterSelectContainer) {
      theaterScopeAll.addEventListener("change", function () {
        if (this.checked) {
          theaterSelectContainer.classList.add("d-none");
          theaterSelectContainer.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = false);
          if (theaterScrollBox) clearFieldError(theaterScrollBox, theaterSelectContainer);
        }
      });

      theaterScopeSelected.addEventListener("change", function () {
        if (this.checked) {
          theaterSelectContainer.classList.remove("d-none");
        }
      });
    }

    // ─── Real-Time Error Cleanup on Input ───

    if (titleInput) {
      titleInput.addEventListener("input", () => clearFieldError(titleInput));
    }
    if (descriptionInput) {
      descriptionInput.addEventListener("input", () => clearFieldError(descriptionInput));
    }
    if (discountValueInput) {
      discountValueInput.addEventListener("input", () => clearFieldError(discountValueInput));
    }
    if (maxDiscountInput) {
      maxDiscountInput.addEventListener("input", () => clearFieldError(maxDiscountInput));
    }
    if (minBookingAmountInput) {
      minBookingAmountInput.addEventListener("input", () => clearFieldError(minBookingAmountInput));
    }
    if (statusSelect) {
      statusSelect.addEventListener("change", () => clearFieldError(statusSelect));
    }
    if (startDateInput) {
      const handleStartChange = () => {
        clearFieldError(startDateInput);
        clearFieldError(expiryDateInput);
        const todayMin = `${getTodayDateIST()}T00:00`;
        if (isEditMode && startDateInput.value.trim() !== initialStartVal) {
          startDateInput.min = todayMin;
        }
        if (expiryDateInput) {
          expiryDateInput.min = startDateInput.value || todayMin;
        }
      };
      startDateInput.addEventListener("input", handleStartChange);
      startDateInput.addEventListener("change", handleStartChange);
      startDateInput.addEventListener("blur", () => {
        const startVal = startDateInput.value.trim();
        if (!startVal) {
          setFieldError(startDateInput, "Start date and time are required.");
        } else if (isNaN(new Date(startVal).getTime())) {
          setFieldError(startDateInput, "Please enter a valid start date and time.");
        } else if ((!isEditMode || startVal !== initialStartVal) && startVal.slice(0, 10) < getTodayDateIST()) {
          setFieldError(startDateInput, "Start date cannot be in the past.");
        }
      });
    }
    if (expiryDateInput) {
      expiryDateInput.addEventListener("input", () => clearFieldError(expiryDateInput));
      expiryDateInput.addEventListener("change", () => clearFieldError(expiryDateInput));
    }

    if (movieSelectContainer) {
      movieSelectContainer.addEventListener("change", () => {
        if (movieScrollBox) clearFieldError(movieScrollBox, movieSelectContainer);
      });
    }
    if (theaterSelectContainer) {
      theaterSelectContainer.addEventListener("change", () => {
        if (theaterScrollBox) clearFieldError(theaterScrollBox, theaterSelectContainer);
      });
    }

    // ─── Form Validation Function ───

    function validateForm() {
      const errors = [];
      let dateRelationshipError = false;

      // 1. Title validation
      const titleVal = titleInput ? titleInput.value.trim() : "";
      if (!titleVal) {
        errors.push({
          field: titleInput,
          message: "Offer title is required."
        });
      } else if (titleVal.length > 100) {
        errors.push({
          field: titleInput,
          message: "Offer title cannot exceed 100 characters."
        });
      }

      // 2. Description validation
      const descVal = descriptionInput ? descriptionInput.value.trim() : "";
      if (!descVal) {
        errors.push({
          field: descriptionInput,
          message: "Offer description is required."
        });
      } else if (descVal.length > 500) {
        errors.push({
          field: descriptionInput,
          message: "Offer description cannot exceed 500 characters."
        });
      }

      // 3. Discount configuration
      const discType = discountTypeSelect ? discountTypeSelect.value : "percentage";
      const discRaw = discountValueInput ? discountValueInput.value.trim() : "";
      const discVal = parseFloat(discRaw);

      if (!discRaw || isNaN(discVal)) {
        errors.push({
          field: discountValueInput,
          message: "Discount value is required."
        });
      } else if (discVal <= 0) {
        errors.push({
          field: discountValueInput,
          message: "Discount value must be greater than zero."
        });
      } else if (discType === "percentage" && discVal > 100) {
        errors.push({
          field: discountValueInput,
          message: "Percentage discount cannot exceed 100%."
        });
      }

      // Maximum discount (percentage only)
      if (discType === "percentage" && maxDiscountInput) {
        const maxRaw = maxDiscountInput.value.trim();
        if (maxRaw !== "") {
          const maxVal = parseFloat(maxRaw);
          if (isNaN(maxVal) || maxVal <= 0) {
            errors.push({
              field: maxDiscountInput,
              message: "Maximum discount cap must be a valid positive amount."
            });
          }
        }
      }

      // Minimum booking amount
      if (minBookingAmountInput) {
        const minRaw = minBookingAmountInput.value.trim();
        if (minRaw !== "") {
          const minVal = parseFloat(minRaw);
          if (isNaN(minVal) || minVal < 0) {
            errors.push({
              field: minBookingAmountInput,
              message: "Minimum booking subtotal cannot be negative."
            });
          }
        }
      }

      // 4. Administrative Status
      if (statusSelect) {
        const statusVal = statusSelect.value;
        if (!statusVal || !["active", "inactive"].includes(statusVal)) {
          errors.push({
            field: statusSelect,
            message: "Administrative status must be active or inactive."
          });
        }
      }

      // 5. Movie Scope
      if (movieScopeSelected && movieScopeSelected.checked) {
        const checkedMovies = movieSelectContainer ? movieSelectContainer.querySelectorAll('input[type="checkbox"]:checked') : [];
        if (checkedMovies.length === 0) {
          errors.push({
            field: movieScrollBox || movieSelectContainer,
            container: movieSelectContainer,
            message: "Please select at least one movie when Specific Selected Movies is chosen."
          });
        }
      }

      // 6. Theater Scope
      if (theaterScopeSelected && theaterScopeSelected.checked) {
        const checkedTheaters = theaterSelectContainer ? theaterSelectContainer.querySelectorAll('input[type="checkbox"]:checked') : [];
        if (checkedTheaters.length === 0) {
          errors.push({
            field: theaterScrollBox || theaterSelectContainer,
            container: theaterSelectContainer,
            message: "Please select at least one theater when Specific Selected Theaters is chosen."
          });
        }
      }

      // 6b. Promotional Banner Image (optional, max 5 MB)
      if (imageInput && imageInput.files && imageInput.files[0] && window.GFUploadHelper) {
        const imageCheck = window.GFUploadHelper.validateUploadFile(imageInput.files[0], {
          kind: "image",
          maxBytes: window.GFUploadHelper.LIMITS.offerBanner,
          typeMessage: "Offer banner must be an image file (JPG, PNG, WebP).",
          sizeMessage: "Your offer banner is too large. Please select a smaller image."
        });
        if (!imageCheck.valid) {
          errors.push({
            field: imageInput,
            message: imageCheck.message
          });
        }
      }

      // 7. Schedule & Validity Timeline
      const startVal = startDateInput ? startDateInput.value.trim() : "";
      const expiryVal = expiryDateInput ? expiryDateInput.value.trim() : "";

      if (!startVal) {
        errors.push({
          field: startDateInput,
          message: "Start date and time are required."
        });
      }
      if (!expiryVal) {
        errors.push({
          field: expiryDateInput,
          message: "Expiry date and time are required."
        });
      }

      if (startVal && expiryVal) {
        const startDate = new Date(startVal);
        const expiryDate = new Date(expiryVal);

        const isStartValid = !isNaN(startDate.getTime());
        const isExpiryValid = !isNaN(expiryDate.getTime());

        if (!isStartValid) {
          errors.push({
            field: startDateInput,
            message: "Please enter a valid start date and time."
          });
        }
        if (!isExpiryValid) {
          errors.push({
            field: expiryDateInput,
            message: "Please enter a valid expiry date and time."
          });
        }

        if (isStartValid && (!isEditMode || startVal !== initialStartVal) && startVal.slice(0, 10) < getTodayDateIST()) {
          errors.push({
            field: startDateInput,
            message: "Start date cannot be in the past."
          });
        }

        if (isStartValid && isExpiryValid) {
          if (expiryDate <= startDate) {
            dateRelationshipError = true;
            errors.push({
              field: expiryDateInput,
              message: "Expiry date must be later than the start date."
            });
          }
        }
      }

      return {
        isValid: errors.length === 0,
        errors,
        dateRelationshipError
      };
    }

    // ─── Form Submission Handler ───

    form.addEventListener("submit", async function (e) {
      e.preventDefault();

      if (isSubmitting) return;

      clearAllErrors();

      const validation = validateForm();

      if (!validation.isValid) {
        // Display inline errors
        validation.errors.forEach(err => {
          setFieldError(err.field, err.message, err.container);
        });

        // Focus & scroll to first invalid field
        const firstInvalid = form.querySelector(".is-invalid");
        if (firstInvalid) {
          firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
          if (typeof firstInvalid.focus === "function") {
            try { firstInvalid.focus(); } catch (_) {}
          }
        }

        // Custom notification summary
        if (typeof window.showToast === "function") {
          if (validation.dateRelationshipError) {
            window.showToast("Expiry date must be later than the start date.", "error");
          } else {
            window.showToast("Please complete all required fields.", "warning");
          }
        }
        return;
      }

      // Valid form — initiate AJAX submission with loading state
      isSubmitting = true;
      if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-2"></i> ${isEditMode ? "Updating Offer..." : "Creating Offer..."}`;
      }

      if (typeof window.showToast === "function") {
        window.showToast("Offer details are being submitted.", "info", 2000);
      }

      try {
        const formData = new FormData(form);
        const actionUrl = form.getAttribute("action") || window.location.pathname;

        const response = await fetch(actionUrl, {
          method: "POST",
          body: formData,
          headers: {
            "Accept": "application/json"
          }
        });

        const parsed = window.GFUploadHelper
          ? await window.GFUploadHelper.parseUploadResponse(response, {
              tooLargeMessage: "Your offer banner is too large. Please select a smaller image.",
              fallbackErrorMessage: "Failed to create offer. Please check the form errors."
            })
          : {
              ok: response.ok,
              status: response.status,
              isTooLarge: response.status === 413,
              data: response.status === 413 ? null : await response.json().catch(() => null),
              message: response.status === 413 ? "Your offer banner is too large. Please select a smaller image." : ""
            };

        const result = parsed.data;

        if (parsed.ok && result && result.success) {
          if (typeof window.showToast === "function") {
            window.showToast(result.message || (isEditMode ? "Offer updated successfully." : "Promotional offer created successfully."), "success", 3000);
          }
          // Redirect to offers list
          setTimeout(() => {
            window.location.href = result.redirectUrl || "/admin/offers";
          }, 800);
        } else {
          // Re-enable form
          isSubmitting = false;
          if (btnSubmit) {
            btnSubmit.disabled = false;
            btnSubmit.innerHTML = originalSubmitHtml;
          }

          const errorMsg = parsed.message || (result && result.message) || "Failed to create offer. Please check the form errors.";
          if (parsed.isTooLarge && imageInput) {
            setFieldError(imageInput, errorMsg);
          }
          if (typeof window.showToast === "function") {
            window.showToast(errorMsg, "error", 4000);
          }

          // If backend provided detailed validation error messages, highlight matching fields
          if (result && Array.isArray(result.errors)) {
            result.errors.forEach(msg => {
              const lower = msg.toLowerCase();
              if (lower.includes("title") && titleInput) setFieldError(titleInput, msg);
              else if (lower.includes("description") && descriptionInput) setFieldError(descriptionInput, msg);
              else if (lower.includes("image") || lower.includes("banner")) { if (imageInput) setFieldError(imageInput, msg); }
              else if (lower.includes("discount value") && discountValueInput) setFieldError(discountValueInput, msg);
              else if (lower.includes("maximum discount") && maxDiscountInput) setFieldError(maxDiscountInput, msg);
              else if (lower.includes("minimum booking") && minBookingAmountInput) setFieldError(minBookingAmountInput, msg);
              else if (lower.includes("start date") && startDateInput) setFieldError(startDateInput, msg);
              else if (lower.includes("expiry") && expiryDateInput) setFieldError(expiryDateInput, msg);
              else if (lower.includes("movie") && movieSelectContainer) setFieldError(movieScrollBox || movieSelectContainer, msg, movieSelectContainer);
              else if (lower.includes("theater") && theaterSelectContainer) setFieldError(theaterScrollBox || theaterSelectContainer, msg, theaterSelectContainer);
            });
          }
        }
      } catch (networkErr) {
        console.error("Offer submission error:", networkErr);
        isSubmitting = false;
        if (btnSubmit) {
          btnSubmit.disabled = false;
          btnSubmit.innerHTML = originalSubmitHtml;
        }
        if (typeof window.showToast === "function") {
          window.showToast("Network error. Please try again.", "error", 4000);
        }
      }
    });
  });
})();

