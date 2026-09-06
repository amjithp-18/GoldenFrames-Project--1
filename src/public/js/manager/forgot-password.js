/**
 * Theater Manager Forgot Password JavaScript
 * Handles native browser form validation
 */

document.addEventListener('DOMContentLoaded', function () {
  const forgotPasswordForm = document.getElementById('forgotPasswordForm');
  if (forgotPasswordForm) {
    forgotPasswordForm.addEventListener('submit', function (e) {
      if (!forgotPasswordForm.checkValidity()) {
        e.preventDefault();
        e.stopPropagation();
      }
      forgotPasswordForm.classList.add('was-validated');
    });
  }
});
