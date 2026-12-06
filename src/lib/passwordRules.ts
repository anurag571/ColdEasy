export function passwordRuleError(password: string, confirm: string): string | null {
  if (password.length < 12) return 'Use at least 12 characters.';
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Use upper case, lower case and a number.';
  }
  if (password !== confirm) return 'The two passwords do not match.';
  return null;
}

/** Plain words for the errors Supabase returns when a password change is refused. */
export function passwordServerError(message: string): string {
  const text = message.toLowerCase();
  if (text.includes('different from the old') || text.includes('same password') || text.includes('should be different')) {
    return "Choose a password you haven't used here before";
  }
  if (text.includes('aal') || text.includes('assurance')) {
    return 'Enter your authenticator code first';
  }
  if (text.includes('expired') || text.includes('session missing') || text.includes('invalid claim')) {
    return 'This link expired. Use Forgot password again.';
  }
  if (text.includes('weak') || text.includes('pwned') || text.includes('known to be')) {
    return 'Use at least 12 characters, with upper case, lower case and a number.';
  }
  return message;
}

export function needsReauthentication(message: string): boolean {
  const text = message.toLowerCase();
  return text.includes('reauthentication') || text.includes('nonce');
}
