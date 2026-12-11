import fs from 'fs';
import path from 'path';

const pkgPath = path.resolve(process.cwd(), 'package.json');
if (!fs.existsSync(pkgPath)) process.exit(0);

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const before = { ...(pkg.dependencies || {}) };

// Pin tested, mutually compatible public npm semver ranges so GitHub Actions
// never fails with ETARGET (exit code 1) or TS/Vite major mismatch (exit code 2)
const safeDeps = {
  '@fontsource/hind-siliguri': '^5.1.0',
  '@tailwindcss/vite': '^4.1.0',
  '@vitejs/plugin-react': '^4.3.4',
  express: '^4.21.2',
  react: '^19.1.0',
  'react-dom': '^19.1.0',
  vite: '^6.2.0',
};

const safeDevDeps = {
  '@types/node': '^22.15.0',
  '@types/react': '^19.1.0',
  '@types/react-dom': '^19.1.0',
  '@types/express': '^4.17.21',
  tailwindcss: '^4.1.0',
  tsx: '^4.19.3',
  typescript: '^5.8.3',
};

// Runtime imports that the app code actually makes must survive the pinning.
// pdfjs-dist is imported dynamically by src/msaiEngine.js (PDF text extraction),
// so dropping it made `vite build` fail with:
//   Rollup failed to resolve import "pdfjs-dist/legacy/build/pdf.mjs"
// Keep any dependency named in KEEP, taking the repo's own range when it looks sane.
const KEEP = ['pdfjs-dist'];
const KEEP_RANGE = { 'pdfjs-dist': '^6.5.438' };

for (const name of KEEP) {
  if (safeDeps[name]) continue;
  const pinned = KEEP_RANGE[name];
  const own = before[name];
  const ownOk = typeof own === 'string' && /^\^?\d+\.\d+\.\d+/.test(own);
  safeDeps[name] = ownOk ? own : pinned;
  if (pinned) {
    const pinnedMajor = pinned.replace(/^[^0-9]*/, '').split('.')[0];
    const ownMajor = ownOk ? own.replace(/^[^0-9]*/, '').split('.')[0] : null;
    if (!ownOk) {
      console.warn(`Dependency "${name}" was missing from the CI pin list — restored as ${safeDeps[name]}.`);
    } else if (ownMajor !== pinnedMajor) {
      console.warn(`Dependency "${name}" is pinned to ${safeDeps[name]} but the tested range is ${pinned}. The CI build uses ${safeDeps[name]}.`);
    }
  }
}

pkg.dependencies = safeDeps;
pkg.devDependencies = safeDevDeps;

// Guard: every real bare import found in src/ must be satisfied after normalization,
// so a future dependency is never silently dropped again.
// (Strict patterns: only real statements, so prompt text that contains the words
//  "from" or "import" inside JSON examples is never mistaken for an import.)
const NODE_BUILTIN = new Set(['fs', 'path', 'url', 'http', 'https', 'crypto', 'os', 'child_process', 'net', 'stream', 'util', 'events', 'zlib', 'buffer', 'assert']);
const missing = [];
try {
  const reStatic = /^[ \t]*(?:import|export)[^'"\n]*?\bfrom\s*['"]([^'"\n]+)['"]/gm;
  const reSide = /^[ \t]*import\s*['"]([^'"\n]+)['"]/gm;
  const reDynamic = /(?:^|[^\w.$])import\s*\(\s*['"]([^'"\n]+)['"]\s*\)/gm;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['assets', 'node_modules', 'dist', 'www'].includes(entry.name)) continue;
        walk(full);
        continue;
      }
      if (!/\.(m?js|ts|tsx|jsx)$/.test(entry.name)) continue;
      const code = fs.readFileSync(full, 'utf8');
      const specs = [];
      for (const re of [reStatic, reSide, reDynamic]) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(code))) specs.push(m[1]);
      }
      for (let spec of specs) {
        spec = spec.trim();
        if (!spec || spec.startsWith('.') || spec.startsWith('/') || spec.startsWith('@/')) continue;
        if (spec.startsWith('node:') || spec.includes('://')) continue;
        const bare = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
        if (NODE_BUILTIN.has(bare)) continue;
        if (!pkg.dependencies[bare] && !pkg.devDependencies[bare]) missing.push(`${bare} (imported in ${path.relative(process.cwd(), full)})`);
      }
    }
  };
  for (const dir of ['src', 'scripts']) if (fs.existsSync(dir)) walk(path.join(process.cwd(), dir));
} catch (e) {
  console.warn('Dependency guard skipped: ' + e.message);
}

const unique = [...new Set(missing)];
if (unique.length) {
  console.error('ERROR: these packages are imported but not declared in package.json:');
  for (const item of unique) console.error('  - ' + item);
  console.error('Add them to the pin lists in scripts/prepare-github-build.mjs before building.');
  process.exit(1);
}

fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
console.log('Normalized package.json dependencies for GitHub CI/APK build (' + Object.keys(pkg.dependencies).length + ' runtime deps).');
