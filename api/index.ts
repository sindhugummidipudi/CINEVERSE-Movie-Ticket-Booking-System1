import type { IncomingMessage, ServerResponse } from 'http';

type ExpressLikeHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  next?: (err?: unknown) => void
) => void;

let cachedApp: ExpressLikeHandler | null = null;
let initError: string | null = null;

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
) {
  if (!cachedApp) {
    try {
      const mod = await import('../server.ts');
      cachedApp =
        (mod.default as unknown as ExpressLikeHandler) ||
        (mod.app as unknown as ExpressLikeHandler);
    } catch (err) {
      initError =
        err instanceof Error
          ? `${err.name}: ${err.message}`
          : 'Failed to initialize API server.';
      console.error('API bootstrap failed:', err);
    }
  }

  if (!cachedApp) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: initError || 'Server failed to initialize.',
      })
    );
    return;
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    res.once('finish', done);
    res.once('close', done);
    try {
      cachedApp!(req, res, (err?: unknown) => {
        if (err) {
          console.error('Express fallback error:', err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                error:
                  err instanceof Error
                    ? err.message
                    : 'Internal server error.',
              })
            );
          }
        }
        done();
      });
    } catch (err) {
      console.error('Express handler threw:', err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            error:
              err instanceof Error ? err.message : 'Internal server error.',
          })
        );
      }
      done();
    }
  });
}
