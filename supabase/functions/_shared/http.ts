import type { SupabaseClient } from '@supabase/supabase-js';

let originsOverride: string | undefined;

/** Tests set the allow-list without Deno env permission. Production leaves this unset. */
export function useAllowedOriginsForTests(value: string | undefined) {
  originsOverride = value;
}

export function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const allowed = (originsOverride ?? Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return allowed.includes(origin) ? origin : null;
}

export function corsHeaders(origin: string): HeadersInit {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'content-type, apikey, x-client-info',
    vary: 'Origin',
    'access-control-allow-methods': 'POST, OPTIONS',
  };
}

/** Staff functions send Authorization, so the preflight must allow that header. */
export function adminCorsHeaders(origin: string): HeadersInit {
  return {
    ...corsHeaders(origin),
    'access-control-allow-headers': 'content-type, apikey, x-client-info, authorization, x-rebuild-now',
  };
}

/** JWT payloads are base64url. `atob` throws when the segment contains `-` or `_`. */
export function decodeJwtPayload(token: string): Record<string, unknown> {
  const segment = token.split('.')[1] ?? '';
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  return parsed as Record<string, unknown>;
}

export function json(status: number, body: unknown, origin: string | null): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin) Object.assign(headers, corsHeaders(origin));
  return new Response(JSON.stringify(body), { status, headers });
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return req.headers.get('cf-connecting-ip') || 'unknown';
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  const secret = Deno.env.get('TURNSTILE_SECRET') ?? '';
  const body = new URLSearchParams({ secret, response: token, remoteip: ip });
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body,
  });
  const result = (await response.json()) as { success?: boolean };
  return result.success === true;
}

export async function limit(
  client: SupabaseClient,
  bucket: string,
  max: number,
  windowSeconds: number,
): Promise<boolean> {
  const { data, error } = await client.rpc('rate_limit_hit', {
    p_bucket: bucket,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  if (error) throw error;
  return data === true;
}

export function constantTimeEqual(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  const length = Math.max(a.length, b.length);
  let diff = a.length === b.length ? 0 : 1;
  for (let i = 0; i < length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export async function readJson(req: Request, maxBytes: number): Promise<
  { ok: true; raw: Record<string, unknown> } | { ok: false; status: number; error: string }
> {
  const length = Number(req.headers.get('content-length') ?? '0');
  if (length > maxBytes) return { ok: false, status: 413, error: 'too_large' };
  try {
    const text = await req.text();
    if (text.length > maxBytes) return { ok: false, status: 413, error: 'too_large' };
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'bad_json' };
    }
    return { ok: true, raw: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'bad_json' };
  }
}
