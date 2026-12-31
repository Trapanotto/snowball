import { defineConfig } from 'vite';
const A = p => 'three/addons/' + p;
export default defineConfig({
  base: './',
  resolve: { alias: [{ find: /^three$/, replacement: 'three/webgpu' }] }, // addons import 'three': keep one copy
  build: { target: 'esnext', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0, rollupOptions: { input: { main: 'index.html' } } },
  server: { hmr: false, watch: { ignored: ['**/.cache/**', '**/shots/**', '**/tools/**', '**/docs/**'] } },
  optimizeDeps: { noDiscovery: true, include: ['three/webgpu', 'three/tsl', A('tsl/display/TAAUNode.js'), A('tsl/utils/TAAUtils.js'), A('tsl/display/GTAONode.js'), A('tsl/display/BloomNode.js'), A('utils/BufferGeometryUtils.js'), A('libs/meshopt_decoder.module.js')] },
});
