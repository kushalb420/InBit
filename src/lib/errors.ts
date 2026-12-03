const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password do not match.',
  'auth/wrong-password': 'That email and password do not match.',
  'auth/user-not-found': 'That email and password do not match.',
  'auth/email-already-in-use': 'There is already an account for that email. Choose “Sign in”.',
  'auth/invalid-email': 'That email address does not look right.',
  'auth/weak-password': 'Choose a longer password, at least 8 characters.',
  'auth/password-does-not-meet-requirements': 'Choose a longer password, at least 8 characters.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes, then try again.',
  'auth/network-request-failed': 'Can’t connect. Check your internet, then try again.',
  'auth/popup-blocked': 'The browser blocked the Google window. Allow pop-ups for this site, then try again.',
  'auth/account-exists-with-different-credential': 'That email already has an account. Sign in with your password.',
  'auth/web-storage-unsupported': 'This browser blocks saved sign-ins. Open InBit in your normal browser.',
  'auth/operation-not-supported-in-this-environment': 'Google sign-in does not work in this window. Open InBit in your normal browser.',
  unavailable: 'Can’t connect. Check your internet, then try again.',
  'permission-denied': 'That is not allowed. Refresh and try again.',
  'resource-exhausted': 'InBit has reached its free limit for today. Try again tomorrow.',
}

/** Turns a Firebase error into something a person can act on. Empty means say nothing. */
export function explain(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string }
  // Closing the Google window is a choice, not a failure.
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return ''
  if (!code) return message || 'That did not work. Try again.'
  return MESSAGES[code] ?? 'That did not work. Try again.'
}
