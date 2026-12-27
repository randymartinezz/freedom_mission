import { defineConfig } from 'vite';

// Bundles the connector and the app's own calculations into api/mcp.js, which is committed.
export default defineConfig({ publicDir: false, ssr: { noExternal: true }, build: { target: 'node22', minify: false, rollupOptions: { output: { entryFileNames: 'mcp.js' } } } });
