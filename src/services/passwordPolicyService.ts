export const PASSWORD_PATTERN =
  '(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).*';

export const PASSWORD_REQUIREMENTS = [
  'Password must be at least 12 characters long.',
  'Password must contain at least one uppercase letter.',
  'Password must contain at least one lowercase letter.',
  'Password must contain at least one number.',
  'Password must contain at least one special character.',
] as const;

export function validatePasswordStrength(password: string): string[] {
  const errors: string[] = [];

  if (password.length < 12) {
    errors.push(PASSWORD_REQUIREMENTS[0]);
  }
  if (!/[A-Z]/.test(password)) {
    errors.push(PASSWORD_REQUIREMENTS[1]);
  }
  if (!/[a-z]/.test(password)) {
    errors.push(PASSWORD_REQUIREMENTS[2]);
  }
  if (!/\d/.test(password)) {
    errors.push(PASSWORD_REQUIREMENTS[3]);
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    errors.push(PASSWORD_REQUIREMENTS[4]);
  }

  return errors;
}
