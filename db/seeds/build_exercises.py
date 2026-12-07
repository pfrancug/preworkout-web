"""Build db/seeds/exercises.json from the two Hugging Face calisthenics datasets.

Usage:
  curl -L https://huggingface.co/datasets/Martjn/calisthenics_exercises/resolve/main/exercises.jsonl -o martjn.jsonl
  curl -L https://huggingface.co/datasets/RafaelJaime/calisthenics_exercises/resolve/main/data/Exercises.csv -o rafael.csv
  python db/seeds/build_exercises.py martjn.jsonl rafael.csv > db/seeds/exercises_calisthenics.sql

The output is the canonical seed file in db/seeds/ (applied by server/seeds.ts on
first boot when the library is absent). Never regenerate an already applied
migration — write a new one for later changes.

Difficulty, measurement type, equipment (Martjn) and progression chains are
derived heuristically from exercise names and should be reviewed by the coach.
"""

import csv
import json
import re
import sys

from tokens import merge_equipment, split_tokens

MARTJN_URL = 'https://huggingface.co/datasets/Martjn/calisthenics_exercises'
RAFAEL_URL = 'https://huggingface.co/datasets/RafaelJaime/calisthenics_exercises'

# Abbreviations used in the RafaelJaime dataset (longest first)
ABBREV = [
    (r'\bHS PU\b', 'Handstand Push-Up'), (r'\bHeS PU\b', 'Headstand Push-Up'),
    (r'\bPP PU\b', 'Pseudo Planche Push-Up'), (r'\bPP Push Up\b', 'Pseudo Planche Push-Up'),
    (r'\bOA PU\b', 'One-Arm Push-Up'), (r'\bOA\b', 'One-Arm'), (r'\bPU\b', 'Push-Up'),
    (r'\bMU Neg\b', 'Muscle-Up Negative'), (r'\bMU\b', 'Muscle-Up'),
    (r'\bFL\b', 'Front Lever'), (r'\bBL\b', 'Back Lever'), (r'\bHS\b', 'Handstand'),
    (r'\bC2B\b', 'Chest-to-Bar'), (r'\bICM\b', 'Ice Cream Maker'), (r'\bRTO\b', 'Rings Turned Out'),
    (r'\bShld\b', 'Shoulder'), (r'\bAdv\b', 'Advanced'), (r'\bSup Hold\b', 'Support Hold'),
    (r'\bFoot Sup\b', 'Foot-Supported'), (r'\bInv\b', 'Inverted'), (r'\bNeg\b', 'Negative'),
    (r'\bOne Arm\b', 'One-Arm'), (r'\bPull Up\b', 'Pull-Up'), (r'\bPush Up\b', 'Push-Up'), (r'\bMuscle Up\b', 'Muscle-Up'),
]

RAFAEL_CATEGORY = {'Upper Body Push': 'push', 'Upper Body Pull': 'pull', 'Core': 'core'}


def expand(name):
    out = name
    for pat, rep in ABBREV:
        out = re.sub(pat, rep, out)
    return out


def norm(name):
    return re.sub(r'[^a-z0-9]', '', name.lower().replace('pushup', 'pushup'))


def slug(name):
    return re.sub(r'-+', '-', re.sub(r'[^a-z0-9]+', '-', name.lower())).strip('-')


def has(n, *words):
    return any(w in n for w in words)


def measurement(name, category):
    n = name.lower()
    if has(n, 'bear crawl', 'crab walk'):
        return 'distance_time'
    if has(n, 'split squat', 'glute bridge', 'dragon flag'):
        return 'reps'
    if has(n, 'push-up', 'pull-up', 'dip', 'row', 'muscle-up', 'press', ' to ', 'raise',
           'rotation', 'shoulder tap', 'rock', 'switch', 'circles', 'dislocate', 'angel',
           'cat-cow', 'curl', 'windmill', 'negative', 'progression', 'skin the cat', 'pull'):
        return 'reps'
    if has(n, 'hold', 'plank', 'l-sit', 'v-sit', 'manna', 'lever', 'flag', 'planche',
           'handstand', 'crow', 'support', 'hang', 'wall sit', 'bridge', 'stretch', 'pose',
           'split', 'cross', 'shoulder stand', 'compression'):
        return 'hold'
    if category == 'mobility':
        return 'hold'
    return 'reps'


def difficulty(name):
    n = name.lower()
    if has(n, 'iron cross', 'maltese', 'victorian', 'one-arm pull-up', 'one-arm straight',
           'tiger bend', 'japanese handstand', 'high one-arm'):
        return 'elite'
    if has(n, 'advanced tuck'):
        return 'advanced'
    if has(n, 'tuck', 'negative', 'foot-supported'):
        return 'intermediate'
    if has(n, 'one-arm', 'pistol', 'shrimp', 'dragon', 'muscle-up', 'front lever',
           'back lever', 'flag', 'handstand push-up', 'planche', 'typewriter', 'l-sit pull-up',
           'nordic', 'manna', 'v-sit', 'press to handstand', '360', 'kip-up', 'straddle',
           'elbow lever', 'straight-arm press', 'one leg', 'ring handstand', 'archer pull'):
        return 'advanced'
    if has(n, 'wall push', 'incline', 'knee', 'assisted', 'scapula', 'dead bug', 'bird dog',
           'glute bridge', 'bodyweight squat', 'forearm plank', 'cat-cow', 'wrist circles',
           'stretch', 'lunge', 'step-up', 'calf raise', 'superman', 'crunch', 'wall angel',
           'shoulder dislocate', 'pose', 'inchworm', 'star jump', 'tibialis', 'donkey kick',
           'side plank', 'lying leg raise', 'wall sit', 'hollow body hold', 'arch body hold',
           'thoracic', '90/90', 'dorsiflexion', 'windmill', 'deep squat hold', 'mountain climber',
           'jump squat', 'burpee'):
        return 'beginner'
    return 'intermediate'


def equipment_from_name(name):
    n = name.lower()
    eq = []
    if 'ring' in n:
        eq.append('rings')
    if has(n, 'pull-up', 'chin', 'hanging', 'muscle-up', 'lever', 'skin the cat', 'german hang',
           'windshield', 'bar pullover', 'hang', 'kip', 'toes to bar') and 'ring' not in n:
        eq.append('bar')
    if 'dip' in n and 'ring' not in n:
        eq.append('parallel bars')
    if 'wall' in n or 'handstand' in n:
        eq.append('wall')
    if has(n, 'box', 'step-up', 'step-down', 'depth jump'):
        eq.append('box')
    if 'ab wheel' in n:
        eq.append('ab wheel')
    if has(n, 'bulgarian', 'bench'):
        eq.append('bench')
    if 'flag' in n:
        eq.append('vertical bar')
    return eq or ['floor']


def materials(raw):
    out = []
    for m in json.loads(raw):
        m = m.lower()
        if m == 'parallel bars or rings':
            out += ['parallel bars', 'rings']
        elif m == 'elevated surface':
            out.append('box')
        elif m == 'low bar':
            out.append('bar')
        else:
            out.append(m)
    return out


def main(martjn_path, rafael_path):
    by_key = {}
    order = []
    for line in open(martjn_path, encoding='utf-8'):
        x = json.loads(line)
        name = x['name'].strip()
        variants = []
        for k in ('progression_1', 'progression_2', 'progression_3'):
            v = (x.get(k) or '').strip()
            if v and v not in variants:
                variants.append(v)
        rec = {
            'id': slug(name), 'name': name, 'aliases': [], 'modality': 'calisthenics',
            'category': x['category'], 'muscles': split_tokens(x['primary_muscles'])[0],
            'equipment': merge_equipment(equipment_from_name(name), split_tokens(x['primary_muscles'])[1]), 'family': None,
            'difficulty': difficulty(name), 'measurement': measurement(name, x['category']),
            'description': x['description'].strip(), 'variants': variants,
            'prevId': None, 'nextId': None, 'source': 'martjn',
            'sourceLicense': 'Apache-2.0', 'sourceUrl': MARTJN_URL,
            'links': [{'source': l['source'], 'type': l['type'], 'url': l['url'],
                       'license': l.get('license')} for l in x.get('links', [])],
        }
        by_key[norm(name)] = rec
        order.append(norm(name))

    for x in csv.DictReader(open(rafael_path, encoding='utf-8')):
        raw = x['name'].strip()
        name = expand(raw)
        cats = json.loads(x['categories'])
        cat = RAFAEL_CATEGORY.get(cats[0] if cats else '', None)
        if cat is None:  # "Full Upper Body": muscle-ups pull, crosses are rings skills
            cat = 'skill' if 'cross' in name.lower() else 'pull'
        families = json.loads(x['families'])
        rafael_muscles, rafael_eq, _ = split_tokens(json.loads(x['muscle_groups']))
        key = norm(name)
        if key in by_key:  # merge into the Martjn record
            rec = by_key[key]
            rec['source'] = 'merged'
            rec['sourceLicense'] = 'Apache-2.0 + CC0-1.0'
            rec['sourceUrl'] = MARTJN_URL + ' ; ' + RAFAEL_URL
            rec['muscles'] = sorted(set(rec['muscles']) | set(rafael_muscles))
            rec['equipment'] = merge_equipment(rec['equipment'], materials(x['materials']), rafael_eq) or ['floor']
            rec['family'] = families[0] if families else rec['family']
            if raw != rec['name']:
                rec['aliases'].append(raw)
            continue
        rec = {
            'id': slug(name), 'name': name, 'aliases': [raw] if raw != name else [],
            'modality': 'calisthenics', 'category': cat, 'muscles': rafael_muscles,
            'equipment': merge_equipment(materials(x['materials']), rafael_eq), 'family': families[0] if families else None,
            'difficulty': difficulty(name), 'measurement': measurement(name, cat),
            'description': x['description'].strip(), 'variants': [],
            'prevId': None, 'nextId': None, 'source': 'rafaeljaime',
            'sourceLicense': 'CC0-1.0', 'sourceUrl': RAFAEL_URL, 'links': [],
        }
        by_key[key] = rec
        order.append(key)

    recs = [by_key[k] for k in order]
    ids = {r['id'] for r in recs}
    assert len(ids) == len(recs), 'duplicate ids'
    by_name = {r['name'].lower(): r for r in recs}

    def link(easier, harder):
        a, b = by_name.get(easier.lower()), by_name.get(harder.lower())
        if a and b and a['nextId'] is None and b['prevId'] is None:
            a['nextId'], b['prevId'] = b['id'], a['id']

    # Negatives lead to the full movement
    for r in recs:
        if r['name'].endswith(' Negative'):
            link(r['name'], r['name'][: -len(' Negative')])
    # Lever / flag / skin-the-cat chains: Tuck -> Advanced Tuck -> Straddle -> full
    for stem in ['Front Lever Row', 'Flag', 'Skin the Cat', 'Back Lever', 'Front Lever']:
        steps = [f'Tuck {stem}', f'Advanced Tuck {stem}', f'Straddle {stem}', f'Pike {stem}',
                 'Human Flag' if stem == 'Flag' else stem]
        present = [s for s in steps if s.lower() in by_name]
        for a, b in zip(present, present[1:]):
            link(a, b)
    for a, b in [('Planche Lean', 'Tuck Planche'), ('Tuck Planche', 'Straddle Planche'),
                 ('Straddle Planche', 'Full Planche'), ('Tuck Front Lever', 'Full Front Lever'),
                 ('Tuck Back Lever', 'Full Back Lever')]:
        link(a, b)
    link('Tuck L-Sit', 'One Leg L-Sit')
    link('One Leg L-Sit', 'L-Sit')
    link('Foot-Supported L-Sit', 'Tuck L-Sit')
    link('Tuck L-Sit Dip', 'L-Sit Dip')
    link('Incline Push-Up', 'Push-Up')
    link('Pike Push-Up', 'Decline Pike Push-Up')
    link('Decline Pike Push-Up', 'Wall Handstand Push-Up')
    link('Wall Handstand Push-Up', 'Handstand Push-Up')
    link('Incline Row', 'Row')

    emit_sql(recs)


def q(value):
    if value is None:
        return 'NULL'
    if isinstance(value, (list, dict)):
        value = json.dumps(value, ensure_ascii=False)
    return "'" + str(value).replace("'", "''") + "'"


COLUMNS = [
    ('id', 'id'), ('name', 'name'), ('aliases', 'aliases'), ('modality', 'modality'),
    ('category', 'category'), ('muscles', 'muscles'), ('equipment', 'equipment'),
    ('family', 'family'), ('difficulty', 'difficulty'), ('measurement', 'measurement'),
    ('description', 'description'), ('variants', 'variants'), ('source', 'source'),
    ('source_license', 'sourceLicense'), ('source_url', 'sourceUrl'), ('links', 'links'),
]


def emit_sql(recs):
    out = sys.stdout
    out.write('-- Exercise library seed: Martjn/calisthenics_exercises (Apache-2.0) and\n')
    out.write('-- RafaelJaime/calisthenics_exercises (CC0-1.0) from Hugging Face, merged by name.\n')
    out.write('-- Generated by db/seeds/build_exercises.py; see db/seeds/README.md for attribution.\n')
    out.write(f'-- {len(recs)} exercises. Difficulty / measurement / chains are heuristics.\n\n')
    cols = ', '.join(c for c, _ in COLUMNS)
    for r in recs:
        vals = ', '.join(q(r[k]) for _, k in COLUMNS)
        out.write(f'INSERT INTO exercises ({cols}) VALUES ({vals});\n')
    out.write('\n-- Progression chains (easier -> harder)\n')
    for r in recs:
        if r['prevId'] or r['nextId']:
            out.write(f"UPDATE exercises SET prev_exercise_id = {q(r['prevId'])}, "
                      f"next_exercise_id = {q(r['nextId'])} WHERE id = {q(r['id'])};\n")


if __name__ == '__main__':
    main(*(sys.argv[1:3] or ['martjn.jsonl', 'rafael.csv']))
