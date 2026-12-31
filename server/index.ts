/** The server for trips planned together: a cupboard with numbered versions. See core/wire.ts. */
import { answer, forgetOld, type Env } from './trips.ts';

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') ?? '';
    const cors: Record<string, string> = env.ORIGINS.split(' ').includes(origin)
      ? { 'access-control-allow-origin': origin, vary: 'origin' }
      : { vary: 'origin' };
    if (request.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'access-control-allow-methods': 'GET, PUT, POST',
          'access-control-allow-headers': 'content-type',
          'access-control-max-age': '86400',
        },
      });
    const { status, body } = await answer(request, env, Date.now());
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { ...cors, 'cache-control': 'no-store', 'content-type': 'application/json' },
    });
  },
  async scheduled(_event, env) {
    await forgetOld(env.DB, Date.now());
  },
} satisfies ExportedHandler<Env>;
