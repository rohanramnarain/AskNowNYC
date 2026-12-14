declare module 'virtual:benchmark-questions' {
  const questions: readonly { id: string; question: string }[];
  export default questions;
}

declare module 'virtual:corpus-metadata' {
  const metadata: import('./search/types').CorpusMetadata;
  export default metadata;
}
