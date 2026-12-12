import {copyFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const base = '/Study-App/';
// The repository's own docs/ contains internal project documents.
const outDir = join(root, 'artifacts', 'Study-App', 'docs');

await build({
  root,
  base,
  publicDir: false,
  envFile: false,
  build: {
    outDir,
    sourcemap: false,
    license: {fileName: 'third-party-licenses.txt'},
  },
  plugins: [{
    name: 'pages-preview-frame',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/components/PreviewShell.tsx')) return;
      // Vite rewrites asset URLs but not the nested app's JSX navigation URL.
      const frame = 'src="/?preview=1"';
      if (!code.includes(frame)) this.error('Check the preview frame URL for GitHub Pages.');
      return code.replace(frame, `src="${base}?preview=1"`);
    },
  }],
});

await writeFile(join(outDir, '.nojekyll'), '');
for (const font of ['manrope', 'nunito', 'space-grotesk', 'stix-two-math']) {
  await copyFile(join(root, 'docs', 'font-licenses', font + '.txt'), join(outDir, font + '-license.txt'));
}
console.log('GitHub Pages:', outDir);
