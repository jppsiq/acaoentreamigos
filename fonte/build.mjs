import * as esbuild from 'esbuild';
import { cpSync, rmSync, mkdirSync } from 'fs';
import path from 'path';
const modo = process.argv[2] || 'prod';
const out = modo === 'teste' ? 'dist-teste' : 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync('site', out, { recursive: true });
const fake = {
  name: 'fake-firebase',
  setup(b) {
    const map = { 'firebase/app': 'src/fake/app.js', 'firebase/auth': 'src/fake/auth.js', 'firebase/firestore': 'src/fake/firestore.js' };
    b.onResolve({ filter: /^firebase\/(app|auth|firestore)$/ }, (a) => ({ path: path.resolve(map[a.path]) }));
  },
};
await esbuild.build({
  entryPoints: { publico: 'src/publico.js', painel: 'src/painel.js' },
  bundle: true, format: 'esm', minify: modo !== 'teste', sourcemap: false, target: ['es2020', 'safari15', 'chrome90'],
  outdir: out, splitting: true, chunkNames: 'comum-[hash]',
  plugins: modo === 'teste' ? [fake] : [], logLevel: 'info',
});
