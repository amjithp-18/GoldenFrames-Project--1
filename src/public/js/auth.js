document.addEventListener('DOMContentLoaded', () => {

    // ─── 1. Password Visibility Toggle ──────────────────────────────────────
    const passwordToggles = document.querySelectorAll('.btn-password-toggle');

    passwordToggles.forEach(toggle => {
        toggle.addEventListener('click', (e) => {
            e.preventDefault();
            const passwordInput = toggle.previousElementSibling;
            if (!passwordInput) return;

            const icon = toggle.querySelector('i');

            if (passwordInput.type === 'password') {
                passwordInput.type = 'text';
                if (icon) {
                    icon.classList.remove('bi-eye-slash');
                    icon.classList.add('bi-eye');
                }
            } else {
                passwordInput.type = 'password';
                if (icon) {
                    icon.classList.remove('bi-eye');
                    icon.classList.add('bi-eye-slash');
                }
            }
        });
    });

    // ─── 2. Strong Password Regex ────────────────────────────────────────────
    const STRONG_PWD_REGEX =
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&^#])[A-Za-z\d@$!%*?&^#]{8,}$/;

    // ─── 3. Live Password Strength Meter (register page only) ───────────────
    const pwdInput       = document.getElementById('password');
    const strengthWrap   = document.getElementById('pwd-strength-bar-wrap');
    const strengthFill   = document.getElementById('pwd-strength-fill');
    const strengthLabel  = document.getElementById('pwd-strength-label');
    const reqList        = document.getElementById('pwd-requirements');

    const reqLength  = document.getElementById('req-length');
    const reqUpper   = document.getElementById('req-upper');
    const reqLower   = document.getElementById('req-lower');
    const reqNumber  = document.getElementById('req-number');
    const reqSymbol  = document.getElementById('req-symbol');

    function setReq(el, met) {
        if (!el) return;
        const icon = el.querySelector('i');
        if (met) {
            el.classList.add('met');
            el.classList.remove('unmet');
            if (icon) { icon.className = 'bi bi-check-circle-fill'; }
        } else {
            el.classList.add('unmet');
            el.classList.remove('met');
            if (icon) { icon.className = 'bi bi-x-circle-fill'; }
        }
    }

    function calcStrength(val) {
        let score = 0;
        if (val.length >= 8)                 score++;
        if (/[A-Z]/.test(val))               score++;
        if (/[a-z]/.test(val))               score++;
        if (/\d/.test(val))                  score++;
        if (/[@$!%*?&^#]/.test(val))         score++;
        return score; // 0-5
    }

    if (pwdInput && strengthWrap) {
        pwdInput.addEventListener('input', () => {
            const val = pwdInput.value;

            if (val.length === 0) {
                strengthWrap.style.display = 'none';
                if (reqList) reqList.style.display = 'none';
                return;
            }

            strengthWrap.style.display = 'flex';
            if (reqList) reqList.style.display = 'block';

            // Requirements
            setReq(reqLength, val.length >= 8);
            setReq(reqUpper,  /[A-Z]/.test(val));
            setReq(reqLower,  /[a-z]/.test(val));
            setReq(reqNumber, /\d/.test(val));
            setReq(reqSymbol, /[@$!%*?&^#]/.test(val));

            // Strength bar
            const score = calcStrength(val);
            const pct   = (score / 5) * 100;
            strengthFill.style.width = pct + '%';

            const levels = [
                { label: '',         color: 'transparent' },
                { label: 'Very Weak',  color: '#e53935' },
                { label: 'Weak',       color: '#fb8c00' },
                { label: 'Fair',       color: '#fdd835' },
                { label: 'Strong',     color: '#43a047' },
                { label: 'Very Strong',color: '#00897b' },
            ];
            const lvl = levels[score];
            strengthFill.style.backgroundColor = lvl.color;
            strengthLabel.textContent  = lvl.label;
            strengthLabel.style.color  = lvl.color;
        });
    }

    // ─── 4. Real-time Form Validation ───────────────────────────────────────
    const authForm = document.querySelector('.auth-form');
    if (authForm) {
        const inputs = authForm.querySelectorAll('.auth-input-field');

        inputs.forEach(input => {
            input.addEventListener('blur', () => {
                validateInputField(input);
            });

            input.addEventListener('input', () => {
                if (input.classList.contains('is-invalid') || input.classList.contains('is-valid')) {
                    validateInputField(input);
                }
            });
        });

        authForm.addEventListener('submit', (e) => {
            let isFormValid = true;
            inputs.forEach(input => {
                const isValid = validateInputField(input);
                if (!isValid) isFormValid = false;
            });

            if (!isFormValid) {
                e.preventDefault();
                const firstInvalid = authForm.querySelector('.is-invalid');
                if (firstInvalid) firstInvalid.focus();
            }
        });
    }

    // ─── 5. Field Validation Logic ───────────────────────────────────────────
    function validateInputField(input) {
        let isValid = true;
        let errorMessage = '';

        const type = input.getAttribute('type');
        const id   = input.getAttribute('id');
        const val  = input.value.trim();

        if (val === '') {
            isValid = false;
            errorMessage = `${getFieldName(input)} is required.`;
        } else {
            if (id === 'email' || type === 'email') {
                const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                if (!emailRegex.test(val)) {
                    isValid = false;
                    errorMessage = 'Please enter a valid email address.';
                }
            } else if (id === 'password') {
                // Only apply strong validation on the registration form
                // (login form has no strength meter element)
                if (strengthWrap) {
                    if (!STRONG_PWD_REGEX.test(val)) {
                        isValid = false;
                        errorMessage = 'Password must be 8+ chars with uppercase, lowercase, number & special character.';
                    }
                } else {
                    if (val.length < 6) {
                        isValid = false;
                        errorMessage = 'Password must be at least 6 characters.';
                    }
                }
            } else if (id === 'confirmPassword') {
                const passwordVal = document.getElementById('password')?.value;
                if (val !== passwordVal) {
                    isValid = false;
                    errorMessage = 'Passwords do not match.';
                }
            } else if (id === 'name') {
                if (val.length < 2) {
                    isValid = false;
                    errorMessage = 'Name must be at least 2 characters.';
                }
            }
        }

        const formGroup      = input.closest('.form-group');
        const errorContainer = formGroup?.querySelector('.invalid-feedback');

        if (!isValid) {
            input.classList.add('is-invalid');
            input.classList.remove('is-valid');
            if (errorContainer) {
                errorContainer.textContent = errorMessage;
                errorContainer.style.display = 'block';
            }
        } else {
            input.classList.remove('is-invalid');
            input.classList.add('is-valid');
            if (errorContainer) errorContainer.style.display = 'none';
        }

        return isValid;
    }

    function getFieldName(input) {
        const id = input.getAttribute('id');
        if (id === 'name')            return 'Name';
        if (id === 'email')           return 'Email address';
        if (id === 'password')        return 'Password';
        if (id === 'confirmPassword') return 'Confirm password';
        return 'This field';
    }
});
