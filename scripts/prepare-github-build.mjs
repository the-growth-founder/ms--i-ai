import fs from 'fs';
import path from 'path';

const pkgPath = path.resolve(process.cwd(), 'package.json');
if (fs.existsSync(pkgPath)) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

  // Normalize any internal preview versions to public npm semver ranges
  // so GitHub Actions `npm install` never fails with ETARGET (exit code 1)
  const safeDeps = {
    '@google/genai': '>=1.0.0',
    '@tailwindcss/vite': '>=4.0.0',
    '@types/ws': '>=8.0.0',
    '@vitejs/plugin-react': '>=4.0.0',
    dotenv: '>=16.0.0',
    express: '^4.21.2',
    'lucide-react': '>=0.400.0',
    motion: '>=11.0.0',
    react: '^19.0.0',
    'react-dom': '^19.0.0',
    vite: '>=5.0.0',
    ws: '>=8.0.0',
  };

  const safeDevDeps = {
    '@types/node': '>=20.0.0',
    '@types/react': '>=19.0.0',
    '@types/react-dom': '>=19.0.0',
    '@types/express': '^4.17.21',
    autoprefixer: '^10.4.21',
    esbuild: '>=0.20.0',
    tailwindcss: '>=4.0.0',
    tsx: '>=4.0.0',
    typescript: '>=5.0.0',
  };

  pkg.dependencies = { ...pkg.dependencies, ...safeDeps };
  pkg.devDependencies = { ...pkg.devDependencies, ...safeDevDeps };

  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log('Normalized package.json dependencies for GitHub CI/APK build.');
}
