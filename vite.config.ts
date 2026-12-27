import { defineConfig } from 'vite';

export default defineConfig({ base: './', build: { cssTarget: ['safari15.4', 'chrome100'] } });
