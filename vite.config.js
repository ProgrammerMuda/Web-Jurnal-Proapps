import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Versi build: commit dari Vercel, lalu commit git lokal, lalu waktu build.
// Halaman yang sedang terbuka membandingkan versinya dengan /version.json untuk tahu
// kapan ada deploy baru (lihat src/components/UpdateWatcher.jsx).
function buildVersion() {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 12);
  try {
    return execSync('git rev-parse --short=12 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() + '-' + Date.now();
  } catch {
    return String(Date.now());
  }
}
const version = buildVersion();

// Tulis dist/version.json di setiap build.
const versionFile = () => ({
  name: 'version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) });
  },
});

export default defineConfig({
  plugins: [react(), versionFile()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: { alias: { '@': '/src' } },
  server: { open: false },
});
