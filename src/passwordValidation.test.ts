import { describe, expect, it } from 'vitest';
import {
  PASSWORD_PATTERN,
  validatePasswordStrength,
} from './services/passwordPolicyService';

describe('native password constraints', () => {
  it.each([
    'lowercase123!',
    'UPPERCASE123!',
    'NoNumbersHere!',
    'NoSpecial123',
    'Strong123!Ab',
    'Strong123 éa',
  ])('match the server strength rules for %s', (value) => {
    const matchesPattern = new RegExp(`^(?:${PASSWORD_PATTERN})$`).test(value);
    expect(matchesPattern).toBe(validatePasswordStrength(value).length === 0);
  });
});
