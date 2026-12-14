import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  PASSWORD_PATTERN,
  validatePasswordStrength,
} from './services/passwordPolicyService';

const script = readFileSync('public/scripts/password-validation.js', 'utf8');

class Input {
  value = '';
  minLength = 12;
  message = '';
  listeners: Record<string, () => void> = {};

  get validity() {
    return {
      patternMismatch:
        this.value !== '' &&
        !new RegExp(`^(?:${PASSWORD_PATTERN})$`).test(this.value),
    };
  }

  setCustomValidity(message: string) {
    this.message = message;
  }

  addEventListener(event: string, listener: () => void) {
    this.listeners[event] = listener;
  }
}

function setup() {
  const password = new Input();
  const confirmation = new Input();
  const passwordWithForm = Object.assign(password, {
    form: { querySelector: () => confirmation },
  });
  runInNewContext(script, {
    document: {
      querySelectorAll: () => [passwordWithForm],
      getElementById: () => ({
        textContent: 'Password requirements',
      }),
    },
  });
  return { password, confirmation };
}

describe('password validation in the browser', () => {
  it.each([
    'lowercase123!',
    'UPPERCASE123!',
    'NoNumbersHere!',
    'NoSpecial123',
    'Strong123!Ab',
    'Strong123 éa',
  ])('matches server strength rules for %s', (value) => {
    const matchesPattern = new RegExp(`^(?:${PASSWORD_PATTERN})$`).test(value);
    expect(matchesPattern).toBe(validatePasswordStrength(value).length === 0);
  });

  it('reports length and strength errors and clears them after correction', () => {
    const { password } = setup();
    password.value = 'short';
    password.listeners.input?.();
    expect(password.message).toBe(
      'Password must be at least 12 characters long.',
    );

    password.value = 'alllowercasepassword';
    password.listeners.input?.();
    expect(password.message).toBe('Password requirements');

    password.value = 'Strong123!Ab';
    password.listeners.input?.();
    expect(password.message).toBe('');
  });

  it('updates the confirmation error when either password changes', () => {
    const { password, confirmation } = setup();
    password.value = 'Strong123!Ab';
    confirmation.value = 'Different123!';
    confirmation.listeners.input?.();
    expect(confirmation.message).toBe('Passwords do not match.');

    password.value = 'Different123!';
    password.listeners.input?.();
    expect(confirmation.message).toBe('');
  });
});
