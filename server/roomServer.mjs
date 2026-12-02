import { createStandaloneRoomServer } from './roomHub.mjs';

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '0.0.0.0';

createStandaloneRoomServer({ port, host, wsPath: '/ws-mp' }).then(({ port: boundPort }) => {
  console.log(`[GHOSTLOOP-MP] Custom Room WebSocket Hub listening on ws://${host}:${boundPort}/ws-mp`);
});
