import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
// @ts-expect-error ESM JS room hub module
import { attachRoomHub } from './server/roomHub.mjs';
// @ts-expect-error ESM JS Vercel serverless handler
import vercelRoomHandler from './api/room.mjs';

function ghostloopRoomWsPlugin(): Plugin {
  const mountApiMiddleware = (middlewares: { use: (path: string, fn: (req: unknown, res: unknown) => void) => void }) => {
    middlewares.use('/api/room', (req, res) => {
      void vercelRoomHandler(req, res);
    });
  };
  return {
    name: 'ghostloop-room-ws',
    configureServer(server) {
      if (server.httpServer) {
        attachRoomHub(server.httpServer, '/ws-mp');
      }
      mountApiMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      mountApiMiddleware(server.middlewares);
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
