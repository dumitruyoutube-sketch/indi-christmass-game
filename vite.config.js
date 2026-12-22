import { defineConfig } from 'vite';
import { attachRelay } from './server/relay.js';

// Сервер мультиплеера живёт на том же порту, что и dev-сервер (путь /mp)
const multiplayer = {
  name: 'multiplayer-relay',
  configureServer(server) { if (server.httpServer) attachRelay(server.httpServer); },
  configurePreviewServer(server) { attachRelay(server.httpServer); },
};

export default defineConfig({ plugins: [multiplayer] });
