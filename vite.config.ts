import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
// @ts-expect-error ESM JS room hub module
import { attachRoomHub } from './server/roomHub.mjs';

function ghostloopRoomWsPlugin(): Plugin {
  return {
    name: 'ghostloop-room-ws',
    configureServer(server) {
      if (server.httpServer) {
        attachRoomHub(server.httpServer, '/ws-mp');
      }
    }
  };
}

export default defineConfig({
  plugins: [ghostloopRoomWsPlugin()],
  server: {
    port: 3000,
    open: false
  },
  build: {
    target: 'esnext',
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three']
        }
      }
    }
  }
});
