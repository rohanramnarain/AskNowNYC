import { env, pipeline } from '@huggingface/transformers';

export const embeddingDimension = 384;
export const embeddingModel = 'Xenova/all-MiniLM-L6-v2';
export const embeddingRevision = '751bff37182d3f1213fa05d7196b954e230abad9';

env.allowLocalModels = false;
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1;

function loadExtractor() {
  return pipeline('feature-extraction', embeddingModel, { dtype: 'q8', revision: embeddingRevision });
}

let extractor: ReturnType<typeof loadExtractor> | undefined;

export async function embedText(text: string): Promise<Float32Array> {
  extractor ??= loadExtractor().catch((error: unknown) => {
    extractor = undefined;
    throw error;
  });
  const output = await (await extractor)(text, { pooling: 'mean', normalize: true });
  return Float32Array.from(output.data as Float32Array);
}
