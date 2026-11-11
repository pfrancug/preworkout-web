import type { AiErrorCode } from '../../shared/ai.ts';

/** The chosen provider cannot answer; `code` maps to a translated hint in the UI. */
export class AiUnavailableError extends Error {
  readonly code: AiErrorCode;

  constructor(code: AiErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
