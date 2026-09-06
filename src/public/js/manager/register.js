/**
 * Theater Manager Registration JavaScript
 * Pure Vanilla JavaScript for password visibility toggle & standard browser form validation
 */

document.addEventListener('DOMContentLoaded', function () {
  // Password Visibility Toggle
  const togglePasswordBtn = document.getElementById('togglePasswordBtn');
  const passwordInput = document.getElementById('password');
  const passwordEyeIcon = document.getElementById('passwordEyeIcon');

  if (togglePasswordBtn && passwordInput && passwordEyeIcon) {
    togglePasswordBtn.addEventListener('click', function () {
      const isPassword = passwordInput.type === 'password';
      passwordInput.type = isPassword ? 'text' : 'password';
      passwordEyeIcon.className = isPassword ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
    });
  }

  // Confirm Password Visibility Toggle
  const toggleConfirmPasswordBtn = document.getElementById('toggleConfirmPasswordBtn');
  const confirmPasswordInput = document.getElementById('confirmPassword');
  const confirmPasswordEyeIcon = document.getElementById('confirmPasswordEyeIcon');

  if (toggleConfirmPasswordBtn && confirmPasswordInput && confirmPasswordEyeIcon) {
    toggleConfirmPasswordBtn.addEventListener('click', function () {
      const isPassword = confirmPasswordInput.type === 'password';
      confirmPasswordInput.type = isPassword ? 'text' : 'password';
      confirmPasswordEyeIcon.className = isPassword ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
    });
  }

  // Client-side password matching check on form submit (native validity)
  const registerForm = document.getElementById('registerForm');
  if (registerForm && passwordInput && confirmPasswordInput) {
    registerForm.addEventListener('submit', function (event) {
      if (passwordInput.value !== confirmPasswordInput.value) {
        confirmPasswordInput.setCustomValidity('Passwords do not match');
      } else {
        confirmPasswordInput.setCustomValidity('');
      }

      if (!registerForm.checkValidity()) {
        event.preventDefault();
        event.stopPropagation();
      }

      registerForm.classList.add('was-validated');
    });

    confirmPasswordInput.addEventListener('input', function () {
      if (passwordInput.value === confirmPasswordInput.value) {
        confirmPasswordInput.setCustomValidity('');
      } else {
        confirmPasswordInput.setCustomValidity('Passwords do not match');
      }
    });
  }
});
