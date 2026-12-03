import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

// Vite inlines every VITE_ variable into the public JavaScript. Stop the build
// if one of them holds a Supabase secret / service_role key.
function assertSupabaseEnvShape(env: Record<string, string>) {
  const url = env.VITE_SUPABASE_URL?.trim() ?? '';
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';

  if (url && (url.startsWith('eyJ') || url.startsWith('sb_') || !isHttpsUrl(url))) {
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

function assertNoSecretsInClientEnv(env: Record<string, string>) {
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('VITE_') || !value) continue;
    let isServiceRoleJwt = false;
    const parts = value.split('.');
    if (parts.length === 3) {
      try {
        isServiceRoleJwt =
          JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))?.role === 'service_role';
      } catch {
        // not a JWT
      }
    }
    if (value.startsWith('sb_secret_') || isServiceRoleJwt) {
      throw new Error(
        `${name} holds a Supabase secret key. It would ship to every visitor. Remove it and rotate the key.`,
      );
    }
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
    },
  };
});
