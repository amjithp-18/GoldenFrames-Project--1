/**
 * otp.js – GoldenFrames OTP Verification Page
 * Handles: auto-focus navigation, paste, countdown timer, resend, form submit
 */

(function () {
    'use strict';

    /* ---- DOM References ---- */
    const form        = document.getElementById('otp-form');
    const inputs      = Array.from(document.querySelectorAll('.otp-box'));
    const verifyBtn   = document.getElementById('otp-verify-btn');
    const resendBtn   = document.getElementById('resend-btn');
    const timerEl     = document.getElementById('timer-display');
    const timerWrapper = document.getElementById('otp-timer-wrapper');
    const errorEl     = document.getElementById('otp-error');

    const OTP_TIMER_SECONDS = 45;
    let countdown;

    /* ======================================================
       1. OTP Input Navigation & Keyboard Handling
       ====================================================== */
    inputs.forEach((input, index) => {
        /* Filter non-numeric input */
        input.addEventListener('keydown', (e) => {
            const allowed = ['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
            if (!allowed.includes(e.key) && !/^\d$/.test(e.key)) {
                e.preventDefault();
            }
        });

        input.addEventListener('input', (e) => {
            const val = e.target.value.replace(/\D/g, '');
            input.value = val ? val[val.length - 1] : '';

            clearError();

            if (input.value) {
                input.classList.add('filled');
                // Auto-advance to next box
                if (index < inputs.length - 1) {
                    inputs[index + 1].focus();
                }
            } else {
                input.classList.remove('filled');
            }
        });

        /* Backspace: clear current then move back */
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace') {
                if (!input.value && index > 0) {
                    inputs[index - 1].focus();
                    inputs[index - 1].value = '';
                    inputs[index - 1].classList.remove('filled');
                }
            }
            /* Arrow navigation */
            if (e.key === 'ArrowLeft' && index > 0) {
                inputs[index - 1].focus();
            }
            if (e.key === 'ArrowRight' && index < inputs.length - 1) {
                inputs[index + 1].focus();
            }
        });

        /* Click: select all text in box */
        input.addEventListener('click', () => input.select());
    });

    /* ======================================================
       2. Paste Handling – spread digits across boxes
       ====================================================== */
    inputs[0].addEventListener('paste', (e) => {
        e.preventDefault();
        const pastedData = (e.clipboardData || window.clipboardData)
            .getData('text')
            .replace(/\D/g, '')
            .slice(0, inputs.length);

        if (!pastedData) return;

        pastedData.split('').forEach((digit, i) => {
            if (inputs[i]) {
                inputs[i].value = digit;
                inputs[i].classList.add('filled');
            }
        });

        // Focus last filled or last box
        const lastIndex = Math.min(pastedData.length, inputs.length) - 1;
        inputs[lastIndex].focus();
        clearError();
    });

    /* Also handle paste on any box */
    inputs.forEach((input, index) => {
        if (index === 0) return; // already handled above
        input.addEventListener('paste', (e) => {
            e.preventDefault();
            const pastedData = (e.clipboardData || window.clipboardData)
                .getData('text')
                .replace(/\D/g, '')
                .slice(0, inputs.length - index);

            pastedData.split('').forEach((digit, i) => {
                if (inputs[index + i]) {
                    inputs[index + i].value = digit;
                    inputs[index + i].classList.add('filled');
                }
            });

            const lastIndex = Math.min(index + pastedData.length, inputs.length) - 1;
            inputs[lastIndex].focus();
            clearError();
        });
    });

    /* ======================================================
       3. Form Submission & Validation
       ====================================================== */
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        clearError();

        const otp = inputs.map(i => i.value).join('');

        if (otp.length < inputs.length) {
            showError('Please enter all 6 digits.');
            shakeInputs();
            return;
        }

        // Simulate loading state
        verifyBtn.disabled = true;
        verifyBtn.textContent = 'Verifying…';

        // Submit the form programmatically after brief feedback
        setTimeout(() => {
            form.submit();
        }, 400);
    });

    /* ======================================================
       4. Countdown Timer & Resend Logic
       ====================================================== */
    function startTimer(seconds) {
        let remaining = seconds;
        resendBtn.disabled = true;
        timerWrapper.classList.remove('hidden');
        updateTimerDisplay(remaining);

        clearInterval(countdown);
        countdown = setInterval(() => {
            remaining -= 1;
            updateTimerDisplay(remaining);

            if (remaining <= 0) {
                clearInterval(countdown);
                timerWrapper.classList.add('hidden');
                resendBtn.disabled = false;
                resendBtn.focus();
            }
        }, 1000);
    }

    function updateTimerDisplay(secs) {
        const mm = String(Math.floor(secs / 60)).padStart(2, '0');
        const ss = String(secs % 60).padStart(2, '0');
        timerEl.textContent = `${mm}:${ss}`;
    }

    resendBtn.addEventListener('click', async () => {
        if (resendBtn.disabled) return;

        try {
            const response = await fetch("/resend-otp", {
                method: "POST"
            });

            const data = await response.json();

            if (!data.success) {
                alert(data.message || "Failed to resend OTP.");
                return;
            }

            // Clear all inputs
            inputs.forEach(i => {
                i.value = '';
                i.classList.remove('filled', 'otp-shake');
            });
            inputs[0].focus();
            clearError();

            // Show subtle feedback
            resendBtn.textContent = 'Code Sent!';
            setTimeout(() => { resendBtn.textContent = 'Resend Code'; }, 2000);

            // Restart timer
            startTimer(OTP_TIMER_SECONDS);

        } catch (err) {
            console.error(err);
            alert("Something went wrong.");
        }
    });

    /* ======================================================
       5. Helpers
       ====================================================== */
    function showError(msg) {
        errorEl.textContent = msg;
    }

    function clearError() {
        errorEl.textContent = '';
    }

    function shakeInputs() {
        inputs.forEach(i => {
            i.classList.remove('otp-shake');
            // Force reflow to restart animation
            void i.offsetWidth;
            i.classList.add('otp-shake');
        });
        setTimeout(() => {
            inputs.forEach(i => i.classList.remove('otp-shake'));
        }, 500);
    }

    /* ======================================================
       6. Initialize
       ====================================================== */
    startTimer(OTP_TIMER_SECONDS);
    // Focus first input on page load
    inputs[0].focus();

})();
