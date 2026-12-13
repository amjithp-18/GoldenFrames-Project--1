/**
 * GoldenFrames — Customer Checkout Page Client Logic
 * Handles real-time hold countdown, expiration transition,
 * UI warnings, and complete Razorpay payment integration.
 */

document.addEventListener('DOMContentLoaded', () => {
  const checkoutApp = document.getElementById('checkoutApp');
  if (!checkoutApp) return;

  const bookingId = checkoutApp.dataset.bookingId;
  const showId = checkoutApp.dataset.showId;
  const movieTitle = checkoutApp.dataset.movieTitle || 'Movie';
  const userName = checkoutApp.dataset.userName || '';
  const userEmail = checkoutApp.dataset.userEmail || '';
  const expiresAtStr = checkoutApp.dataset.expiresAt;
  const initialRemainingSecs = parseInt(checkoutApp.dataset.remainingSeconds, 10) || 600;

  // DOM Elements
  const timerMinutes = document.getElementById('timerMinutes');
  const timerSeconds = document.getElementById('timerSeconds');
  const timerClock = document.getElementById('checkoutTimerClock');
  const timerProgressBar = document.getElementById('timerProgressBar');
  const timerDescText = document.getElementById('timerDescText');
  const holdExpiredAlert = document.getElementById('holdExpiredAlert');
  const btnPayNow = document.getElementById('btnPayNow');

  // Total duration in ms (10 minutes = 600,000 ms)
  const TOTAL_HOLD_DURATION_MS = 10 * 60 * 1000;
  const expiresAtMs = expiresAtStr
    ? new Date(expiresAtStr).getTime()
    : Date.now() + initialRemainingSecs * 1000;

  let timerInterval = null;
  let isProcessingPayment = false;
  const originalPayBtnHtml = btnPayNow ? btnPayNow.innerHTML : '';

  function resetPayButton() {
    isProcessingPayment = false;
    if (btnPayNow) {
      btnPayNow.disabled = false;
      btnPayNow.innerHTML = btnPayNow.dataset.latestHtml || originalPayBtnHtml;
    }
  }

  function updateTimer() {
    const now = Date.now();
    const remainingMs = expiresAtMs - now;

    if (remainingMs <= 0) {
      clearInterval(timerInterval);
      handleHoldExpired();
      return;
    }

    const totalSeconds = Math.floor(remainingMs / 1000);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;

    if (timerMinutes) timerMinutes.textContent = mins.toString().padStart(2, '0');
    if (timerSeconds) timerSeconds.textContent = secs.toString().padStart(2, '0');

    // Update Progress Bar
    if (timerProgressBar) {
      const percentage = Math.max(0, Math.min(100, (remainingMs / TOTAL_HOLD_DURATION_MS) * 100));
      timerProgressBar.style.width = `${percentage}%`;

      // Warning state when under 2 minutes (120 seconds)
      if (totalSeconds <= 120) {
        timerProgressBar.classList.add('ck-progress-danger');
        if (timerClock) timerClock.classList.add('ck-timer-warning');
        if (timerDescText) {
          timerDescText.textContent = 'Hurry! Less than 2 minutes remaining before your seat reservation expires.';
          timerDescText.classList.add('text-danger');
        }
      }
    }
  }

  function handleHoldExpired() {
    if (timerMinutes) timerMinutes.textContent = '00';
    if (timerSeconds) timerSeconds.textContent = '00';

    if (timerClock) {
      timerClock.classList.add('ck-timer-warning');
    }

    if (timerProgressBar) {
      timerProgressBar.style.width = '0%';
      timerProgressBar.classList.add('ck-progress-danger');
    }

    // Disable Pay Action
    if (btnPayNow) {
      btnPayNow.disabled = true;
      btnPayNow.innerHTML = `
        <i class="bi bi-x-circle me-2"></i>
        <span>Reservation Expired</span>
      `;
    }

    // Reveal Expired Alert
    if (holdExpiredAlert) {
      holdExpiredAlert.classList.remove('d-none');
    }

    if (timerDescText) {
      timerDescText.innerHTML = '<span class="text-danger fw-bold">Hold expired.</span> Your reserved seats have been released back to inventory.';
    }

    document.title = 'Reservation Expired | GoldenFrames';
  }

  // Start timer
  updateTimer();
  timerInterval = setInterval(updateTimer, 1000);

  // ─── Payment Method Selection Management ───
  const payMethodRadios = document.querySelectorAll('input[name="checkoutPaymentMethod"]');
  const optWalletCard = document.getElementById('optWalletCard');
  const optRazorpayCard = document.getElementById('optRazorpayCard');
  const btnPayNowText = document.getElementById('btnPayNowText');
  const walletNoticeAlert = document.getElementById('walletNoticeAlert');
  const walletNoticeText = document.getElementById('walletNoticeText');

  function showCheckoutError(message) {
    if (walletNoticeAlert && walletNoticeText) {
      walletNoticeText.textContent = message;
      walletNoticeAlert.classList.remove('d-none');
      walletNoticeAlert.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function getCurrentTotalAmount() {
    return checkoutApp.dataset.totalAmount || '';
  }

  function handlePaymentMethodChange() {
    const selectedRadio = document.querySelector('input[name="checkoutPaymentMethod"]:checked');
    const method = selectedRadio ? selectedRadio.value : 'razorpay';
    const currentTotal = getCurrentTotalAmount();
    const currentBtnText = document.getElementById('btnPayNowText');

    if (method === 'wallet') {
      if (optWalletCard) optWalletCard.classList.add('selected');
      if (optRazorpayCard) optRazorpayCard.classList.remove('selected');
      if (currentBtnText) currentBtnText.textContent = `Pay ₹${currentTotal} via Wallet`;
      if (walletNoticeAlert) walletNoticeAlert.classList.add('d-none');
    } else {
      if (optRazorpayCard) optRazorpayCard.classList.add('selected');
      if (optWalletCard) optWalletCard.classList.remove('selected');
      if (currentBtnText) currentBtnText.textContent = `Pay ₹${currentTotal}`;
      if (walletNoticeAlert) walletNoticeAlert.classList.add('d-none');
    }
    if (btnPayNow) {
      btnPayNow.dataset.latestHtml = btnPayNow.innerHTML;
    }
  }

  window.refreshCheckoutPaymentUI = handlePaymentMethodChange;

  payMethodRadios.forEach(radio => {
    radio.addEventListener('change', handlePaymentMethodChange);
  });

  if (optWalletCard) {
    optWalletCard.addEventListener('click', (e) => {
      const radio = document.getElementById('payMethodWallet');
      if (radio && !radio.disabled && !radio.checked) {
        radio.checked = true;
        handlePaymentMethodChange();
      }
    });
  }

  if (optRazorpayCard) {
    optRazorpayCard.addEventListener('click', () => {
      const radio = document.getElementById('payMethodRazorpay');
      if (radio && !radio.checked) {
        radio.checked = true;
        handlePaymentMethodChange();
      }
    });
  }

  // ─── Razorpay / Wallet Payment Workflow ───
  if (btnPayNow) {
    btnPayNow.addEventListener('click', async (e) => {
      e.preventDefault();

      if (isProcessingPayment) return;
      if (Date.now() >= expiresAtMs) {
        handleHoldExpired();
        return;
      }

      const selectedMethod = document.querySelector('input[name="checkoutPaymentMethod"]:checked')?.value || 'razorpay';

      // GoldenFrames Wallet direct payment workflow
      if (selectedMethod === 'wallet') {
        if (walletNoticeAlert) walletNoticeAlert.classList.add('d-none');

        isProcessingPayment = true;
        btnPayNow.disabled = true;
        btnPayNow.innerHTML = `
          <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
          <span>Processing Wallet Payment...</span>
        `;

        try {
          const walletResponse = await fetch('/payment/wallet', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Accept': 'application/json',
            },
            body: JSON.stringify({ bookingId }),
          });

          const walletResult = await walletResponse.json();

          if (!walletResponse.ok || !walletResult.success) {
            throw new Error(walletResult.message || 'Wallet payment failed');
          }

          if (timerInterval) clearInterval(timerInterval);
          const redirectUrl = walletResult.redirectUrl || `/booking/confirmation/${bookingId}`;
          window.location.href = redirectUrl;
        } catch (walletErr) {
          console.error('Wallet Payment Error:', walletErr);
          showCheckoutError(walletErr.message || 'Wallet payment failed. Please try again.');
          resetPayButton();
        }
        return;
      }

      if (typeof window.Razorpay !== 'function') {
        showCheckoutError('Payment gateway SDK is still loading. Please check your network connection and try again.');
        return;
      }

      isProcessingPayment = true;
      btnPayNow.disabled = true;
      btnPayNow.innerHTML = `
        <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
        <span>Initiating Payment...</span>
      `;

      try {
        // 1. Create Razorpay Order on server
        const orderResponse = await fetch('/payment/create-order', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
          },
          body: JSON.stringify({ bookingId }),
        });

        const orderResult = await orderResponse.json();

        if (!orderResponse.ok || !orderResult.success) {
          throw new Error(orderResult.message || 'Failed to initiate payment order');
        }

        const { keyId, orderId, amount, currency, bookingReference } = orderResult.data;

        // 2. Configure Razorpay modal options
        const razorpayOptions = {
          key: keyId,
          amount: amount,
          currency: currency || 'INR',
          name: 'GoldenFrames Cinemas',
          description: `${movieTitle} • Booking #${bookingReference}`,
          image: '/images/logo.png',
          order_id: orderId,
          prefill: {
            name: userName,
            email: userEmail,
          },
          theme: {
            color: '#f5c84c',
            backdrop_color: 'rgba(10, 15, 30, 0.85)',
          },
          handler: async function (paymentResponse) {
            // Payment succeeded on Razorpay; now verify signature cryptographically
            btnPayNow.innerHTML = `
              <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
              <span>Confirming Booking...</span>
            `;

            try {
              const verifyResponse = await fetch('/payment/verify', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Accept': 'application/json',
                },
                body: JSON.stringify({
                  bookingId,
                  razorpay_order_id: paymentResponse.razorpay_order_id,
                  razorpay_payment_id: paymentResponse.razorpay_payment_id,
                  razorpay_signature: paymentResponse.razorpay_signature,
                }),
              });

              const verifyResult = await verifyResponse.json();

              if (!verifyResponse.ok || !verifyResult.success) {
                throw new Error(verifyResult.message || 'Payment signature verification failed');
              }

              // Stop hold timer
              if (timerInterval) clearInterval(timerInterval);

              // Redirect to Booking Confirmation page
              const redirectUrl = verifyResult.redirectUrl || `/booking/confirmation/${bookingId}`;
              window.location.href = redirectUrl;
            } catch (verifyError) {
              console.error('Payment Verification Error:', verifyError);
              showCheckoutError(verifyError.message || 'Unable to confirm your booking. Please contact support.');
              resetPayButton();
            }
          },
          modal: {
            ondismiss: function () {
              // User closed modal without paying
              resetPayButton();
            },
          },
        };

        // 3. Launch Razorpay Checkout Modal
        const rzp = new window.Razorpay(razorpayOptions);

        rzp.on('payment.failed', function (failedResponse) {
          console.error('Razorpay Payment Failed:', failedResponse.error);
          const errorMsg = failedResponse.error?.description || 'Payment could not be completed. Please try again.';
          showCheckoutError(errorMsg);
          resetPayButton();
        });

        rzp.open();
      } catch (err) {
        console.error('Payment Initiation Error:', err);
        showCheckoutError(err.message || 'Could not initiate payment. Please try again.');
        resetPayButton();
      }
    });
  }
});
