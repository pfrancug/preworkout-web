# Muscle model — licence and attribution

The file `muscles-ecorche-v1.glb` is an adaptation of **Écorché**.

> Écorché (https://github.com/Charleeh/ecorche), CC BY-SA 4.0. Based on BodyParts3D, © The Database Center for Life Science, CC BY 4.0, and Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0.

This adapted file is also licensed under **CC BY-SA 4.0** (full text in `LICENSE-CC-BY-SA-4.0.txt`). If you reuse or change the meshes, share them under CC BY-SA 4.0 too.

## Why this source

The official BodyParts3D 4.0 archive (CC BY 4.0) and the MyoSuite `fullbody_atlas_light.glb` (CC BY 4.0, geometry from BodyParts3D) cover the limbs and many back muscles, but they have no selectable geometry for **latissimus dorsi** or **rectus abdominis**. Those two are essential for a training heatmap. Écorché fills the gaps from Z-Anatomy and is licensed CC BY-SA 4.0. Inner-ear / kidney NC parts from Z-Anatomy are not included.

## Changes in this copy (12.11.2026)

Starting from `ecorche.glb` (quantized source, same content as `ecorche.meshopt.glb`):

1. Face muscles, teeth, eyes and the external ear were dropped.
2. Remaining muscles were merged into 21 named training groups (left and right together) plus a `skeleton` underlay and a non-clickable `detail` mesh for leftover body muscles.
3. Node transforms were baked (the source is quantized and not in metres) so left/right muscles can be joined in world space, then the figure was scaled to 1.7 m with the soles on y = 0.
4. Geometry was welded, simplified (more strongly on large sheets such as the obliques and skeleton) and compressed with meshopt + quantization.
5. Vertex colours were dropped in favour of runtime heatmap materials.

Rebuild: `scripts/process-muscle-model.mjs` (paths in the script point at a local Écorché checkout / download, or `MUSCLE_MODEL_SRC` / `MUSCLE_MODEL_OUT`). Output is about 0.79 MB.

This is not a medical device and must not be used for diagnosis or treatment.
