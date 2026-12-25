import 'dotenv/config';
import { createDb } from '@twiggy/db';
import { loadConfig } from './config';
import { createServices } from './services';
import { createServerApp, startTicker } from './http';

async function main() {
  const config = loadConfig();
  const handle = await createDb();
  const services = createServices(handle, config);
  const server = createServerApp(services);
  const ticker = startTicker(services);

  server.listen(config.port, () => {
    console.log(JSON.stringify({ level: 'info', msg: 'server_listening', port: config.port, db: handle.kind, fixedNow: config.fixedNow?.toISOString() ?? null, simulatorSpeed: config.simulatorSpeed }));
  });

  const shutdown = async () => {
    clearInterval(ticker);
    server.close();
    await handle.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
