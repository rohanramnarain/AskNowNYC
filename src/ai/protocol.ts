import type { EvidencePassage, GroundedAnswer, GroundedClaim } from './grounding';

export interface ModelProgress {
  progress: number;
  text: string;
  timeElapsed: number;
}

export type AIRequest =
  | { type: 'initialize' }
  | { type: 'answer'; id: number; question: string; passages: readonly EvidencePassage[] }
  | { type: 'interrupt'; id: number };

export type AIEvent =
  | { type: 'progress'; report: ModelProgress }
  | { type: 'ready' }
  | { type: 'claim'; id: number; claim: GroundedClaim }
  | { type: 'answer'; id: number; answer: GroundedAnswer }
  | { type: 'error'; id?: number; message: string };
