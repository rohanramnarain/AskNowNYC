import { CreateMLCEngine, prebuiltAppConfig, type MLCEngine } from '@mlc-ai/web-llm';
import {
  makeSelectionPrompt,
  selectedExcerpts,
  makePointPrompts,
  resolvePoint,
  type GroundedClaim,
  makeReviewPrompt,
  MAX_OUTPUT_TOKENS,
  MODEL_CONTEXT_TOKENS,
  MODEL_ID,
} from './grounding';
import type { AIEvent, AIRequest } from './protocol';
import { findLawLocation } from './law-location';
import { findRuleEvidence } from './rule-evidence';

const modelRepository = `https://huggingface.co/mlc-ai/${MODEL_ID}`;
const modelRevision = '9bd564b064631febf14deadcac492efb761d60c3';

const worker = self as unknown as DedicatedWorkerGlobalScope;
let engine: MLCEngine | undefined;
let activeId: number | undefined;
let queue = Promise.resolve();

function send(event: AIEvent) {
  worker.postMessage(event);
}

async function withGrammar<T>(id: number, grammar: string | undefined, complete: (grammar?: string) => Promise<T>) {
  try {
    return await complete(grammar);
  } catch (error) {
    if (!grammar || activeId !== id || !String(error).includes('Grammar matcher rejected')) throw error;
    // A rejected token can abort the decoder. Retry once and keep the same output validation.
    return complete();
  }
}

async function initialize() {
  const record = prebuiltAppConfig.model_list.find(({ model_id }) => model_id === MODEL_ID);
  if (record?.model !== modelRepository || record.overrides?.context_window_size !== MODEL_CONTEXT_TOKENS) {
    send({ type: 'error', message: 'The installed WebLLM version has no compatible Qwen model configuration.' });
    return;
  }

  try {
    engine = await CreateMLCEngine(MODEL_ID, {
      appConfig: {
        model_list: [{ ...record, model: `${record.model}/resolve/${modelRevision}/` }],
        useIndexedDBCache: false,
      },
      initProgressCallback: report => send({ type: 'progress', report }),
      logLevel: 'ERROR',
    });
    send({ type: 'ready' });
  } catch (error) {
    send({ type: 'error', message: String(error) });
  }
}

async function selectEvidence(engine: MLCEngine, { id, question, passages }: Extract<AIRequest, { type: 'answer' }>) {
  const focused = findRuleEvidence(question, passages);
  if (focused) return focused.length ? { status: 'selected' as const, excerpts: focused } : { status: 'insufficient' as const };
  const prompt = makeSelectionPrompt(question, passages);
  if (!prompt) return { status: 'insufficient' as const };
  const reply = await withGrammar(id, prompt.grammar, grammar => engine.chat.completions.create({
    messages: prompt.messages, temperature: 0, max_tokens: 20,
    ...(grammar ? { response_format: { type: 'grammar' as const, grammar } } : {}),
  }));
  const result = reply.choices[0];
  return selectedExcerpts(result?.finish_reason === 'stop' ? result.message.content ?? '' : '', prompt.excerpts);
}

async function answer(request: Extract<AIRequest, { type: 'answer' }>) {
  const { id, question, passages } = request;
  if (!engine || activeId !== id) return;

  try {
    const location = findLawLocation(question, passages);
    if (location) {
      send({ type: 'answer', id, answer: { status: 'answered', claims: [location] } });
      return;
    }
    const selected = await selectEvidence(engine, request);
    if (activeId !== id) return;
    if (selected.status !== 'selected') {
      send({ type: 'answer', id, answer: { status: selected.status } });
      return;
    }

    const claims: GroundedClaim[] = [];
    for (const excerpt of selected.excerpts) {
      const points = makePointPrompts(question, excerpt);
      if (!points.length) {
        send({ type: 'answer', id, answer: { status: 'insufficient' } });
        return;
      }
      for (const point of points) {
        const model = engine;
        const { text, stopped } = await withGrammar(id, point.grammar, async grammar => {
          const stream = await model.chat.completions.create({
            messages: point.messages, stream: true, temperature: 0, max_tokens: MAX_OUTPUT_TOKENS,
            ...(grammar ? { response_format: { type: 'grammar' as const, grammar } } : {}),
          });
          let text = '';
          let stopped = false;
          for await (const chunk of stream) {
            // Drain interrupted streams so WebLLM releases its generation lock for the next question.
            if (activeId !== id) continue;
            const choice = chunk.choices[0];
            text += choice?.delta.content ?? '';
            if (choice?.finish_reason === 'stop') stopped = true;
          }
          return { text, stopped };
        });
        if (activeId !== id) return;
        const claim = stopped && resolvePoint(text, point);
        if (!claim) {
          send({ type: 'answer', id, answer: { status: text.trim() === 'NONE' ? 'insufficient' : 'invalid' } });
          return;
        }
        const messages = makeReviewPrompt(question, claim, excerpt.quote);
        const review = messages && await withGrammar(id, 'root ::= "YES" | "NO"', grammar => model.chat.completions.create({
          messages, temperature: 0, max_tokens: 8,
          ...(grammar ? { response_format: { type: 'grammar' as const, grammar } } : {}),
        }));
        if (activeId !== id) return;
        const check = review?.choices[0];
        if (check?.finish_reason !== 'stop' || check.message.content?.trim() !== 'YES') {
          send({ type: 'answer', id, answer: { status: 'insufficient' } });
          return;
        }
        if (!claims.some(existing => existing.text === claim.text)) {
          claims.push(claim);
          send({ type: 'claim', id, claim });
        }
      }
    }
    send({ type: 'answer', id, answer: { status: 'answered', claims } });
  } catch (error) {
    if (activeId === id) send({ type: 'error', id, message: String(error) });
  } finally {
    if (activeId === id) activeId = undefined;
  }
}

worker.onmessage = ({ data }: MessageEvent<AIRequest>) => {
  switch (data.type) {
    case 'initialize':
      void initialize();
      break;
    case 'answer':
      if (activeId !== undefined) void engine?.interruptGenerate();
      activeId = data.id;
      queue = queue.then(() => answer(data));
      break;
    case 'interrupt':
      if (activeId === data.id) {
        activeId = undefined;
        void engine?.interruptGenerate();
      }
      break;
  }
};
