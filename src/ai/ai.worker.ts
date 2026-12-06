import { CreateMLCEngine, prebuiltAppConfig, type MLCEngine } from '@mlc-ai/web-llm';
import {
  selectedExcerpts,
  makePointPrompts,
  resolvePoint,
  type GroundedClaim,
  makeReviewPrompt,
  makeSourceReviewPrompt,
  makeAnswerProofPrompt,
  answerProofMatches,
  structuredSourceEvidence,
  MAX_OUTPUT_TOKENS,
  MODEL_CONTEXT_TOKENS,
  MODEL_ID,
} from './grounding';
import type { EvidencePassage, Excerpt } from './grounding';
import type { AIEvent, AIRequest } from './protocol';
import { answerScope, planScopedAnswer } from './answer-plan';
import { makeConditionPrompt, makeConditionReview, resolveCondition } from './conditional-evidence';
import { sourceExcerptAnswer } from './source-answer';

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

async function selectEvidence(engine: MLCEngine, id: number, plan: Extract<NonNullable<ReturnType<typeof planScopedAnswer>>, { kind: 'selection' | 'excerpts' }>) {
  if (plan.kind === 'excerpts') return { status: 'selected' as const, excerpts: plan.excerpts };
  const { prompt } = plan;
  const reply = await withGrammar(id, prompt.grammar, grammar => engine.chat.completions.create({
    messages: prompt.messages, temperature: 0, max_tokens: 20,
    ...(grammar ? { response_format: { type: 'grammar' as const, grammar } } : {}),
  }));
  const result = reply.choices[0];
  return selectedExcerpts(result?.finish_reason === 'stop' ? result.message.content ?? '' : '', prompt.excerpts);
}

async function reviewMessages(model: MLCEngine, id: number, messages: ReturnType<typeof makeReviewPrompt>) {
  if (!messages) return false;
  const review = await withGrammar(id, 'root ::= "YES" | "NO"', grammar => model.chat.completions.create({
    messages, temperature: 0, max_tokens: 8,
    ...(grammar ? { response_format: { type: 'grammar' as const, grammar } } : {}),
  }));
  const check = review.choices[0];
  return activeId === id && check?.finish_reason === 'stop' && check.message.content?.trim() === 'YES';
}

function publishAnswer(id: number, claims: GroundedClaim[]) {
  // Wait for every required piece so the reader does not see a rule without its exception.
  for (const claim of claims) send({ type: 'claim', id, claim });
  send({ type: 'answer', id, answer: { status: 'answered', claims } });
}

type SelectionPlan = Extract<NonNullable<ReturnType<typeof planScopedAnswer>>, { kind: 'selection' }>;
const insufficientSource = { status: 'insufficient' } as const;

async function missingCondition(model: MLCEngine, id: number, question: string, prompt: ReturnType<typeof makeConditionPrompt>) {
  if (!prompt || activeId !== id) return;
  const reply = await withGrammar(id, prompt.grammar, grammar => model.chat.completions.create({
    messages: prompt.messages, temperature: 0, max_tokens: 8,
    ...(grammar ? { response_format: { type: 'grammar' as const, grammar } } : {}),
  }));
  const choice = reply.choices[0];
  if (activeId !== id || choice?.finish_reason !== 'stop') return;
  const option = resolveCondition(choice.message.content ?? '', prompt);
  if (option && await reviewMessages(model, id, makeConditionReview(question, option))) return option;
}

async function hasAnswerProof(model: MLCEngine, id: number, question: string, excerpt: Excerpt, passages: readonly EvidencePassage[]) {
  if (activeId !== id) return false;
  const passage = passages.find(candidate => candidate.id === excerpt.sourceId);
  const messages = passage && makeAnswerProofPrompt(question, excerpt, passage);
  if (!messages) return false;
  const reply = await model.chat.completions.create({ messages, temperature: 0, max_tokens: 64 });
  const choice = reply.choices[0];
  return activeId === id && choice?.finish_reason === 'stop' && answerProofMatches(question, choice.message.content ?? '', excerpt);
}

async function verifiedRetry(model: MLCEngine, id: number, question: string, candidates: readonly Excerpt[]) {
  // Review only the leading typed clause. Its subject, action and requested fact
  // were already checked together in the same source sentence.
  const [excerpt] = candidates;
  if (excerpt && activeId === id && await reviewMessages(model, id, makeSourceReviewPrompt(question, [excerpt]))) {
    return { status: 'selected' as const, excerpts: [excerpt] };
  }
  return insufficientSource;
}

async function checkedSourceExcerpts(model: MLCEngine, id: number, question: string, passages: readonly EvidencePassage[], plan: SelectionPlan) {
  const attempted = new Set<Excerpt>();
  async function prove(excerpt: Excerpt) {
    if (activeId !== id || attempted.has(excerpt)) return false;
    attempted.add(excerpt);
    return hasAnswerProof(model, id, question, excerpt, passages);
  }

  const { primary } = plan.prompt;
  if (primary && (await prove(primary) || (activeId === id
    && await reviewMessages(model, id, makeSourceReviewPrompt(question, [primary]))))) {
    return { status: 'selected' as const, excerpts: [primary] };
  }
  if (activeId !== id) return insufficientSource;
  const selected = await selectEvidence(model, id, plan);
  if (activeId !== id) return insufficientSource;
  if (selected.status === 'invalid') return selected;
  if (selected.status === 'selected') {
    if (selected.excerpts.length === 1 && await prove(selected.excerpts[0])) return selected;
    if (selected.excerpts.length > 1) {
      const complete = await reviewMessages(model, id, makeSourceReviewPrompt(question, selected.excerpts));
      if (complete) {
        const proofs = [];
        for (const excerpt of selected.excerpts) proofs.push(await prove(excerpt));
        if (proofs.every(Boolean)) return selected;
      }
      return insufficientSource;
    }
  }
  // A weak selection should not disqualify the leading applicable clause. Check
  // at most one alternate, with the same quote-level requirements.
  if (/\b(?:and|also)\s+(?:who|what|when|where|how|which|do|does|can|must)\b/i.test(question)) return insufficientSource;
  const alternative = [...plan.prompt.excerpts.values()].find(excerpt => !attempted.has(excerpt));
  return alternative && await prove(alternative) ? { status: 'selected' as const, excerpts: [alternative] } : insufficientSource;
}

async function answer(request: Extract<AIRequest, { type: 'answer' }>) {
  const { id, question } = request;
  if (!engine || activeId !== id) return;

  try {
    const scope = answerScope(question, request.passages);
    if (scope.kind !== 'passages') {
      send({ type: 'answer', id, answer: { status: 'insufficient' } });
      return;
    }
    const passages = scope.passages;
    const plan = planScopedAnswer(question, passages);
    if (!plan || plan.kind === 'direct') {
      send({ type: 'answer', id, answer: plan?.answer ?? { status: 'insufficient' } });
      return;
    }
    if (plan.kind === 'clarify') {
      send({ type: 'answer', id, answer: { status: 'insufficient' } });
      return;
    }
    if (plan.kind === 'targeted' || (plan.kind === 'selection' && plan.prompt.sourceOnly)) {
      const condition = await missingCondition(engine, id, question, plan.kind === 'targeted' ? plan.condition
        : makeConditionPrompt(question, [...plan.prompt.excerpts.values()], passages));
      if (activeId !== id) return;
      if (condition) {
        send({ type: 'answer', id, answer: { status: 'clarify', condition } });
        return;
      }
      let result = plan.kind === 'selection' ? await checkedSourceExcerpts(engine, id, question, passages, plan) : insufficientSource;
      if (result.status === 'insufficient' && activeId === id) result = await verifiedRetry(engine, id, question,
        plan.kind === 'targeted' ? plan.excerpts : structuredSourceEvidence(question, passages));
      if (activeId !== id) return;
      if (result.status === 'selected') publishAnswer(id, result.excerpts.map(sourceExcerptAnswer));
      else send({ type: 'answer', id, answer: { status: result.status } });
      return;
    }
    const selected = await selectEvidence(engine, id, plan);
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
        const verified = await reviewMessages(model, id, makeReviewPrompt(question, claim, excerpt.quote));
        if (activeId !== id) return;
        if (!verified) {
          send({ type: 'answer', id, answer: { status: 'insufficient' } });
          return;
        }
        if (!claims.some(existing => existing.text === claim.text)) claims.push(claim);
      }
    }
    publishAnswer(id, claims);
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
