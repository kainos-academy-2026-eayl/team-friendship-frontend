for (const password of document.querySelectorAll('[data-password-policy]')) {
  const form = password.form;
  const confirmation = form?.querySelector('[data-password-confirm]');
  const requirements = document.getElementById('password-requirements');

  if (!confirmation || !requirements) {
    console.error('Password validation controls are missing.');
    continue;
  }

  function validatePasswords() {
    password.setCustomValidity('');
    if (password.value && password.value.length < password.minLength) {
      password.setCustomValidity(
        `Password must be at least ${password.minLength} characters long.`,
      );
    } else if (password.validity.patternMismatch) {
      password.setCustomValidity(
        requirements.textContent.trim().replace(/\s+/g, ' '),
      );
    }

    confirmation.setCustomValidity(
      confirmation.value && confirmation.value !== password.value
        ? 'Passwords do not match.'
        : '',
    );
  }

  password.addEventListener('input', validatePasswords);
  confirmation.addEventListener('input', validatePasswords);
  validatePasswords();
}
