import { describe, expect, test } from 'vitest';

import { userSettingsSchema } from './data.ts';

describe('exerciseCollections in settings schemas', () => {
  test('accepts known dataset values and rejects unknown ones', () => {
    const valid = userSettingsSchema.safeParse({
      name: 'A',
      exerciseCollections: ['calisthenics', 'custom'],
    });
    expect(valid.success).toBe(true);

    const invalid = userSettingsSchema.safeParse({
      name: 'A',
      exerciseCollections: ['unknown-dataset'],
    });
    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      expect(invalid.error.issues[0]?.message).toBe(
        'Invalid exerciseCollections',
      );
    }
  });

  test('an omitted field stays valid (older clients)', () => {
    expect(userSettingsSchema.safeParse({ name: 'A' }).success).toBe(true);
  });
});
