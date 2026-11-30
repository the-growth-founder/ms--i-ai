import fs from 'fs';
import path from 'path';

const pkgPath = path.resolve(process.cwd(), 'package.json');
if (fs.existsSync(pkgPath)) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

  // Pin tested, mutually compatible public npm semver ranges so GitHub Actions
  // never fails with ETARGET (exit code 1) or TS/Vite major mismatch (exit code 2)
  const safeDeps = {
    '@google/genai': '^1.0.0',
    '@tailwindcss/vite': '^4.1.0',
    '@types/ws': '^8.18.0',
    '@vitejs/plugin-react': '^4.3.4',
    dotenv: '^16.4.7',
    express: '^4.21.2',
    'lucide-react': '^0.475.0',
    motion: '^12.4.0',
    react: '^19.1.0',
    'react-dom': '^19.1.0',
    vite: '^6.2.0',
    ws: '^8.18.0',
  };

  const safeDevDeps = {
    '@types/node': '^22.15.0',
    '@types/react': '^19.1.0',
    '@types/react-dom': '^19.1.0',
    '@types/express': '^4.17.21',
    autoprefixer: '^10.4.21',
    esbuild: '^0.25.0',
    tailwindcss: '^4.1.0',
    tsx: '^4.19.3',
    typescript: '^5.8.3',
  };

  pkg.dependencies = { ...pkg.dependencies, ...safeDeps };
  pkg.devDependencies = { ...pkg.devDependencies, ...safeDevDeps };

  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log('Normalized package.json dependencies for GitHub CI/APK build.');
}
