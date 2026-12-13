// The snowflake the Sleigh Dash strews on the road (Frostwatch's currency, where
// Gravewatch had embers): six arms, each with two side branches, built from
// thin boxes and stood upright so its spin shows it. Flat-shaded, a pale ice
// that glows a little. Output: models/frostwatch/snowflake.glb.
//
//   node tools/build-snowflake.mjs
import { mkdirSync } from 'node:fs'
import { Document, NodeIO } from '@gltf-transform/core'

const RADIUS = 0.4
const THICK = 0.07
const WIDTH = 0.075

const positions = []
const normals = []
const indices = []

/** A box `length` long from (x, y) along `angle` (radians, in the x-y plane), `width` across and THICK deep. */
function bar(x, y, angle, length, width) {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const corner = (along, across, deep) => [x + along * c - across * s, y + along * s + across * c, deep]
  const h = width / 2
  const d = THICK / 2
  // Six faces, four corners each, their own normals (flat shading).
  const faces = [
    [[0, -h, d], [length, -h, d], [length, h, d], [0, h, d], [0, 0, 1]],
    [[0, h, -d], [length, h, -d], [length, -h, -d], [0, -h, -d], [0, 0, -1]],
    [[0, h, d], [length, h, d], [length, h, -d], [0, h, -d], [-s, c, 0]],
    [[0, -h, -d], [length, -h, -d], [length, -h, d], [0, -h, d], [s, -c, 0]],
    [[length, -h, d], [length, -h, -d], [length, h, -d], [length, h, d], [c, s, 0]],
    [[0, -h, -d], [0, -h, d], [0, h, d], [0, h, -d], [-c, -s, 0]]
  ]
  for (const [a, b, e, f, n] of faces) {
    const base = positions.length / 3
    for (const p of [a, b, e, f]) positions.push(...corner(p[0], p[1], p[2]))
    for (let k = 0; k < 4; k++) normals.push(...n)
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
}

for (let arm = 0; arm < 6; arm++) {
  const angle = Math.PI / 2 + (arm * Math.PI) / 3
  bar(0, 0, angle, RADIUS, WIDTH)
  // Two branches two thirds of the way out, leaning forward along the arm.
  const bx = Math.cos(angle) * RADIUS * 0.58
  const by = Math.sin(angle) * RADIUS * 0.58
  bar(bx, by, angle + Math.PI / 3.2, RADIUS * 0.34, WIDTH * 0.8)
  bar(bx, by, angle - Math.PI / 3.2, RADIUS * 0.34, WIDTH * 0.8)
}

const doc = new Document()
const buffer = doc.createBuffer()
const material = doc.createMaterial('ice')
  .setBaseColorFactor([0.86, 0.95, 1, 1])
  .setEmissiveFactor([0.45, 0.72, 1])
  .setMetallicFactor(0)
  .setRoughnessFactor(0.35)
const prim = doc.createPrimitive()
  .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions)).setBuffer(buffer))
  .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(normals)).setBuffer(buffer))
  .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(buffer))
  .setMaterial(material)
const node = doc.createNode('snowflake').setMesh(doc.createMesh('snowflake').addPrimitive(prim))
doc.getRoot().setDefaultScene(doc.createScene('snowflake').addChild(node))

mkdirSync('models/frostwatch', { recursive: true })
await new NodeIO().write('models/frostwatch/snowflake.glb', doc)
console.log(`wrote models/frostwatch/snowflake.glb (${indices.length / 3} triangles)`)
