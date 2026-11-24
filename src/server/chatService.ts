import type {
  SourceItem,
  StudioChatMessage,
  StudioProject,
} from '../types/studio';
import { runOrchestratedChatTurn } from './multiModelOrchestrator';

export async function runStudioChatTurn(params: {
  project: StudioProject;
  sources: SourceItem[];
  userMessage: string;
  history: StudioChatMessage[];
  modelId?: string;
  thinkingMode?: boolean;
  onChunk?: (delta: string) => void;
  signal?: AbortSignal;
}): Promise<{
  assistantMessage: StudioChatMessage;
  tokensUsed: number;
  modelUsed: string;
  fallbackEngaged?: boolean;
  fallbackReason?: string;
}> {
  const result = await runOrchestratedChatTurn({
    project: params.project,
    sources: params.sources,
    userMessage: params.userMessage,
    history: params.history,
    requestedModelId: params.modelId,
    thinkingMode: params.thinkingMode,
    onChunk: params.onChunk,
    signal: params.signal,
  });

  return {
    assistantMessage: result.assistantMessage,
    tokensUsed: result.tokensUsed,
    modelUsed: result.modelUsed,
    fallbackEngaged: result.fallbackEngaged,
    fallbackReason: result.fallbackReason,
  };
}

