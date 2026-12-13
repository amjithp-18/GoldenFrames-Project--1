/**
 * GoldenFrames Admin — Manual Movie Creation & Mode Switcher
 * Handles TMDB/Manual tab switching, image upload previews,
 * dynamic cast management, client validation, and FormData submission.
 */

(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    const tabTmdbBtn = document.getElementById("tabTmdbBtn");
    const tabManualBtn = document.getElementById("tabManualBtn");
    const tmdbModeSection = document.getElementById("tmdbModeSection");
    const manualModeSection = document.getElementById("manualModeSection");
    const pageSubTitle = document.querySelector(".page-sub");

    // ─── Mode Switching ───
    function switchMode(mode) {
      const isManual = mode === "manual";
      if (tabTmdbBtn) tabTmdbBtn.classList.toggle("active", !isManual);
      if (tabManualBtn) tabManualBtn.classList.toggle("active", isManual);

      if (tmdbModeSection) tmdbModeSection.style.display = isManual ? "none" : "block";
      if (manualModeSection) manualModeSection.style.display = isManual ? "block" : "none";

      if (pageSubTitle) {
        pageSubTitle.textContent = isManual
          ? "Manual Movie Catalog Entry"
          : "TMDB Cinema Catalog Integration";
      }
    }

    if (tabTmdbBtn) {
      tabTmdbBtn.addEventListener("click", () => switchMode("tmdb"));
    }
    if (tabManualBtn) {
      tabManualBtn.addEventListener("click", () => switchMode("manual"));
    }

    // Support URL parameter ?mode=manual or ?tab=manual
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get("mode") === "manual" || urlParams.get("tab") === "manual") {
      switchMode("manual");
    }

    // ─── Manual Form Elements ───
    const manualForm = document.getElementById("manualMovieForm");
    if (!manualForm) return;

    const titleInput = document.getElementById("manualTitle");
    const overviewInput = document.getElementById("manualOverview");
    const releaseDateInput = document.getElementById("manualReleaseDate");
    const runtimeInput = document.getElementById("manualRuntime");
    const languageInput = document.getElementById("manualLanguage");
    const trailerUrlInput = document.getElementById("manualTrailerUrl");

    const posterInput = document.getElementById("manualPosterInput");
    const posterPreviewFrame = document.getElementById("posterPreviewFrame");
    const posterPreviewImg = document.getElementById("posterPreviewImg");
    const posterPlaceholder = document.getElementById("posterPlaceholder");
    const replacePosterBtn = document.getElementById("replacePosterBtn");

    const backdropInput = document.getElementById("manualBackdropInput");
    const backdropPreviewFrame = document.getElementById("backdropPreviewFrame");
    const backdropPreviewImg = document.getElementById("backdropPreviewImg");
    const backdropPlaceholder = document.getElementById("backdropPlaceholder");
    const replaceBackdropBtn = document.getElementById("replaceBackdropBtn");
    const removeBackdropBtn = document.getElementById("removeBackdropBtn");

    const castMemberInput = document.getElementById("castMemberInput");
    const addCastBtn = document.getElementById("addCastBtn");
    const castChipsList = document.getElementById("castChipsList");

    const btnSaveMovie = document.getElementById("btnSaveManualMovie");
    const originalSaveHtml = btnSaveMovie ? btnSaveMovie.innerHTML : "";

    const removeBackdropFlag = document.getElementById("removeBackdropFlag");
    const isEditMode = manualForm.dataset.mode === "edit";
    const hasExistingPoster = manualForm.dataset.hasPoster === "true";

    let castMembers = [];
    if (castChipsList && castChipsList.dataset.initialCast) {
      try {
        const parsed = JSON.parse(castChipsList.dataset.initialCast);
        if (Array.isArray(parsed)) {
          castMembers = parsed.filter(Boolean);
        }
      } catch (_) {}
    }
    let isSubmitting = false;
    const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

    // ─── Toast Helper ───
    function notify(msg, type = "success") {
      if (typeof window.gfAddMovieToast === "function") {
        window.gfAddMovieToast(msg, type);
      }
    }

    // ─── Inline Validation Helpers ───
    function setFieldError(el, message, container) {
      if (!el) return;
      el.classList.add("is-invalid");
      const targetParent = container || el.parentElement;
      if (!targetParent) return;

      const existing = targetParent.querySelector(".invalid-feedback-custom");
      if (existing) existing.remove();

      const err = document.createElement("div");
      err.className = "invalid-feedback-custom";
      err.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i><span>${escapeHtml(message)}</span>`;
      targetParent.appendChild(err);
    }

    function clearFieldError(el, container) {
      if (!el) return;
      el.classList.remove("is-invalid");
      const targetParent = container || el.parentElement;
      if (targetParent) {
        const existing = targetParent.querySelector(".invalid-feedback-custom");
        if (existing) existing.remove();
      }
    }

    function clearAllErrors() {
      manualForm.querySelectorAll(".is-invalid").forEach((el) => el.classList.remove("is-invalid"));
      manualForm.querySelectorAll(".invalid-feedback-custom").forEach((el) => el.remove());
    }

    function escapeHtml(str) {
      if (!str) return "";
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    }

    // ─── Image Upload & Preview Logic ───
    function handleImageSelection(fileInput, previewImg, placeholder, frameEl, replaceBtn, removeBtn, containerEl) {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;

      if (!file.type.startsWith("image/")) {
        fileInput.value = "";
        setFieldError(frameEl, "Please select a valid image file (JPG, PNG, WebP).", containerEl);
        notify("Only image files are allowed.", "error");
        return;
      }

      if (file.size > MAX_FILE_SIZE) {
        fileInput.value = "";
        setFieldError(frameEl, "Image file size must not exceed 5MB.", containerEl);
        notify("Image file size exceeds 5MB limit.", "error");
        return;
      }

      clearFieldError(frameEl, containerEl);

      const reader = new FileReader();
      reader.onload = function (e) {
        previewImg.src = e.target.result;
        previewImg.style.display = "block";
        placeholder.style.display = "none";
        if (replaceBtn) replaceBtn.style.display = "inline-flex";
        if (removeBtn) removeBtn.style.display = "inline-flex";
      };
      reader.readAsDataURL(file);
    }

    if (posterPreviewFrame && posterInput) {
      posterPreviewFrame.addEventListener("click", () => posterInput.click());
      if (replacePosterBtn) {
        replacePosterBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          posterInput.click();
        });
      }
      posterInput.addEventListener("change", () => {
        handleImageSelection(
          posterInput,
          posterPreviewImg,
          posterPlaceholder,
          posterPreviewFrame,
          replacePosterBtn,
          null,
          posterPreviewFrame.closest(".image-upload-group")
        );
      });
    }

    if (backdropPreviewFrame && backdropInput) {
      backdropPreviewFrame.addEventListener("click", () => backdropInput.click());
      if (replaceBackdropBtn) {
        replaceBackdropBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          backdropInput.click();
        });
      }
      if (removeBackdropBtn) {
        removeBackdropBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          backdropInput.value = "";
          backdropPreviewImg.src = "";
          backdropPreviewImg.style.display = "none";
          backdropPlaceholder.style.display = "block";
          replaceBackdropBtn.style.display = "none";
          removeBackdropBtn.style.display = "none";
          if (removeBackdropFlag) removeBackdropFlag.value = "true";
          clearFieldError(backdropPreviewFrame, backdropPreviewFrame.closest(".image-upload-group"));
        });
      }
      backdropInput.addEventListener("change", () => {
        if (removeBackdropFlag) removeBackdropFlag.value = "false";
        handleImageSelection(
          backdropInput,
          backdropPreviewImg,
          backdropPlaceholder,
          backdropPreviewFrame,
          replaceBackdropBtn,
          removeBackdropBtn,
          backdropPreviewFrame.closest(".image-upload-group")
        );
      });
    }

    // ─── Dynamic Cast Management ───
    function renderCastChips() {
      if (!castChipsList) return;
      castChipsList.innerHTML = "";
      castMembers.forEach((name, idx) => {
        const chip = document.createElement("span");
        chip.className = "cast-chip";
        chip.innerHTML = `
          <span>${escapeHtml(name)}</span>
          <button type="button" class="cast-chip-remove" data-index="${idx}" aria-label="Remove ${escapeHtml(name)}">
            <i class="fa-solid fa-xmark"></i>
          </button>
        `;
        castChipsList.appendChild(chip);
      });
    }
    renderCastChips();

    function addCastMember() {
      if (!castMemberInput) return;
      const val = castMemberInput.value.trim();
      if (!val) return;

      const exists = castMembers.some((c) => c.toLowerCase() === val.toLowerCase());
      if (exists) {
        notify("This cast member is already added.", "info");
        castMemberInput.value = "";
        return;
      }

      castMembers.push(val);
      castMemberInput.value = "";
      renderCastChips();
    }

    if (addCastBtn) {
      addCastBtn.addEventListener("click", addCastMember);
    }

    if (castMemberInput) {
      castMemberInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addCastMember();
        }
      });
    }

    if (castChipsList) {
      castChipsList.addEventListener("click", (e) => {
        const btn = e.target.closest(".cast-chip-remove");
        if (!btn) return;
        const idx = parseInt(btn.dataset.index, 10);
        if (!isNaN(idx) && idx >= 0 && idx < castMembers.length) {
          castMembers.splice(idx, 1);
          renderCastChips();
        }
      });
    }

    // ─── Real-time Error Clearing ───
    [titleInput, overviewInput, releaseDateInput, runtimeInput, languageInput, trailerUrlInput].forEach((input) => {
      if (!input) return;
      input.addEventListener("input", () => clearFieldError(input));
      input.addEventListener("change", () => clearFieldError(input));
    });

    // ─── Client-Side Validation ───
    function validateManualForm() {
      const errors = [];

      const titleVal = titleInput ? titleInput.value.trim() : "";
      if (!titleVal) {
        errors.push({ el: titleInput, message: "Movie title is required." });
      }

      const overviewVal = overviewInput ? overviewInput.value.trim() : "";
      if (!overviewVal) {
        errors.push({ el: overviewInput, message: "Movie overview is required." });
      }

      const releaseVal = releaseDateInput ? releaseDateInput.value.trim() : "";
      if (!releaseVal) {
        errors.push({ el: releaseDateInput, message: "Release date is required." });
      } else {
        const d = new Date(releaseVal);
        if (isNaN(d.getTime())) {
          errors.push({ el: releaseDateInput, message: "Please enter a valid release date." });
        }
      }

      const runtimeRaw = runtimeInput ? runtimeInput.value.trim() : "";
      const runtimeNum = Number(runtimeRaw);
      if (!runtimeRaw || isNaN(runtimeNum) || runtimeNum <= 0) {
        errors.push({ el: runtimeInput, message: "Runtime must be a positive number of minutes." });
      }

      const langVal = languageInput ? languageInput.value.trim() : "";
      if (!langVal) {
        errors.push({ el: languageInput, message: "Language is required." });
      }

      if (!hasExistingPoster && (!posterInput || !posterInput.files || posterInput.files.length === 0)) {
        errors.push({
          el: posterPreviewFrame,
          container: posterPreviewFrame ? posterPreviewFrame.closest(".image-upload-group") : null,
          message: "Poster image is required.",
        });
      }

      const trailerVal = trailerUrlInput ? trailerUrlInput.value.trim() : "";
      if (trailerVal) {
        try {
          const parsedUrl = new URL(trailerVal);
          if (!["http:", "https:"].includes(parsedUrl.protocol)) {
            errors.push({ el: trailerUrlInput, message: "Trailer URL must start with http:// or https://." });
          }
        } catch (_) {
          errors.push({ el: trailerUrlInput, message: "Please enter a valid trailer URL." });
        }
      }

      return errors;
    }

    // ─── Form Submission ───
    manualForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (isSubmitting) return;

      clearAllErrors();

      // If user typed a cast member in input without clicking Add, include it automatically
      if (castMemberInput && castMemberInput.value.trim()) {
        addCastMember();
      }

      const validationErrors = validateManualForm();
      if (validationErrors.length > 0) {
        validationErrors.forEach((err) => setFieldError(err.el, err.message, err.container));

        const firstInvalid = manualForm.querySelector(".is-invalid");
        if (firstInvalid) {
          firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
          if (typeof firstInvalid.focus === "function") {
            try { firstInvalid.focus(); } catch (_) {}
          }
        }

        notify(validationErrors[0].message, "error");
        return;
      }

      isSubmitting = true;
      if (btnSaveMovie) {
        btnSaveMovie.disabled = true;
        btnSaveMovie.innerHTML = `<span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span><span>${isEditMode ? "Updating Movie..." : "Saving Movie..."}</span>`;
      }

      try {
        const formData = new FormData(manualForm);

        // Append cast array explicitly as JSON string so backend parses cleanly
        formData.delete("cast");
        formData.append("cast", JSON.stringify(castMembers));

        // Explicit checkbox boolean handling
        const isActiveCb = document.getElementById("manualIsActive");
        const isFeaturedCb = document.getElementById("manualIsFeatured");
        const isTrendingCb = document.getElementById("manualIsTrending");
        formData.set("isActive", isActiveCb && isActiveCb.checked ? "true" : "false");
        formData.set("isFeatured", isFeaturedCb && isFeaturedCb.checked ? "true" : "false");
        formData.set("isTrending", isTrendingCb && isTrendingCb.checked ? "true" : "false");

        const actionUrl = manualForm.getAttribute("action") || "/admin/movies/manual";
        const response = await fetch(actionUrl, {
          method: "POST",
          body: formData,
          headers: {
            Accept: "application/json",
          },
        });

        const result = await response.json().catch(() => null);

        if (response.ok && result && result.success) {
          notify(result.message || "Movie created successfully!", "success");
          setTimeout(() => {
            window.location.href = result.redirectUrl || "/admin/movies/manage";
          }, 700);
        } else {
          isSubmitting = false;
          if (btnSaveMovie) {
            btnSaveMovie.disabled = false;
            btnSaveMovie.innerHTML = originalSaveHtml;
          }

          const errMsg = (result && result.message) || "Failed to save movie. Please check your entries.";
          notify(errMsg, "error");

          if (result && Array.isArray(result.errors)) {
            result.errors.forEach((errObj) => {
              if (errObj.field === "title" && titleInput) setFieldError(titleInput, errObj.message);
              else if (errObj.field === "overview" && overviewInput) setFieldError(overviewInput, errObj.message);
              else if (errObj.field === "releaseDate" && releaseDateInput) setFieldError(releaseDateInput, errObj.message);
              else if (errObj.field === "runtime" && runtimeInput) setFieldError(runtimeInput, errObj.message);
              else if (errObj.field === "language" && languageInput) setFieldError(languageInput, errObj.message);
              else if (errObj.field === "trailerUrl" && trailerUrlInput) setFieldError(trailerUrlInput, errObj.message);
              else if (errObj.field === "poster" && posterPreviewFrame) {
                setFieldError(posterPreviewFrame, errObj.message, posterPreviewFrame.closest(".image-upload-group"));
              }
            });
          }
        }
      } catch (networkErr) {
        console.error("Manual movie submission error:", networkErr);
        isSubmitting = false;
        if (btnSaveMovie) {
          btnSaveMovie.disabled = false;
          btnSaveMovie.innerHTML = originalSaveHtml;
        }
        notify("Network error while saving movie. Please try again.", "error");
      }
    });
  });
})();

