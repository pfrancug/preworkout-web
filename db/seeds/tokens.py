"""Muscle vs equipment token classification for seed builders.

Keep in sync with shared/exerciseTokens.ts and shared/muscleGroups.ts LABEL_MAP.
"""

# LABEL_MAP keys from shared/muscleGroups.ts
MUSCLE_LABELS = {
    'chest', 'pecs', 'upper chest', 'inner chest',
    'anterior deltoids', 'anterior shoulder', 'lateral deltoids',
    'rear deltoids', 'shoulders', 'deltoids', 'rotator cuff',
    'biceps', 'brachialis', 'triceps',
    'forearms', 'wrists', 'grip', 'wrist flexors', 'wrist extensors',
    'abdominals', 'rectus abdominis', 'abs', 'transverse abdominis',
    'core', 'deep core stabilizers', 'obliques', 'serratus anterior',
    'intercostals', 'traps', 'trapezius', 'upper trapezius',
    'mid trapezius', 'lower trapezius', 'neck',
    'lats', 'upper lats', 'mid lats', 'middle back', 'rhomboids',
    'teres major', 'upper back', 'scapular stabilizers', 'thoracic spine',
    'back', 'lower back', 'erector spinae', 'spinal erectors', 'multifidus',
    'quadratus lumborum', 'lumbar spine',
    'glutes', 'gluteus medius', 'piriformis', 'hip rotators',
    'hip external rotators', 'hips', 'hip flexors', 'psoas', 'rectus femoris',
    'quadriceps', 'quads', 'hamstrings',
    'adductors', 'hip adductors', 'inner thighs', 'groin', 'abductors',
    'calves', 'gastrocnemius', 'soleus', 'achilles tendon', 'ankles',
    'tibialis anterior',
}

EQUIPMENT_TOKENS = {
    'ab wheel', 'band', 'bands', 'bar', 'barbell', 'bench', 'box', 'cable',
    'chair', 'dip bars', 'dumbbell', 'dumbbells', 'e-z curl bar',
    'elevated surface', 'exercise ball', 'ez curl bar', 'ez-bar', 'floor',
    'foam roll', 'foam roller', 'kettlebell', 'kettlebells', 'low bar',
    'machine', 'mat', 'medicine ball', 'parallel bars', 'parallettes',
    'pull-up bar', 'resistance band', 'rings', 'smith machine',
    'vertical bar', 'wall',
}

DROP_TOKENS = {'', 'body only', 'n/a', 'na', 'none', 'other', 'unknown'}


def norm_token(raw):
    return (raw or '').strip().lower()


def classify_token(raw):
    token = norm_token(raw)
    if not token or token in DROP_TOKENS:
        return 'drop'
    if token in EQUIPMENT_TOKENS:
        return 'equipment'
    return 'muscle'


def split_tokens(tokens):
    """Return (muscles, equipment, dropped) with unique lowercased values."""
    muscles, equipment, dropped, seen_m, seen_e = [], [], [], set(), set()
    for raw in tokens:
        token = norm_token(raw)
        kind = classify_token(token)
        if kind == 'drop':
            if token and token not in dropped:
                dropped.append(token)
            continue
        if kind == 'equipment':
            if token not in seen_e:
                seen_e.add(token)
                equipment.append(token)
            continue
        if token not in seen_m:
            seen_m.add(token)
            muscles.append(token)
    return muscles, equipment, dropped


def merge_equipment(*groups):
    out, seen = [], set()
    for group in groups:
        for raw in group:
            token = norm_token(raw)
            if classify_token(token) != 'equipment':
                continue
            if token not in seen:
                seen.add(token)
                out.append(token)
    return out
