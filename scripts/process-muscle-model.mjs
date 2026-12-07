/**
 * One-off muscle-model processing (not wired into package.json on purpose:
 * @gltf-transform/* and meshoptimizer are not project dependencies).
 * Run with `node scripts/process-muscle-model.mjs` after installing those
 * packages ad hoc. Paths come from MUSCLE_MODEL_SRC / MUSCLE_MODEL_OUT,
 * defaulting to a `pw-muscles` folder under the OS temp dir (Windows-safe).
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
import { clearNodeTransform } from '@gltf-transform/functions';
import { dequantize } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const defaultDir = join(tmpdir(), 'pw-muscles');
const SRC = process.env.MUSCLE_MODEL_SRC ?? join(defaultDir, 'ecorche.glb');
const OUT =
  process.env.MUSCLE_MODEL_OUT ?? join(defaultDir, 'muscles-ecorche-v1.glb');

const FACE =
  /frontalis|mentalis|nasalis|risorius|orbicularis|zygomaticus|depressor anguli|depressor labii|levator labii|procerus|corrugator|masseter|temporalis|pterygoid/i;
const DROP_SKELETON = /tooth|cornea|sclera|external ear/i;

const classify = (name) => {
  const n = name.replace(/ \((2)\)$/, '');
  if (FACE.test(n)) return 'drop';
  if (DROP_SKELETON.test(n)) return 'drop';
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
  return null;
};

const boundsOf = (prim) => {
  const pos = prim.getAttribute('POSITION');
  const el = [0, 0, 0];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.getCount(); i++) {
    pos.getElement(i, el);
    for (let k = 0; k < 3; k++) {
      if (el[k] < min[k]) min[k] = el[k];
      if (el[k] > max[k]) max[k] = el[k];
    }
  }
  return { min, max, size: min.map((v, k) => max[k] - v), verts: pos.getCount() };
};

const scalePrimitive = (prim, scale, cx, cz, ty) => {
  const pos = prim.getAttribute('POSITION');
  const el = [0, 0, 0];
  for (let i = 0; i < pos.getCount(); i++) {
    pos.getElement(i, el);
    el[0] = (el[0] - cx) * scale;
    el[1] = (el[1] + ty) * scale;
    el[2] = (el[2] - cz) * scale;
    pos.setElement(i, el);
  }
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
await src.transform(dequantize());
for (const node of src.getRoot().listNodes()) {
  if (node.getMesh()) clearNodeTransform(node);
}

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

const doc = src;
const root = doc.getRoot();
const scene = root.getDefaultScene() || root.listScenes()[0];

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
  const ratio =
    tris > 100000 ? 0.05 : tris > 80000 ? 0.08 : tris > 30000 ? 0.15 : tris > 10000 ? 0.28 : 0.45;
  simplifyPrimitive(joined, {
    simplifier: MeshoptSimplifier,
    ratio,
    error: tris > 100000 ? 0.004 : tris > 80000 ? 0.003 : 0.0015,
  });
  const after = boundsOf(joined);
  console.log(
    'built',
    key,
    'from',
    prims.length,
    'prims',
    Math.round(tris),
    '->',
    Math.round((joined.getIndices()?.getCount() || 0) / 3),
    'tris size',
    after.size.map((v) => Math.round(v)),
  );
  if (after.size.some((v) => v < 1)) {
    throw new Error('degenerate mesh after simplify: ' + key + ' ' + JSON.stringify(after));
  }
  const mesh = doc.createMesh(key).addPrimitive(joined);
  const node = doc
    .createNode(key)
    .setMesh(mesh)
    .setTranslation([0, 0, 0])
    .setScale([1, 1, 1])
    .setExtras({ groupId: key === 'skeleton' || key === 'detail' ? null : key });
  newNodes.push(node);
}

for (const child of scene.listChildren()) {
  scene.removeChild(child);
}
for (const node of newNodes) scene.addChild(node);

// World bounds of the new meshes (already baked).
let gmin = [Infinity, Infinity, Infinity];
let gmax = [-Infinity, -Infinity, -Infinity];
for (const node of newNodes) {
  for (const prim of node.getMesh().listPrimitives()) {
    const b = boundsOf(prim);
    for (let k = 0; k < 3; k++) {
      if (b.min[k] < gmin[k]) gmin[k] = b.min[k];
      if (b.max[k] > gmax[k]) gmax[k] = b.max[k];
    }
  }
}
const targetHeight = 1.7;
const height = gmax[1] - gmin[1];
const scale = targetHeight / height;
const cx = (gmin[0] + gmax[0]) / 2;
const cz = (gmin[2] + gmax[2]) / 2;
const ty = -gmin[1];
console.log('scale to metres', { height, scale, cx, cz, ty });
for (const node of newNodes) {
  for (const prim of node.getMesh().listPrimitives()) {
    scalePrimitive(prim, scale, cx, cz, ty);
  }
}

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
console.log('wrote', OUT, (statSync(OUT).size / 1024).toFixed(1), 'KB');
