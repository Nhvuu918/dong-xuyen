export const MIN_NEW_PASSWORD_LENGTH = 12;
export const MAX_NEW_PASSWORD_LENGTH = 128;
export function isValidNewPassword(value: unknown): value is string {
 return typeof value === 'string' && value.length >= MIN_NEW_PASSWORD_LENGTH && value.length <= MAX_NEW_PASSWORD_LENGTH && !/[\u0000-\u001F\u007F]/.test(value);
}
export function recoveryDestination(value: string | null): '/auth/update-password' | '/account' {
 return value === '/auth/update-password' ? value : '/account';
}

export function isRegistrationEmail(email: string): boolean {
  return email.length <= 254 && /^[^@\s]+@gmail\.com$/i.test(email);
}
