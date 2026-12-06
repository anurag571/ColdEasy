import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { assertNoSecretsInClientEnv } from './src/lib/clientEnv.ts';

// Vite inlines every VITE_ variable into the public JavaScript. Stop the build
// if one of them holds a Supabase secret / service_role key.
function assertSupabaseEnvShape(env: Record<string, string>) {
  const url = env.VITE_SUPABASE_URL?.trim() ?? '';
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';

  if (url && (url.startsWith('eyJ') || url.startsWith('sb_') || !isAllowedSupabaseUrl(url))) {
    throw new Error(
      'VITE_SUPABASE_URL must be https://<project-ref>.supabase.co. It looks like you pasted a key into it.',
    );
  }
  if (key.startsWith('https://')) {
    throw new Error(
      'VITE_SUPABASE_PUBLISHABLE_KEY must be the publishable key. It looks like you pasted the project URL into it.',
    );
  }
  if ((url && !key) || (!url && key)) {
    throw new Error('Set both VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, or neither.');
  }
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function isAllowedSupabaseUrl(value: string): boolean {
  if (isHttpsUrl(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost');
  } catch {
    return false;
  }
}

export default defineConfig(({ mode }) => {
  const clientEnv = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env } as Record<
    string,
    string
  >;
  assertNoSecretsInClientEnv(clientEnv);
  assertSupabaseEnvShape(clientEnv);
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: process.env.LOCAL_FN_PROXY
        ? {
            '/auth': 'http://127.0.0.1:54321',
            '/rest': 'http://127.0.0.1:54321',
            '/storage': 'http://127.0.0.1:54321',
            '/functions': 'http://127.0.0.1:8787',
          }
        : undefined,
    },
  };
});
