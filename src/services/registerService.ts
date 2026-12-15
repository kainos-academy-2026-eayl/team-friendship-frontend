import type {
  RegisterResponseBody,
  RegisterResult,
  RegistrationData,
} from '../models/registerModel';
import { validatePasswordStrength } from './passwordPolicyService';

export function passwordsMatch(data: RegistrationData): boolean {
  return data.password === data.confirmPassword;
}

export function validateRegistrationPassword(password: string): string[] {
  return validatePasswordStrength(password);
}

export async function register(
  apiUrl: string,
  data: RegistrationData,
): Promise<RegisterResult> {
  try {
    const response = await fetch(`${apiUrl}/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
    const body: RegisterResponseBody = await response.json().catch(() => ({}));

    if (response.ok) {
      return {
        ok: true,
        message: body.message ?? 'Account created successfully.',
      };
    }

    return {
      ok: false,
      status:
        response.status >= 400 && response.status < 500 ? response.status : 502,
      message: body.message ?? 'Registration failed.',
    };
  } catch {
    return {
      ok: false,
      status: 503,
      message: 'Unable to reach the server. Please try again.',
    };
  }
}
