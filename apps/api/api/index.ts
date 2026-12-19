import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'http';
import { createConfiguredApp } from '../src/main';

type ExpressHandler = (req: IncomingMessage, res: ServerResponse) => void;

let cachedHandler: ExpressHandler | null = null;
let initPromise: Promise<ExpressHandler> | null = null;

async function getHandler(): Promise<ExpressHandler> {
  if (cachedHandler) return cachedHandler;
  if (!initPromise) {
    initPromise = (async () => {
      const app = await createConfiguredApp();
      await app.init();
      const expressInstance = app.getHttpAdapter().getInstance() as ExpressHandler;
      cachedHandler = expressInstance;
      return expressInstance;
    })();
  }
  return initPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const expressHandler = await getHandler();
  return expressHandler(req, res);
}
