/**
 * Offline pipeline: merge Écorché meshes into training groups and
 * write a meshopt GLB. SRC / OUT default to a local checkout under
 * /tmp/pw-muscles (or set MUSCLE_MODEL_SRC / MUSCLE_MODEL_OUT).
 * The shipped asset lives at public/models/muscles-ecorche-v1.glb.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  flatten,
  joinPrimitives,
  meshopt,
  prune,
  quantize,
  reorder,
  simplifyPrimitive,
  weld,
  weldPrimitive,
} from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { writeFileSync } from 'node:fs';

const SRC = process.env.MUSCLE_MODEL_SRC ?? '/tmp/pw-muscles/ecorche.glb';
const OUT = process.env.MUSCLE_MODEL_OUT ?? '/tmp/pw-muscles/muscles-ecorche-v1.glb';

const FACE =
  /frontalis|mentalis|nasalis|risorius|orbicularis|zygomaticus|depressor anguli|depressor labii|levator labii|procerus|corrugator|masseter|temporalis|pterygoid/i;
const DROP_SKELETON = /tooth|cornea|sclera|external ear/i;

const classify = (name) => {
  const n = name.replace(/ \((2)\)$/, '');
  if (FACE.test(n)) return 'drop';
  if (DROP_SKELETON.test(n)) return 'drop';

  // Mapped training groups (left/right collapsed later).
  if (/pectoralis major|pectoralis minor/i.test(n)) return 'chest';
  if (/clavicular part of .*deltoid/i.test(n)) return 'deltoids-front';
  if (/acromial part of .*deltoid/i.test(n)) return 'deltoids-side';
  if (/spinal part of .*deltoid/i.test(n)) return 'deltoids-rear';
  if (/infraspinatus|teres minor|supraspinatus|subscapularis/i.test(n)) {
    return 'deltoids-rear';
  }
  if (/biceps brachii|brachialis|coracobrachialis/i.test(n)) return 'biceps';
  if (/triceps brachii|anconeus/i.test(n)) return 'triceps';
  if (
    /brachioradialis|flexor carpi|extensor carpi|extensor digiti|extensor pollicis|extensor indicis|flexor digitorum superficialis|flexor digitorum profundus|flexor pollicis|palmaris longus|pronator|supinator|flexor retinaculum/i.test(
      n,
    ) &&
    !/foot|hallucis|longus of .*foot|digitorum longus|digitorum brevis/i.test(n)
  ) {
    return 'forearm';
  }
  if (/extensor digitorum(?! longus)/i.test(n) && !/foot/i.test(n)) {
    return 'forearm';
  }
  if (/rectus abdominis|linea alba|transversus abdominis/i.test(n)) return 'abs';
  if (/external oblique|internal oblique|serratus anterior/i.test(n)) {
    return 'obliques';
  }
  if (/trapezius/i.test(n)) return 'trapezius';
  if (/latissimus|rhomboid|teres major|levator scapulae/i.test(n)) {
    return 'upper-back';
  }
  if (
    /iliocostalis|longissimus|spinalis|quadratus lumborum|multifidus|thoracolumbar fascia/i.test(
      n,
    )
  ) {
    return 'lower-back';
  }
  if (/gluteus|piriformis/i.test(n)) return 'gluteal';
  if (/psoas|iliacus/i.test(n)) return 'hip-flexors';
  if (/rectus femoris|vastus|sartorius/i.test(n)) return 'quadriceps';
  if (/biceps femoris|semitendinosus|semimembranosus/i.test(n)) return 'hamstring';
  if (/adductor|gracilis|pectineus/i.test(n) && !/hallucis|pollicis/i.test(n)) {
    return 'adductors';
  }
  if (/tensor fasciae latae|iliotibial/i.test(n)) return 'abductors';
  if (/gastrocnemius|soleus|calcaneal tendon|plantaris|fibularis/i.test(n)) {
    return 'calves';
  }
  if (
    /tibialis anterior|extensor digitorum longus|extensor hallucis longus/i.test(
      n,
    )
  ) {
    return 'tibialis';
  }
  if (/sternocleidomastoid|splenius|scalenus/i.test(n)) return 'neck';

  return null; // decide skeleton vs detail vs drop later via layer
};

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });

const src = await io.read(SRC);
const counts = {};
const buckets = new Map();

const push = (key, prim) => {
  if (!buckets.has(key)) buckets.set(key, []);
  buckets.get(key).push(prim);
  counts[key] = (counts[key] || 0) + 1;
};

for (const node of src.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const name = node.getName();
  const extras = node.getExtras() || {};
  const layer = extras.layer || '';
  let key = classify(name);
  if (!key) {
    if (layer === 'skeleton') key = 'skeleton';
    else if (layer === 'superficial muscles' || layer === 'deep muscles') {
      key = 'detail';
    } else {
      key = 'drop';
    }
  }
  if (key === 'drop') continue;
  for (const prim of mesh.listPrimitives()) {
    push(key, prim);
  }
}

console.log('buckets', Object.fromEntries(Object.entries(counts).sort()));

// Build a fresh document so we do not keep unused skins / morphs / extras.
const doc = src; // mutate in place, then prune — safer for accessor reuse
const root = doc.getRoot();
const scene = root.getDefaultScene() || root.listScenes()[0];

// Materials
const muscleMat = doc
  .createMaterial('muscle')
  .setBaseColorFactor([0.604, 0.227, 0.196, 1])
  .setMetallicFactor(0)
  .setRoughnessFactor(0.55)
  .setDoubleSided(false);
const boneMat = doc
  .createMaterial('skeleton')
  .setBaseColorFactor([0.851, 0.816, 0.765, 1])
  .setMetallicFactor(0)
  .setRoughnessFactor(0.7);
const detailMat = doc
  .createMaterial('detail')
  .setBaseColorFactor([0.478, 0.251, 0.220, 1])
  .setMetallicFactor(0)
  .setRoughnessFactor(0.55);

const matFor = (key) =>
  key === 'skeleton' ? boneMat : key === 'detail' ? detailMat : muscleMat;

const newNodes = [];
for (const [key, prims] of [...buckets.entries()].sort()) {
  const copies = prims.map((p) => {
    const c = p.clone();
    c.setMaterial(matFor(key));
    if (c.getAttribute('COLOR_0')) c.setAttribute('COLOR_0', null);
    if (c.getAttribute('TEXCOORD_0')) c.setAttribute('TEXCOORD_0', null);
    return c;
  });
  const joined = copies.length === 1 ? copies[0] : joinPrimitives(copies);
  weldPrimitive(joined);
  const idx = joined.getIndices();
  const tris = idx ? idx.getCount() / 3 : 0;
  const ratio = tris > 100000 ? 0.05 : tris > 80000 ? 0.08 : tris > 30000 ? 0.15 : tris > 10000 ? 0.28 : 0.45;
  simplifyPrimitive(joined, {
    simplifier: MeshoptSimplifier,
    ratio,
    error: tris > 100000 ? 0.004 : tris > 80000 ? 0.003 : 0.0015,
  });
  console.log('  simplified', key, 'from', Math.round(tris), 'tris ratio', ratio, '->', Math.round((joined.getIndices()?.getCount() || 0) / 3));
  const mesh = doc.createMesh(key).addPrimitive(joined);
  const node = doc
    .createNode(key)
    .setMesh(mesh)
    .setExtras({ groupId: key === 'skeleton' || key === 'detail' ? null : key });
  newNodes.push(node);
  console.log('built', key, 'from', prims.length, 'prims');
}

// Replace scene children with only our nodes.
for (const child of scene.listChildren()) {
  scene.removeChild(child);
}
for (const node of newNodes) scene.addChild(node);

await doc.transform(
  flatten(),
  dedup(),
  weld({ overwrite: true }),
  prune(),
  reorder({ encoder: MeshoptEncoder }),
  quantize({ quantizePosition: 14, quantizeNormal: 8 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  prune(),
);

await io.write(OUT, doc);
const { statSync } = await import('node:fs');
const bytes = statSync(OUT).size;
console.log('wrote', OUT, (bytes / 1024 / 1024).toFixed(2), 'MB');
writeFileSync(
  '/tmp/pw-muscles/process-log.json',
  JSON.stringify({ bytes, counts, groups: [...buckets.keys()].sort() }, null, 2),
);
