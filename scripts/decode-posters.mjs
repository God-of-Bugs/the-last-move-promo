// Poster textures are stored in the repo as base64 text (posters/*.jpg.b64)
// so the repository stays text-only. This script restores the real JPGs into
// public/textures/ before `vite dev` / `vite build` (npm predev/prebuild).
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'textures');
mkdirSync(outDir, { recursive: true });

for (let i = 1; i <= 8; i++) {
  const b64 = readFileSync(join(root, 'posters', `poster-${i}.jpg.b64`), 'utf8');
  const buf = Buffer.from(b64.replace(/\s+/g, ''), 'base64');
  const out = join(outDir, `poster-${i}.jpg`);
  if (!existsSync(out) || !readFileSync(out).equals(buf)) {
    writeFileSync(out, buf);
    console.log(`decoded poster-${i}.jpg (${buf.length} bytes)`);
  }
}
