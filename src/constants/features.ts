/**
 * Build-time feature switches. `VITE_AI_ENABLED=false` (the Vercel deploy)
 * leaves AI pages and buttons visible but unusable, and the UI must not call
 * AI endpoints. The server still rejects those routes when `AI_ENABLED=false`.
 * Default: on.
 */
export const AI_ENABLED = import.meta.env.VITE_AI_ENABLED !== 'false';
