// Sizes the raw Meshy models (tools/generate-meshy.mjs, in $TEMP/dcl-meshy) into
// the game: each is stood on the ground at the origin, turned to face +z (the
// way the Sleigh Dash runs), scaled to the size its place in the scene needs,
// and its 2K texture brought down to what a thing seen from fifteen metres
// needs. Output: models/frostwatch/<name>.glb.
//
//   node tools/fit-meshy.mjs            all of them
//   node tools/fit-meshy.mjs sleigh     just this one
//   node tools/fit-meshy.mjs --info     print the raw models' boxes and stop
//
// Needs python with Pillow on PATH (the texture resize).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'

const RAW = join(process.env.LOCALAPPDATA ?? process.env.TEMP ?? '.', 'Temp', 'dcl-meshy')
const OUT = 'models/frostwatch'
mkdirSync(OUT, { recursive: true })

/**
 * name → how it is fitted. `yaw` (degrees about y) turns the raw model so its
 * front faces +z; then exactly one of `height`, `width` (x) or `length` (z) sets
 * the scale, in metres. `texture` is the side of the base colour map in pixels.
 */
const FIT = {
  sleigh: { yaw: -90, length: 2.5, texture: 256 },
  reindeer: { yaw: 0, length: 2.0, texture: 256 },
  snowman: { yaw: 0, height: 1.8, texture: 256 },
  nutcracker: { yaw: 0, height: 2.4, texture: 256 },
  gifts: { yaw: 0, height: 1.8, texture: 256 },
  pine: { yaw: 0, height: 6, texture: 256 },
  yule_tree: { yaw: 0, height: 11, texture: 512 },
  // The Gravecaller's skills (src/graveFx.ts): one metre tall, scaled where they are placed; `glow` lights them with their own paint.
  bone_spikes: { yaw: 0, height: 1, texture: 256, out: 'models/fx/grave', glow: 0.55 },
  soul_skull: { yaw: 0, height: 1, texture: 256, out: 'models/fx/grave', glow: 1 },
  tombstone: { yaw: 0, height: 1, texture: 256, out: 'models/fx/grave', glow: 0.45 },
  // The other four classes' skills (src/classFx.ts), fitted the same way.
  aegis_shield: { yaw: 0, height: 1, texture: 256, out: 'models/fx/class', glow: 0.4 },
  war_banner: { yaw: 0, height: 1, texture: 256, out: 'models/fx/class', glow: 0.4 },
  rock_shards: { yaw: 0, height: 1, texture: 256, out: 'models/fx/class', glow: 0.6 },
  wolf_spirit: { yaw: 0, height: 1, texture: 256, out: 'models/fx/class', glow: 1 },
  crystal_cluster: { yaw: 0, height: 1, texture: 256, out: 'models/fx/class', glow: 0.9 }
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)

/** A node's local matrix as column-major 16 numbers. */
function localMatrix(node) {
  const [x, y, z, w] = node.getRotation()
  const [sx, sy, sz] = node.getScale()
  const [tx, ty, tz] = node.getTranslation()
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1
  ]
}

function multiply(a, b) {
  const out = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return out
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

/** The scene's box in world space, and its triangle count. */
function measure(scene) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  let triangles = 0
  const visit = (node, parent) => {
    const m = multiply(parent, localMatrix(node))
    const mesh = node.getMesh()
    if (mesh) {
      for (const prim of mesh.listPrimitives()) {
        const position = prim.getAttribute('POSITION')
        const indices = prim.getIndices()
        triangles += (indices ? indices.getCount() : position.getCount()) / 3
        const p = [0, 0, 0]
        for (let i = 0; i < position.getCount(); i++) {
          position.getElement(i, p)
          for (let a = 0; a < 3; a++) {
            const v = m[a] * p[0] + m[4 + a] * p[1] + m[8 + a] * p[2] + m[12 + a]
            if (v < min[a]) min[a] = v
            if (v > max[a]) max[a] = v
          }
        }
      }
    }
    for (const child of node.listChildren()) visit(child, m)
  }
  for (const node of scene.listChildren()) visit(node, IDENTITY)
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]], triangles }
}

function resizeTexture(texture, side) {
  const image = texture.getImage()
  if (!image) return
  const src = join(RAW, '_texture_in')
  const dst = join(RAW, '_texture_out.jpg')
  writeFileSync(src, image)
  const code = `from PIL import Image; im = Image.open(r'${src}').convert('RGB'); im = im.resize((${side}, ${side}), Image.Resampling.LANCZOS); im.save(r'${dst}', 'JPEG', quality=88, optimize=True)`
  const r = spawnSync('python', ['-c', code])
  if (r.status !== 0) throw new Error(`texture resize: ${r.stderr}`)
  texture.setImage(readFileSync(dst)).setMimeType('image/jpeg')
}

const args = process.argv.slice(2)
const info = args.includes('--info')
const wanted = args.filter((a) => !a.startsWith('--'))
for (const name of wanted.length ? wanted : Object.keys(FIT)) {
  const fit = FIT[name]
  if (!fit) throw new Error(`unknown model ${name}`)
  const raw = join(RAW, `${name}.glb`)
  if (!existsSync(raw)) { console.log(`${name}: no raw model, run tools/generate-meshy.mjs`); continue }
  const doc = await io.read(raw)
  const root = doc.getRoot()
  const scene = root.getDefaultScene() ?? root.listScenes()[0]
  const before = measure(scene)
  if (info) {
    const textures = root.listTextures().map((t) => `${t.getMimeType()} ${t.getSize()?.join('x')}`).join(', ')
    console.log(`${name}: ${before.size.map((v) => v.toFixed(2)).join(' x ')} m, ${before.triangles} tris, ${textures}`)
    continue
  }
  // Turn first, so the box that sets the scale is the turned one.
  const turn = doc.createNode(`${name}_turn`).setRotation([0, Math.sin((fit.yaw * Math.PI) / 360), 0, Math.cos((fit.yaw * Math.PI) / 360)])
  for (const child of scene.listChildren()) turn.addChild(child)
  scene.addChild(turn)
  const turned = measure(scene)
  const scale = fit.height ? fit.height / turned.size[1] : fit.width ? fit.width / turned.size[0] : fit.length / turned.size[2]
  const centre = [(turned.min[0] + turned.max[0]) / 2, turned.min[1], (turned.min[2] + turned.max[2]) / 2]
  const fitted = doc.createNode(name).setScale([scale, scale, scale]).setTranslation([-centre[0] * scale, -centre[1] * scale, -centre[2] * scale])
  fitted.addChild(turn)
  scene.addChild(fitted)
  // Matte, unlit-looking paint: Meshy's default gloss reads as plastic under the moon.
  for (const material of root.listMaterials()) material.setMetallicFactor(0).setRoughnessFactor(0.9)
  for (const texture of root.listTextures()) resizeTexture(texture, fit.texture)
  if (fit.glow) for (const material of root.listMaterials()) material.setEmissiveTexture(material.getBaseColorTexture()).setEmissiveFactor([fit.glow, fit.glow, fit.glow])
  mkdirSync(fit.out ?? OUT, { recursive: true })
  const out = join(fit.out ?? OUT, `${name}.glb`)
  await io.write(out, doc)
  const after = measure(scene)
  console.log(`${name}: ${after.size.map((v) => v.toFixed(2)).join(' x ')} m, ${after.triangles} tris, ${(readFileSync(out).length / 1024).toFixed(0)} KB`)
}
