/**
 * GoldenFrames – Forgot Password Page Client-Side Script
 * Handles form validation and UI interactions.
 */
(function () {
    'use strict';

    // DOM Elements
    const form = document.getElementById('forgot-password-form');
    const emailInput = document.getElementById('fp-email');
    const submitBtn = document.getElementById('fp-submit-btn');
    const feedbackEl = document.getElementById('fp-email-feedback');

    /**
     * Validates an email address format.
     * @param {string} value
     * @returns {boolean}
     */
    function isValidEmail(value) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
    }

    /**
     * Validates a phone number format (basic: 10+ digits, with optional +country code).
     * @param {string} value
     * @returns {boolean}
     */
    function isValidPhone(value) {
        const cleaned = value.replace(/[\s\-().]/g, '');
        return /^\+?\d{10,15}$/.test(cleaned);
    }

    /**
     * Marks the input as invalid and shows feedback.
     * @param {string} message
     */
    function showError(message) {
        emailInput.classList.add('is-invalid');
        emailInput.classList.remove('is-valid');
        feedbackEl.textContent = message;
        feedbackEl.style.display = 'block';
    }

    /**
     * Clears validation states.
     */
    function clearValidation() {
        emailInput.classList.remove('is-invalid', 'is-valid');
        feedbackEl.style.display = 'none';
    }

    /**
     * Marks the input as valid.
     */
    function showValid() {
        emailInput.classList.remove('is-invalid');
        emailInput.classList.add('is-valid');
        feedbackEl.style.display = 'none';
    }

    // Real-time validation on input
    if (emailInput) {
        emailInput.addEventListener('input', function () {
            const val = this.value.trim();
            if (val.length === 0) {
                clearValidation();
                return;
            }
            if (isValidEmail(val) || isValidPhone(val)) {
                showValid();
            } else {
                // Don't show error while typing – only clear valid state
                emailInput.classList.remove('is-valid');
                feedbackEl.style.display = 'none';
            }
        });

        // Show error on blur if invalid
        emailInput.addEventListener('blur', function () {
            const val = this.value.trim();
            if (val.length > 0 && !isValidEmail(val) && !isValidPhone(val)) {
                showError('Please enter a valid email address or phone number.');
            }
        });
    }

    // Form submission validation
    if (form) {
        form.addEventListener('submit', function (e) {
            const val = emailInput.value.trim();

            if (!val) {
                e.preventDefault();
                showError('This field is required.');
                emailInput.focus();
                return;
            }

            if (!isValidEmail(val) && !isValidPhone(val)) {
                e.preventDefault();
                showError('Please enter a valid email address or phone number.');
                emailInput.focus();
                return;
            }

            // Show loading state
            submitBtn.classList.add('is-loading');
            submitBtn.setAttribute('disabled', 'true');
        });
    }

    // Auto-dismiss success/error alerts after 6 seconds
    const alerts = document.querySelectorAll('.fp-alert');
    alerts.forEach(function (alert) {
        setTimeout(function () {
            alert.style.transition = 'opacity 0.4s ease, transform 0.4s ease';
            alert.style.opacity = '0';
            alert.style.transform = 'translateY(-8px)';
            setTimeout(function () {
                alert.style.display = 'none';
            }, 400);
        }, 6000);
    });
})();
