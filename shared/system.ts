/** System page: AI models, their pipeline and what is used for which task. */
import type { AiProvider, AiTask, IAiStatus } from './ai.ts';

export type PipelineStepStatus = 'ok' | 'warn' | 'error' | 'idle';

export interface IPipelineStep {
  key:
    | 'data'
    | 'analytics'
    | 'facts'
    | 'provider'
    | 'memory'
    | 'generate'
    | 'validate'
    | 'save'
    | 'approve';
  status: PipelineStepStatus;
  /** Machine values for the translated detail line */
  values: Record<string, string | number | null>;
  /** Models / components of the step (tags) */
  tags: string[];
}

export interface ISystemTask {
  task: AiTask;
  tools: boolean;
  maxSteps: number;
  temperature: number;
  output: 'stream' | 'object';
  prefetch: string[];
  savedTo: string;
}

export interface IModelUsage {
  provider: string;
  model: string;
  /** chat_messages | ai_reports | plan_proposals */
  source: string;
  count: number;
  lastAt: string | null;
}

export interface ISystemStatus {
  /** ISO time of the check */
  checkedAt: string;
  /** Provider chosen in the preferences (or the default) */
  provider: AiProvider;
  /** Model that answers now for that provider (null = unavailable) */
  activeModel: string | null;
  status: IAiStatus;
  config: {
    ollamaBaseUrl: string;
    ollamaModel: string;
    ollamaFallbackModel: string | null;
    xaiModel: string;
    loadTimeoutMs: number;
    idleTimeoutMs: number;
  };
  pipeline: IPipelineStep[];
  tasks: ISystemTask[];
  usage: IModelUsage[];
}
