function looksLikeServiceRoleJwt(value: string): boolean {
  const parts = value.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { role?: string };
    return payload.role === 'service_role';
  } catch {
    return false;
  }
}

const FORBIDDEN_NAME = /SECRET|RAZORPAY_KEY_SECRET|WEBHOOK|SERVICE_ROLE/;

/** Vite copies every VITE_ name into the public bundle. Fail the build first. */
export function assertNoSecretsInClientEnv(env: Record<string, string | undefined>): void {
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('VITE_') || !value) continue;
    if (FORBIDDEN_NAME.test(name)) {
      throw new Error(`Refusing to build: ${name} must not be a client variable.`);
    }
    if (value.startsWith('sb_secret_') || looksLikeServiceRoleJwt(value)) {
      throw new Error(
        `${name} holds a Supabase secret key. It would ship to every visitor. Remove it and rotate the key.`,
      );
    }
    for (const [other, otherValue] of Object.entries(env)) {
      if (other.startsWith('VITE_') || !other.includes('SECRET') || !otherValue) continue;
      if (value === otherValue) {
        throw new Error(`Refusing to build: ${name} repeats a server secret.`);
      }
    }
  }
}
