// One live phone call: caller audio in -> VAD -> speech-to-text -> Claude (streaming, with tools) ->
// sentence-by-sentence text-to-speech -> audio back to the caller. Handles barge-in, silence, time limits,
// language switching, transfers and hang-up. Runs inside the voice-gateway process.
import Anthropic from '@anthropic-ai/sdk';
import type WebSocket from 'ws';
import { db } from '../../../config/database.js';
import { env } from '../../../config/env.js';
import type { StreamProtocol, TelephonyProvider } from '../providers/types.js';
import { synthesizeMulaw, transcribe } from '../speech/sarvam.js';
import { synthesizeMulawCached } from '../speech/tts-cache.js';
import { BROWSER_NO_PHONE, queuePostCall, setCallStatus, voiceUrls } from '../voice.shared.js';
import { cleanForSpeech, fillTemplate, isVoiceLanguage, splitSentences, takeSentences, voiceFor } from '../voice.utils.js';
import { buildSystem, buildTools, fallbackLines, toolInputs, type AgentConfig, type CallPerson, type ToolName } from './agent-brain.js';
import { sendWhatsAppFromCall } from './call-whatsapp.js';
import { Vad, mulawToPcm, resample } from './audio.js';

const SILENCE_REPROMPT_MS = 7_000;
const MAX_SILENT_REPROMPTS = 2;
const MIN_UTTERANCE_MS = 300;
const MAX_TOOL_ROUNDS = 3;
/** Send audio to the provider in ~0.5 s pieces so a barge-in "clear" drops little. */
const PLAY_CHUNK_BYTES = 4000;

let anthropic: Anthropic | null = null;
function claude(): Anthropic {
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is missing');
  anthropic ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  return anthropic;
}

export interface CallContext {
  /** Browser test from the agent page: nothing about real contacts is changed. */
  isTest: boolean;
  call: {
    id: string; org_id: string; direction: 'outbound' | 'inbound'; provider: string; provider_call_id: string | null;
    to_e164: string; from_e164: string; number_id: string | null; agent_id: string | null; contact_id: string | null;
  };
  agent: AgentConfig;
  person: CallPerson | null;
  contactLanguage: string | null;
  brand: string;
  businessName: string;
}

type EndAction = { kind: 'hangup'; reason: string } | { kind: 'transfer'; reason: string };

export class CallSession {
  private readonly startedAt = Date.now();
  private streamId = '';
  private readonly vad = new Vad();
  private readonly history: Anthropic.MessageParam[] = [];
  private system: Anthropic.TextBlockParam[] = [];
  private readonly tools: Anthropic.Tool[];
  private language: string;

  /** Increases on every new caller turn; stale async work checks it and bails out. */
  private turn = 0;
  private turnAbort: AbortController | null = null;
  private responding = false;
  /** Audio we've sent that the provider hasn't confirmed playing yet. */
  private readonly pendingMarks = new Set<string>();
  private markSeq = 0;
  private speechChain: Promise<void> = Promise.resolve();
  private firstAudioAt: number | null = null;
  private turnEndedAt = 0;

  private silenceTimer: NodeJS.Timeout | null = null;
  private silentReprompts = 0;
  private wrapUpTimer: NodeJS.Timeout | null = null;
  private hardStopTimer: NodeJS.Timeout | null = null;
  private endAction: EndAction | null = null;
  private endTimer: NodeJS.Timeout | null = null;
  private ended = false;

  private readonly flags: Record<string, unknown> = {};
  private readonly latencies: number[] = [];

  constructor(
    private readonly ws: WebSocket,
    private readonly protocol: StreamProtocol,
    private readonly provider: TelephonyProvider,
    private readonly ctx: CallContext,
  ) {
    this.tools = buildTools(ctx.agent);
    const preferred = ctx.contactLanguage && ctx.agent.languages.includes(ctx.contactLanguage) ? ctx.contactLanguage : null;
    this.language = preferred || ctx.agent.default_language;
    ws.on('message', (data) => this.onMessage(data.toString()));
    ws.on('close', () => void this.finish('stream_closed'));
    ws.on('error', (err) => this.log('websocket error', err.message));
  }

  private log(...args: unknown[]) {
    console.log(`[voice ${this.ctx.call.id.slice(0, 8)}]`, ...args);
  }

  private elapsedMs() { return Date.now() - this.startedAt; }

  /** The other party's number, or null on a browser test without one. */
  private callerPhone(): string | null {
    const { call } = this.ctx;
    const phone = call.direction === 'outbound' ? call.to_e164 : call.from_e164;
    return phone && phone !== BROWSER_NO_PHONE ? phone : null;
  }

  // ─── Provider messages ───

  private onMessage(raw: string) {
    const msg = this.protocol.parse(raw);
    switch (msg.type) {
      case 'start':
        this.streamId = msg.streamId;
        void this.onStart(msg.providerCallId);
        break;
      case 'media':
        if (this.streamId && !this.ended) this.onAudio(msg.audio);
        break;
      case 'mark':
        this.onMark(msg.name);
        break;
      case 'stop':
        void this.finish('caller_hung_up');
        break;
    }
  }

  private async onStart(providerCallId?: string) {
    const { call, agent } = this.ctx;
    this.log('stream started', this.language);
    if (providerCallId && providerCallId !== call.provider_call_id) call.provider_call_id = providerCallId;
    await setCallStatus(call.id, 'in_progress', {
      answered_at: new Date(), ...(providerCallId ? { provider_call_id: providerCallId } : {}),
    }).catch((err) => this.log('status update failed', err.message));

    const greeting = agent.greeting
      ? fillTemplate(agent.greeting, {
        first_name: this.ctx.person?.first_name, last_name: this.ctx.person?.last_name,
        company_name: this.ctx.person?.company_name, agent_name: agent.agent_name, business_name: this.ctx.businessName,
      })
      : null;
    this.system = buildSystem({
      agent, brand: this.ctx.brand, businessName: this.ctx.businessName, direction: call.direction,
      person: this.ctx.person, phone: this.callerPhone() || 'unknown (test call from the browser)', greetingSpoken: greeting,
    });

    // Wrap up politely 20 s before the limit, hang up hard at the limit.
    const limitMs = agent.max_duration_s * 1000;
    this.wrapUpTimer = setTimeout(() => {
      void this.respond('[time limit: the call must end now. Say a short, polite goodbye and call end_call.]');
    }, Math.max(10_000, limitMs - 20_000));
    this.hardStopTimer = setTimeout(() => void this.hangup('time_limit'), limitMs);

    if (greeting) {
      this.recordTurn('agent', greeting);
      // Sentence by sentence and cached: the parts without the caller's name are the same on every call.
      for (const s of splitSentences(greeting)) this.speak(s, this.turn, true);
      this.markTurnEnd(this.turn);
    } else {
      await this.respond('[call connected: greet the caller and begin]');
    }
  }

  private onAudio(mulaw: Buffer) {
    // While the agent is talking, demand louder speech before treating it as an interruption (line echo).
    this.vad.boost = this.agentAudible() ? 2 : 1;
    for (const ev of this.vad.push(mulawToPcm(mulaw))) {
      if (ev.type === 'speech_start') {
        this.clearSilenceTimer();
        if (this.agentAudible() || this.responding) this.bargeIn();
      } else if (ev.durationMs >= MIN_UTTERANCE_MS) {
        void this.onUtterance(ev.audio);
      }
    }
  }

  private onMark(name: string) {
    this.pendingMarks.delete(name);
    if (name === 'end' && this.endAction) {
      void this.runEndAction();
      return;
    }
    const turnEnd = /^turn-(\d+)$/.exec(name);
    if (turnEnd && Number(turnEnd[1]) === this.turn && !this.responding && !this.endAction) this.startSilenceTimer();
  }

  private agentAudible(): boolean {
    return [...this.pendingMarks].some((m) => m.startsWith('a-'));
  }

  // ─── Caller turns ───

  private bargeIn() {
    this.log('barge-in');
    this.turn++;
    this.turnAbort?.abort();
    this.turnAbort = null;
    this.responding = false;
    this.speechChain = Promise.resolve();
    if (this.streamId) this.send(this.protocol.clear(this.streamId));
    this.pendingMarks.clear();
    this.markLastAgentTurnInterrupted();
  }

  private async onUtterance(audio: Int16Array) {
    if (this.ended || this.endAction) return;
    const myTurn = ++this.turn;
    this.turnAbort?.abort();
    const spokeAt = Date.now();
    const multi = this.ctx.agent.languages.length > 1;
    let text = '';
    let detected: string | null = null;
    try {
      const t = await transcribe(resample(audio, 8000, 16000), multi ? 'unknown' : this.language);
      text = t.text;
      detected = t.language;
    } catch (err: any) {
      this.log('stt failed', err.message);
      if (myTurn !== this.turn) return;
      this.speak(fallbackLines(this.language).repeat, myTurn, true);
      this.markTurnEnd(myTurn);
      return;
    }
    if (myTurn !== this.turn || this.ended) return;
    if (!text) { this.startSilenceTimer(); return; }

    if (detected && detected !== this.language && this.ctx.agent.languages.includes(detected) && isVoiceLanguage(detected)) {
      this.log('language ->', detected);
      this.language = detected;
    }
    this.silentReprompts = 0;
    this.recordTurn('user', text, this.language);
    this.turnEndedAt = spokeAt;
    await this.respond(`[lang=${detected || this.language}] ${text}`, myTurn);
  }

  /** Ask Claude for the next thing to say (and do), streaming sentences to TTS as they arrive. */
  private async respond(userContent: string, myTurn = ++this.turn) {
    if (this.ended || this.endAction) return;
    this.clearSilenceTimer();
    this.history.push({ role: 'user', content: userContent });
    this.responding = true;
    this.firstAudioAt = null;
    let spoken = '';
    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        if (myTurn !== this.turn) return this.keepPartial(spoken);
        const abort = new AbortController();
        this.turnAbort = abort;
        const stream = claude().messages.stream({
          model: env.AI_VOICE_MODEL,
          max_tokens: 400,
          // Live speech: answer fast. Thinking off + low effort keeps first-token latency down.
          thinking: { type: 'disabled' },
          output_config: { effort: 'low' },
          system: this.system,
          tools: this.tools,
          messages: this.history,
        }, { signal: abort.signal });

        let buffer = '';
        for await (const event of stream) {
          if (myTurn !== this.turn) break;
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            buffer += event.delta.text;
            const { sentences, rest } = takeSentences(buffer);
            buffer = rest;
            for (const s of sentences) { spoken += (spoken ? ' ' : '') + s; this.speak(s, myTurn); }
          }
        }
        if (myTurn !== this.turn) return this.keepPartial(spoken);
        const message = await stream.finalMessage();
        if (buffer.trim()) { spoken += (spoken ? ' ' : '') + buffer.trim(); this.speak(buffer.trim(), myTurn); }

        if (message.stop_reason === 'refusal') {
          const line = fallbackLines(this.language).sorry;
          this.speak(line, myTurn, true);
          this.history.push({ role: 'assistant', content: line });
          spoken += ` ${line}`;
          break;
        }
        this.history.push({ role: 'assistant', content: message.content });
        if (message.stop_reason !== 'tool_use') break;

        const results = await this.runTools(message.content);
        this.history.push({ role: 'user', content: results });
        if (this.endAction) break; // goodbye already said; don't ask for more
      }
      if (spoken.trim()) this.recordTurn('agent', spoken.trim(), this.language);
      if (this.endAction) this.scheduleEnd(myTurn);
      else this.markTurnEnd(myTurn);
    } catch (err: any) {
      if (myTurn !== this.turn || err instanceof Anthropic.APIUserAbortError) return this.keepPartial(spoken);
      this.log('llm failed', err.message);
      // Keep the history valid (every user turn answered) and keep the caller engaged.
      const line = fallbackLines(this.language).repeat;
      this.history.push({ role: 'assistant', content: line });
      this.speak(line, myTurn, true);
      this.markTurnEnd(myTurn);
    } finally {
      if (myTurn === this.turn) { this.responding = false; this.turnAbort = null; }
    }
  }

  /** Barge-in cut the agent off: remember only what it actually got to say. */
  private keepPartial(spoken: string) {
    if (!spoken.trim()) return;
    this.history.push({ role: 'assistant', content: `${spoken.trim()} [interrupted by the caller]` });
    this.recordTurn('agent', spoken.trim(), this.language, true);
  }

  private async runTools(content: Anthropic.ContentBlock[]): Promise<Anthropic.ToolResultBlockParam[]> {
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of content) {
      if (block.type !== 'tool_use') continue;
      const name = block.name as ToolName;
      const schema = toolInputs[name];
      const parsed = schema?.safeParse(block.input);
      if (!schema || !parsed?.success) {
        results.push({ type: 'tool_result', tool_use_id: block.id, is_error: true, content: JSON.stringify({ INVALID_INPUT: block.input }) });
        continue;
      }
      const input: any = parsed.data;
      let reply = 'Done.';
      switch (name) {
        case 'end_call':
          this.endAction = { kind: 'hangup', reason: input.reason || 'agent_ended' };
          reply = 'The call will end after your goodbye is spoken.';
          break;
        case 'transfer_to_human':
          if (this.ctx.agent.transfer_number) {
            this.endAction = { kind: 'transfer', reason: input.reason || 'caller_requested' };
            this.flags.transferred = true;
            reply = 'Transferring after your sentence is spoken.';
          } else {
            reply = 'Transfer is not available. Offer a callback instead.';
          }
          break;
        case 'update_lead':
          if (input.status) this.flags.lead_status = input.status;
          if (input.temperature) this.flags.temperature = input.temperature;
          if (input.notes) this.flags.notes = [...((this.flags.notes as string[]) || []), input.notes];
          break;
        case 'schedule_callback':
          this.flags.callback = { when: input.when, notes: input.notes || null };
          break;
        case 'opt_out':
          this.flags.opt_out = true;
          await this.optOut().catch((err) => this.log('opt-out failed', err.message));
          reply = 'The caller is opted out of future calls. Confirm it, say goodbye and end the call.';
          break;
        case 'send_whatsapp': {
          const sent = (this.flags.whatsapp_sent as string[]) || [];
          if (sent.includes(input.message)) { reply = 'That message was already sent on this call.'; break; }
          const result = await sendWhatsAppFromCall({
            orgId: this.ctx.call.org_id, agent: this.ctx.agent, key: input.message,
            phone: this.callerPhone(), contactId: this.ctx.call.contact_id, isTest: this.ctx.isTest,
          });
          if (result.ok) this.flags.whatsapp_sent = [...sent, input.message];
          else {
            this.flags.whatsapp_failed = [...((this.flags.whatsapp_failed as string[]) || []), `${input.message}: ${result.error}`];
            this.log('whatsapp failed', result.error);
          }
          reply = result.reply;
          break;
        }
        case 'switch_language':
          if (this.ctx.agent.languages.includes(input.language)) {
            this.language = input.language;
            reply = `Voice switched to ${input.language}. Continue in that language.`;
          } else {
            reply = 'That language is not enabled for this agent.';
          }
          break;
      }
      this.recordTurn('tool', `${name} ${JSON.stringify(input)}`);
      results.push({ type: 'tool_result', tool_use_id: block.id, content: reply });
    }
    return results;
  }

  private async optOut() {
    const { call } = this.ctx;
    const phone = this.callerPhone();
    if (this.ctx.isTest || !phone) return; // a test never opts a real contact out
    const contacts = await db('contacts').where({ org_id: call.org_id, phone_e164: phone }).select('id');
    if (!contacts.length) return;
    await db('contacts').whereIn('id', contacts.map((c) => c.id))
      .update({ call_opt_out: true, call_opt_out_at: new Date(), updated_at: new Date() });
    for (const c of contacts) {
      const existing = await db('consent_records').where({ org_id: call.org_id, contact_id: c.id, consent_type: 'voice_marketing' }).first();
      const row = { status: 'revoked', source: 'ai_call', revoked_at: new Date(), updated_at: new Date() };
      if (existing) await db('consent_records').where('id', existing.id).update(row);
      else await db('consent_records').insert({ org_id: call.org_id, contact_id: c.id, consent_type: 'voice_marketing', ...row });
    }
  }

  // ─── Speech out ───

  /** Queue a sentence: TTS starts immediately, playback stays in order. `fixed` lines repeat across calls and are cached. */
  private speak(text: string, myTurn: number, fixed = false) {
    const clean = cleanForSpeech(text);
    if (!clean) return;
    const lang = this.language;
    const opts = { language: lang, speaker: voiceFor(this.ctx.agent.voices, lang, this.ctx.agent.default_language), pace: this.ctx.agent.pace };
    const audioPromise = (fixed ? synthesizeMulawCached(clean, opts) : synthesizeMulaw(clean, opts))
      .catch((err) => { this.log('tts failed', err.message); return null; });
    this.speechChain = this.speechChain.then(async () => {
      const audio = await audioPromise;
      if (!audio || myTurn !== this.turn || this.ended || !this.streamId) return;
      if (this.firstAudioAt === null) {
        this.firstAudioAt = Date.now();
        if (this.turnEndedAt) this.latencies.push(this.firstAudioAt - this.turnEndedAt);
      }
      for (let i = 0; i < audio.length; i += PLAY_CHUNK_BYTES) {
        this.send(this.protocol.play(this.streamId, audio.subarray(i, i + PLAY_CHUNK_BYTES)));
      }
      const mark = `a-${++this.markSeq}`;
      this.pendingMarks.add(mark);
      this.send(this.protocol.mark(this.streamId, mark));
    });
  }

  /** After this turn's audio plays, start listening for silence. */
  private markTurnEnd(myTurn: number) {
    this.speechChain = this.speechChain.then(() => {
      if (myTurn !== this.turn || !this.streamId || this.ended) return;
      const mark = `turn-${myTurn}`;
      this.pendingMarks.add(mark);
      this.send(this.protocol.mark(this.streamId, mark));
    });
  }

  /** After the goodbye plays, hang up / transfer. Falls back to a timer if the provider never confirms playback. */
  private scheduleEnd(myTurn: number) {
    this.speechChain = this.speechChain.then(() => {
      if (this.ended || !this.streamId) return;
      this.pendingMarks.add('end');
      this.send(this.protocol.mark(this.streamId, 'end'));
      this.endTimer = setTimeout(() => void this.runEndAction(), 15_000);
    });
    void myTurn;
  }

  private send(payload: string) {
    if (this.ws.readyState === this.ws.OPEN) this.ws.send(payload);
  }

  // ─── Silence ───

  private startSilenceTimer() {
    this.clearSilenceTimer();
    if (this.ended || this.endAction) return;
    this.silenceTimer = setTimeout(() => {
      if (this.vad.isSpeaking || this.responding) return;
      this.silentReprompts++;
      if (this.silentReprompts > MAX_SILENT_REPROMPTS) {
        void this.respond('[silence: the caller has not responded for a while. Say a brief goodbye and call end_call.]');
      } else {
        void this.respond('[silence: the caller has not said anything for a few seconds. Check if they can hear you, briefly.]');
      }
    }, SILENCE_REPROMPT_MS);
  }

  private clearSilenceTimer() {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    this.silenceTimer = null;
  }

  // ─── Ending ───

  private async runEndAction() {
    if (this.endTimer) clearTimeout(this.endTimer);
    this.endTimer = null;
    const action = this.endAction;
    if (!action || this.ended) return;
    if (action.kind === 'transfer') {
      try {
        const id = this.ctx.call.provider_call_id;
        if (!id) throw new Error('no provider call id');
        await this.provider.transfer(id, voiceUrls.transfer(this.ctx.call.provider, this.ctx.call.id));
        this.flags.transferred = true;
        return; // the provider ends our stream once the transfer happens
      } catch (err: any) {
        this.log('transfer failed', err.message);
        this.flags.transfer_failed = err.message;
      }
    }
    await this.hangup(action.reason);
  }

  async hangup(reason: string) {
    const id = this.ctx.call.provider_call_id;
    if (id) await this.provider.hangup(id).catch((err) => this.log('hangup failed', err.message));
    await this.finish(reason);
  }

  async finish(reason: string) {
    if (this.ended) return;
    this.ended = true;
    this.turn++;
    this.turnAbort?.abort();
    this.clearSilenceTimer();
    for (const t of [this.wrapUpTimer, this.hardStopTimer, this.endTimer]) if (t) clearTimeout(t);
    if (this.ws.readyState === this.ws.OPEN) this.ws.close();
    this.log('ended:', reason);

    const avgLatency = this.latencies.length ? Math.round(this.latencies.reduce((a, b) => a + b, 0) / this.latencies.length) : null;
    try {
      await db('calls').where('id', this.ctx.call.id).update({
        ended_at: new Date(),
        end_reason: reason.slice(0, 50),
        language: this.language,
        flags: JSON.stringify(this.flags),
        avg_latency_ms: avgLatency,
        updated_at: new Date(),
      });
      if (this.flags.transferred) await db('calls').where('id', this.ctx.call.id).update({ outcome: 'transferred' });
    } catch (err: any) {
      this.log('could not save call end', err.message);
    }
    await queuePostCall(this.ctx.call.id).catch(() => undefined);
  }

  // ─── Transcript ───

  private recordTurn(role: 'agent' | 'user' | 'tool', text: string, language: string | null = null, interrupted = false) {
    const latency = role === 'agent' && this.firstAudioAt && this.turnEndedAt ? this.firstAudioAt - this.turnEndedAt : null;
    db('call_turns').insert({
      call_id: this.ctx.call.id, role, text: text.slice(0, 4000), language,
      at_ms: this.elapsedMs(), latency_ms: latency && latency > 0 ? latency : null, interrupted,
    }).catch((err: Error) => this.log('turn save failed', err.message));
  }

  private markLastAgentTurnInterrupted() {
    db('call_turns').where({ call_id: this.ctx.call.id, role: 'agent' })
      .whereIn('id', db('call_turns').where({ call_id: this.ctx.call.id, role: 'agent' }).max('id'))
      .update({ interrupted: true })
      .catch(() => undefined);
  }
}
