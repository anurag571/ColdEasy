import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

// Vite inlines every VITE_ variable into the public JavaScript. Stop the build
// if one of them holds a Supabase secret / service_role key.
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
  assertNoSecretsInClientEnv({ ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env } as Record<
    string,
    string
  >);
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
