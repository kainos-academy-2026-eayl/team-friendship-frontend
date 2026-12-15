// Shows only the last four digits of a 16-digit card number, e.g. ************1234.
export function maskCardNumber(last4: string): string {
  return `${'*'.repeat(12)}${last4}`;
}
