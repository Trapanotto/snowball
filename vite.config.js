import { defineConfig } from 'vite';
// Das ganze Spiel wird in eine einzige HTML-Datei gepackt: ein Abruf, dann läuft es.
const shrink = { name: 'glsl', enforce: 'pre', transform(c, id) { if (!id.endsWith('/shaders.js')) return null;
  return { code: c.replace(/`([^`]*)`/g, (_, s) => '`' + s.replace(/\/\/.*$/gm, '').split('\n').map(l => l.trim()).filter(Boolean).map(l => l[0] === '#' ? '\n' + l + '\n' : l.replace(/\s+/g, ' ')).join('\n').replace(/\n+/g, '\n') + (s.endsWith('\n') ? '\n' : '') + '`'), map: null }; } };
const inline = { name: 'inline', enforce: 'post', generateBundle(_, b) { const h = b['index.html'], js = Object.values(b).find(x => x.type === 'chunk'); h.source = h.source.replace(/<script type="module"[^>]*><\/script>/, '').replace('</body>', () => `<script type="module">${js.code.replace(/<\/script/g, '<\\/script')}</script></body>`).replace(/<link rel="modulepreload"[^>]*>/g, ''); delete b[js.fileName]; } };
export default defineConfig({ base: './', plugins: [shrink, inline], build: { target: 'es2022', modulePreload: false }, server: { hmr: false } });
