/**
 * Theater Manager Login JavaScript
 * Handles password visibility toggle and standard browser form validation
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

  // Native Form Validation
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', function (e) {
      if (!loginForm.checkValidity()) {
        e.preventDefault();
        e.stopPropagation();
      }
      loginForm.classList.add('was-validated');
    });
  }
});
