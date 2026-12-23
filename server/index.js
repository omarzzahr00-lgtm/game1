import { createGameServer } from './app.js';

const env = process.env;
const server = createGameServer({
  ...(env.DB_PATH && { dbPath: env.DB_PATH }),
  ...(env.ALLOWED_ORIGIN && { origin: env.ALLOWED_ORIGIN }),
  ...(env.RECONNECT_GRACE_MS && { graceMs: Number(env.RECONNECT_GRACE_MS) }),
});
const port = await server.listen(Number(env.PORT ?? 3000), env.HOST ?? '0.0.0.0');
console.log(`QER3A TAG running on http://localhost:${port}`);
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => server.close().then(() => process.exit(0)));
