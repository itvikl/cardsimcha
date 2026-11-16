// Bundles the function with the app's own code (src/lib) into lib/index.js. The packages in package.json stay
// outside the bundle and are installed by Cloud Build (sharp and the Claude SDK need their Linux builds).
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)));
await build({
  entryPoints: ['src/index.ts'],
  outfile: 'lib/index.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: true,
  tsconfig: '../tsconfig.json',
  // the s3 driver is never loaded here (FILES_DRIVER is firebase)
  external: [...Object.keys(pkg.dependencies), '@aws-sdk/client-s3'],
  logLevel: 'info',
});
