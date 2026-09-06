/**
 * Manager Verify Email / OTP JavaScript
 * Handles OTP auto-focus, backspace navigation, paste functionality, and 30s formatted resend timer
 */

document.addEventListener('DOMContentLoaded', function () {
  const otpInputs = document.querySelectorAll('.otp-input');
  const verifyForm = document.getElementById('verifyOtpForm') || document.getElementById('verifyEmailForm');
  const resendBtn = document.getElementById('resendBtn');
  const timerText = document.getElementById('timerText');
  const countdownSpan = document.getElementById('countdown');

  // Auto-focus the first OTP input on page load
  if (otpInputs.length > 0) {
    otpInputs[0].focus();
  }

  // OTP Input Auto-focus & Navigation
  otpInputs.forEach((input, index) => {
    // Single number filtering & auto-advance
    input.addEventListener('input', function () {
      const val = this.value.replace(/[^0-9]/g, '');
      this.value = val;

      if (val) {
        this.classList.add('filled');
        if (index < otpInputs.length - 1) {
          otpInputs[index + 1].focus();
        }
      } else {
        this.classList.remove('filled');
      }
    });

    // Handle Backspace navigation to previous field
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Backspace' && !this.value && index > 0) {
        otpInputs[index - 1].focus();
      }
    });

    // Handle Paste event for complete 6-digit OTP
    input.addEventListener('paste', function (e) {
      e.preventDefault();
      const pasteData = (e.clipboardData || window.clipboardData).getData('text').trim().replace(/[^0-9]/g, '');

      if (pasteData) {
        const digits = pasteData.split('');
        otpInputs.forEach((inp, idx) => {
          if (digits[idx]) {
            inp.value = digits[idx];
            inp.classList.add('filled');
          }
        });

        // Focus next empty input or last input
        const nextIndex = Math.min(digits.length, otpInputs.length - 1);
        otpInputs[nextIndex].focus();
      }
    });
  });

  // Formats seconds to mm:ss (e.g. 30 -> 00:30)
  function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  // 30-Second Countdown Timer for Resend OTP
  let timeLeft = 30;
  let timerInterval = setInterval(function () {
    timeLeft--;
    if (countdownSpan) {
      countdownSpan.textContent = formatTime(timeLeft);
    }

    if (timeLeft <= 0) {
      clearInterval(timerInterval);
      if (timerText) timerText.classList.add('d-none');
      if (resendBtn) resendBtn.classList.remove('d-none');
    }
  }, 1000);

  // Resend OTP Action
  if (resendBtn) {
    resendBtn.addEventListener('click', function () {
      timeLeft = 30;
      if (countdownSpan) countdownSpan.textContent = formatTime(timeLeft);
      if (timerText) timerText.classList.remove('d-none');
      resendBtn.classList.add('d-none');

      clearInterval(timerInterval);
      timerInterval = setInterval(function () {
        timeLeft--;
        if (countdownSpan) countdownSpan.textContent = formatTime(timeLeft);
        if (timeLeft <= 0) {
          clearInterval(timerInterval);
          if (timerText) timerText.classList.add('d-none');
          resendBtn.classList.remove('d-none');
        }
      }, 1000);
    });
  }

  // Native form submission validation
  if (verifyForm) {
    verifyForm.addEventListener('submit', function (e) {
      let isComplete = true;
      otpInputs.forEach(inp => {
        if (!inp.value) {
          isComplete = false;
        }
      });

      if (!isComplete) {
        e.preventDefault();
        e.stopPropagation();
        for (let i = 0; i < otpInputs.length; i++) {
          if (!otpInputs[i].value) {
            otpInputs[i].focus();
            break;
          }
        }
      }
    });
  }
});
