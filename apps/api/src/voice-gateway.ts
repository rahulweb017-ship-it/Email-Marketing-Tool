// voice-gateway — the fourth process. Hosts the live audio WebSockets that telephony providers open for
// each AI call, and runs one CallSession per call. Kept apart from the API so deploys of the API don't
// cut live calls, and so audio work never blocks HTTP requests. Never dials: the worker does that.
import 'dotenv/config';
import http from 'http';
import { WebSocketServer } from 'ws';
import { db } from './config/database.js';
import { env } from './config/env.js';
import { redis } from './config/redis.js';
import { CallSession } from './modules/voice/runtime/call-session.js';
import { loadCallContext } from './modules/voice/runtime/context.js';
import { queuePostCall, verifyVoiceToken } from './modules/voice/voice.shared.js';

const LOCK_KEY = 'voice:gateway:lock';
const LOCK_TTL_S = 30;
const instanceId = `${process.pid}-${Date.now()}`;
const sessions = new Map<string, CallSession>();

async function main() {
  // One gateway per host keeps the per-org live-call view consistent; scale by host, not process.
  if ((await redis.set(LOCK_KEY, instanceId, 'EX', LOCK_TTL_S, 'NX')) !== 'OK') {
    console.error('[voice-gateway] another gateway instance is already running (Redis lock held). Exiting.');
    process.exit(1);
  }
  const lockTimer = setInterval(async () => {
    const owner = await redis.get(LOCK_KEY);
    if (owner === instanceId) await redis.expire(LOCK_KEY, LOCK_TTL_S);
    else { console.error('[voice-gateway] lost the gateway lock; exiting'); process.exit(1); }
  }, 10_000);

  // Calls that were live when a previous gateway died can't be resumed: close them out.
  const orphaned = await db('calls').where('status', 'in_progress').whereNull('ended_at')
    .update({ ended_at: new Date(), end_reason: 'gateway_restarted', updated_at: new Date() }, ['id']);
  for (const row of orphaned) await queuePostCall(row.id);
  if (orphaned.length) console.warn(`[voice-gateway] closed ${orphaned.length} call(s) interrupted by a restart`);

  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', live_calls: sessions.size }));
      return;
    }
    res.writeHead(404).end();
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  server.on('upgrade', async (req, socket, head) => {
    const match = /^\/voice\/stream\/([0-9a-f-]{36})\/([0-9a-f]{32})\/?(\?.*)?$/.exec(req.url || '');
    if (!match || !verifyVoiceToken('stream', match[1], match[2])) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    const callId = match[1];
    if (sessions.has(callId)) {
      socket.write('HTTP/1.1 409 Conflict\r\n\r\n');
      socket.destroy();
      return;
    }
    let loaded;
    try {
      loaded = await loadCallContext(callId);
    } catch (err: any) {
      console.error(`[voice-gateway] could not load call ${callId}: ${err.message}`);
    }
    if (!loaded) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }
    const { ctx, provider } = loaded;
    wss.handleUpgrade(req, socket, head, (ws) => {
      const session = new CallSession(ws, provider.stream, provider, ctx);
      sessions.set(callId, session);
      ws.on('close', () => sessions.delete(callId));
    });
  });

  server.listen(env.VOICE_PORT, () => console.log(`[voice-gateway] listening on :${env.VOICE_PORT}`));

  const shutdown = async () => {
    console.log(`[voice-gateway] shutting down (${sessions.size} live call(s))...`);
    clearInterval(lockTimer);
    server.close();
    await Promise.all([...sessions.values()].map((s) => s.finish('gateway_shutdown')));
    if (await redis.get(LOCK_KEY) === instanceId) await redis.del(LOCK_KEY);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[voice-gateway] failed to start:', err);
  process.exit(1);
});
