import fs from 'fs';
import path from 'path';

const pkgPath = path.resolve(process.cwd(), 'package.json');
if (fs.existsSync(pkgPath)) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

  // Pin tested, mutually compatible public npm semver ranges so GitHub Actions
  // never fails with ETARGET (exit code 1) or TS/Vite major mismatch (exit code 2)
  const safeDeps = {
    '@fontsource/hind-siliguri': '^5.1.0',
    '@fontsource/inter': '^5.1.0',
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

  pkg.dependencies = safeDeps;
  pkg.devDependencies = safeDevDeps;

  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log('Normalized package.json dependencies for GitHub CI/APK build.');
}
