import { useEffect, useState } from 'react';
import { supabaseConfigError } from './supabase';

const DROPPED_REF = 'L-00-00000';

export const NOTICE_VERSION = '2026-12-03-draft';

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
const UTM_STORAGE = 'ce_utm';

export type LeadReason =
  | 'not_configured'
  | 'rate_limited'
  | 'invalid'
  | 'verification_failed'
  | 'network'
  | 'server';

export type LeadResult =
  | { ok: true; ref: string; alreadySignedUp?: boolean }
  | { ok: false; reason: LeadReason; fields?: Record<string, string> };

function isConfigured(): boolean {
  if (supabaseConfigError) return false;
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (!base || !key) return false;
  try {
    const url = new URL(base);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    const urlOk = url.protocol === 'https:' || (url.protocol === 'http:' && local);
    const keyOk = key.startsWith('sb_publishable_') || key.split('.').length === 3;
    return urlOk && keyOk;
  } catch {
    return false;
  }
}

function readUtm(): Record<string, string> {
  const search = new URLSearchParams(window.location.search);
  const hashQuery = window.location.hash.split('?')[1] ?? '';
  const hash = new URLSearchParams(hashQuery);
  const current: Record<string, string> = {};
  for (const key of UTM_KEYS) {
    const value = (search.get(key) || hash.get(key) || '').trim();
    if (value) current[key] = value.slice(0, 100);
  }
  try {
    const saved = sessionStorage.getItem(UTM_STORAGE);
    if (saved) {
      const first = JSON.parse(saved) as Record<string, string>;
      if (first && typeof first === 'object') return first;
    }
    if (Object.keys(current).length > 0) sessionStorage.setItem(UTM_STORAGE, JSON.stringify(current));
  } catch {
    // Private mode can refuse sessionStorage.
  }
  return current;
}

function sourcePage(): string {
  return (window.location.pathname || '/').slice(0, 200);
}

export function rememberUtm(): void {
  readUtm();
}

export async function submitLead(
  fn: 'signup' | 'enquiry',
  body: Record<string, unknown>,
): Promise<LeadResult> {
  if (!isConfigured()) return { ok: false, reason: 'not_configured' };
  const base = import.meta.env.VITE_SUPABASE_URL as string;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
  const mountedAt = typeof body.mountedAt === 'number' ? body.mountedAt : Date.now();
  const payload = { ...body };
  delete payload.mountedAt;
  payload.source_page = sourcePage();
  payload.utm = readUtm();
  payload.notice_version = NOTICE_VERSION;
  payload.elapsed_ms = Date.now() - mountedAt;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`${base.replace(/\/$/, '')}/functions/v1/${fn}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: key },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = (await response.json().catch(() => ({}))) as {
      ref?: string;
      already_signed_up?: boolean;
      error?: string;
      fields?: Record<string, string>;
    };
    if (response.ok && data.ref && data.ref !== DROPPED_REF) {
      return { ok: true, ref: data.ref, alreadySignedUp: data.already_signed_up };
    }
    if (response.status === 429) return { ok: false, reason: 'rate_limited' };
    if (response.status === 422) return { ok: false, reason: 'invalid', fields: data.fields };
    if (response.status === 400 && data.error === 'verification_failed') {
      return { ok: false, reason: 'verification_failed' };
    }
    if (response.status === 503 || data.error === 'not_configured') {
      return { ok: false, reason: 'not_configured' };
    }
    return { ok: false, reason: 'server' };
  } catch {
    return { ok: false, reason: 'network' };
  } finally {
    window.clearTimeout(timer);
  }
}

/** The server drops anything sent in the first 2.5s. Keep submit disabled until then. */
export function useFormReady(active = true): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!active) {
      setReady(false);
      return;
    }
    const timer = window.setTimeout(() => setReady(true), 2600);
    return () => window.clearTimeout(timer);
  }, [active]);
  return ready;
}
