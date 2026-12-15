import {
  PASSWORD_PATTERN,
  validatePasswordStrength,
} from './passwordPolicyService';
import {
  applyPasswordState,
  emptyPasswordState,
  type PasswordState,
} from './passwordVisibilityService';

const resetPasswordPage = {
  title: 'Reset Password',
  eyebrow: 'Account Recovery',
  passwordPattern: PASSWORD_PATTERN,
  fields: [
    {
      id: 'new-password',
      name: 'newPassword',
      label: 'New password',
      placeholder: 'Enter your new password',
    },
    {
      id: 'confirm-password',
      name: 'confirmPassword',
      label: 'Confirm password',
      placeholder: 'Re-enter your new password',
    },
  ],
};

export type ResetPasswordErrors = {
  newPassword?: string[];
  confirmPassword?: string[];
};

export function validateResetPassword(
  newPassword: string,
  confirmPassword: string,
): ResetPasswordErrors {
  const errors: ResetPasswordErrors = {};
  const passwordErrors: string[] = [];

  passwordErrors.push(...validatePasswordStrength(newPassword));
  if (passwordErrors.length > 0) {
    errors.newPassword = passwordErrors;
  }

  if (confirmPassword !== newPassword) {
    errors.confirmPassword = ['Passwords do not match.'];
  }

  return errors;
}

export function hasResetPasswordErrors(errors: ResetPasswordErrors) {
  return Boolean(errors.newPassword || errors.confirmPassword);
}

export const resetPasswordFieldNames = resetPasswordPage.fields.map(
  (field) => field.name,
);

export function getResetPasswordPage(
  email: string,
  token = '',
  errors: ResetPasswordErrors = {},
  passwordState: PasswordState = emptyPasswordState,
) {
  return {
    page: {
      ...resetPasswordPage,
      fields: applyPasswordState(resetPasswordPage.fields, passwordState),
    },
    email,
    token,
    errors,
  };
}
