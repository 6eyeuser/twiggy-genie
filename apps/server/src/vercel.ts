import type { IncomingMessage, ServerResponse } from 'node:http';
import { createDb } from '@twiggy/db';
import { loadConfig } from './config';
import { createServices } from './services';
import { createServerApp } from './http';

/**
 * Vercel Node function entry for the Twiggy API server.
 * The HTTP server, services and DB pool are created once per warm lambda.
 */
type App = { server: ReturnType<typeof createServerApp> };

let cached: Promise<App> | null = null;

function getApp(): Promise<App> {
  if (!cached) {
    cached = (async () => {
      const config = loadConfig();
      const handle = await createDb();
      const services = createServices(handle, config);
      const server = createServerApp(services);
      return { server };
    })().catch((e) => {
      cached = null;
      throw e;
    });
  }
  return cached;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { server } = await getApp();
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    res.once('finish', finish);
    res.once('close', finish);
    server.emit('request', req, res);
  });
}
