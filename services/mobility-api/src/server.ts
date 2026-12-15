import { buildServer } from './app.ts';

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '0.0.0.0';

async function start(): Promise<void> {
  const { app } = await buildServer({
    enableCorridorTicker: process.env.DISABLE_CORRIDOR_TICKER !== 'true',
    logger: false,
  });

  await app.listen({ port: PORT, host: HOST });
  console.log(`[Eden Movilidad API] Escuchando en http://localhost:${PORT} (WS: ws://localhost:${PORT}/ws/mobility)`);
}

start().catch((err) => {
  console.error('Error fatal al iniciar Eden Movilidad API:', err);
  process.exit(1);
});
