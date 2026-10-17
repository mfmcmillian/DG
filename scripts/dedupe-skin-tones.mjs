// One file per skin-bearing outfit piece instead of four. The per-tone GLBs
// under models/roaming/customization/{armor,male,female}/<tone>/ are identical
// but for the skin material's baseColorFactor, so this keeps one (the warm
// tone), moves each skin primitive onto its own child node named "Skin", and
// writes the node paths to src/skinNodes.json. At runtime
// src/equipmentAvatar.ts retints those nodes with GltfNodeModifiers for the
// hero's tone (src/appearance.ts skinTint). The tone folders are deleted.
//
//   node scripts/dedupe-skin-tones.mjs            # rewrite + delete tone folders
//   node scripts/dedupe-skin-tones.mjs --dry-run  # report only
//
// Idempotent: a file whose skin already sits on a "Skin" node is left alone.

import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')
const DRY = process.argv.includes('--dry-run')
const KEEP_TONE = 'warm'
const TONES = ['light', 'warm', 'tan', 'deep']
const SKIN_MATERIALS = new Set(['CustomizationArmorSkin', 'CustomizationSkin'])
/** Folders holding <tone>/<piece>.glb. */
const GROUPS = ['models/roaming/customization/armor', 'models/roaming/customization/male', 'models/roaming/customization/female']

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const skinNodes = {}
let written = 0, removedBytes = 0

for (const group of GROUPS) {
  const keepDir = path.join(ROOT, group, KEEP_TONE)
  if (!fs.existsSync(keepDir)) { console.log('skip', group, '(no tone folders)'); continue }
  for (const file of fs.readdirSync(keepDir).filter((f) => f.endsWith('.glb')).sort()) {
    const src = path.join(keepDir, file)
    const dst = path.join(ROOT, group, file)
    const rel = `${group}/${file}`
    const doc = await io.read(src)
    const paths = []
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh()
      if (!mesh) continue
      if (node.getName() === 'Skin') { paths.push(nodePath(node)); continue }
      const skinPrims = mesh.listPrimitives().filter((p) => SKIN_MATERIALS.has(p.getMaterial()?.getName() ?? ''))
      if (!skinPrims.length) continue
      if (skinPrims.length === mesh.listPrimitives().length) {
        // The whole mesh is skin (the body core): the node itself is the target.
        paths.push(nodePath(node))
        continue
      }
      const skinMesh = doc.createMesh(`${mesh.getName()}-skin`)
      for (const p of skinPrims) { mesh.removePrimitive(p); skinMesh.addPrimitive(p) }
      const skinNode = doc.createNode('Skin').setMesh(skinMesh).setSkin(node.getSkin())
      node.addChild(skinNode)
      paths.push(nodePath(skinNode))
    }
    if (!paths.length) console.warn('no skin material in', rel)
    skinNodes[rel] = paths
    if (!DRY) await io.write(dst, doc)
    written++
  }
  for (const tone of TONES) {
    const dir = path.join(ROOT, group, tone)
    if (!fs.existsSync(dir)) continue
    for (const f of fs.readdirSync(dir)) removedBytes += fs.statSync(path.join(dir, f)).size
    if (!DRY) fs.rmSync(dir, { recursive: true })
  }
}

if (!DRY) fs.writeFileSync(path.join(ROOT, 'src/skinNodes.json'), JSON.stringify(skinNodes, null, 2) + '\n')
console.log(`${DRY ? '[dry run] ' : ''}${written} pieces, ${(removedBytes / 1048576).toFixed(0)} MB of tone folders removed`)

function nodePath(node) {
  const parts = []
  for (let n = node; n; n = n.getParentNode()) parts.unshift(n.getName())
  return parts.join('/')
}
