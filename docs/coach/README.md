# Coach method notes

Short method notes the AI gets as context, chosen per task (`server/ai/coach.ts`, `coach` in `server/ai/tasks.ts`); the chat can read them with the `get_coach_notes` tool. They describe **how** this coach programs calisthenics (and basic gym work); the numbers about the person always come from the code-computed facts.

| File                                   | Used by                                                  |
| -------------------------------------- | -------------------------------------------------------- |
| [progressions.md](./progressions.md)   | results evaluation, cycle summary, plan adjustment, chat |
| [periodization.md](./periodization.md) | cycle summary, plan adjustment, chat                     |
| [nutrition.md](./nutrition.md)         | weight & nutrition summary, results evaluation, chat     |

**Rules for editing:** keep each file short (local models have about 8k tokens of context; the whole set is ~1.5k tokens), write rules the model can apply to the facts (thresholds, if-then), and cite a source for every number or mark it as a coach rule. The text is our own summary (project license); the cited papers and guides are references, not copied content. Edit freely to match your own method; changes apply on the next AI request, no restart needed.
