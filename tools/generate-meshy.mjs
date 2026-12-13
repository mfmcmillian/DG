// 3D models from Meshy text-to-3D, for the pieces no kit has (Frostwatch's
// Sleigh Dash: the sleigh, its reindeer, what stands in the road and beside it).
// Each model is a low-poly Smart Topology preview, then a refine for its
// texture; the raw GLB and its thumbnail land in $TEMP/dcl-meshy, and
// tools/fit-meshy.mjs sizes them into models/. A finished model is not asked
// for twice; the task ids are kept beside the files so a stopped run resumes.
//
//   node tools/generate-meshy.mjs              every model not yet in $TEMP/dcl-meshy
//   node tools/generate-meshy.mjs sleigh pine  just these
//   REGEN=1 node tools/generate-meshy.mjs pine re-roll one
//
// Needs MESHY_API_KEY (env, .env, or the koa bots .env).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const HOME = process.env.USERPROFILE ?? ''
const ENV_FILES = ['.env', join(HOME, 'GitHub', 'koa', 'bots', '.env'), join(HOME, 'GitHub', 'koa-bots', 'bots', '.env')]
function keyFrom(path) {
  try {
    const match = readFileSync(path, 'utf8').match(/^\s*MESHY_API_KEY\s*=\s*(.+)\s*$/m)
    return match ? match[1].trim().replace(/^['"]|['"]$/g, '') : ''
  } catch {
    return ''
  }
}
const key = process.env.MESHY_API_KEY || ENV_FILES.map(keyFrom).find(Boolean)
if (!key) throw new Error('No MESHY_API_KEY found')

export const RAW = join(process.env.LOCALAPPDATA ?? process.env.TEMP ?? '.', 'Temp', 'dcl-meshy')
mkdirSync(RAW, { recursive: true })
const API = 'https://api.meshy.ai/openapi/v2/text-to-3d'
const STYLE = 'Stylized hand-painted fantasy game asset, clean simple shapes, a single object on its own, no ground, no base plate.'

/** name → { prompt, faces, texture? }. */
const MODELS = {
  sleigh: {
    prompt: `An empty one-horse open Christmas sleigh with nobody in it and no animals: a curved wooden body painted deep red with gold scrollwork trim, a flat open floor to stand on, a low bench at the back, two long dark iron runners curling up at the front. ${STYLE}`,
    faces: 5000
  },
  reindeer: {
    prompt: `A reindeer running at a gallop with all four legs stretched out, brown fur, cream chest and tail, large branching antlers, a red leather harness with small gold jingle bells round its neck. ${STYLE}`,
    faces: 5000
  },
  snowman: {
    prompt: `A snowman made of three stacked snowballs, tall and narrow, coal eyes and a coal smile, a carrot nose, a red knitted scarf, a black top hat, two short twig arms held close to its body. ${STYLE}`,
    faces: 2500
  },
  nutcracker: {
    prompt: `A wooden Christmas nutcracker soldier toy standing stiffly to attention, arms straight at its sides, a red coat with gold buttons and epaulettes, white trousers, black boots, a tall black hat with gold trim, a white beard and a big toothy jaw, glossy painted wood. ${STYLE}`,
    faces: 5000
  },
  gifts: {
    prompt: `A long narrow heap of big wrapped Christmas presents stacked two high in a row, boxes in red, green, white and gold paper tied with ribbons and bows, a dusting of snow on top. ${STYLE}`,
    faces: 3000
  },
  pine: {
    prompt: `A single snow-covered pine tree, a tall cone of layered dark green boughs each weighed down with thick white snow, a short brown trunk. ${STYLE}`,
    faces: 1500
  },
  yule_tree: {
    prompt: `A tall decorated Christmas tree, a big glowing gold star on top, red and gold baubles, strings of warm yellow lights, red ribbon garlands, snow on the green boughs, a few wrapped presents round its foot. ${STYLE}`,
    faces: 6000
  },
  // --- the Gravecaller's skills (src/graveFx.ts) ---
  bone_spikes: {
    prompt: `A tight cluster of seven sharp curved bone spikes bursting straight up out of the ground like a giant ribcage of fangs, the tallest in the middle, aged ivory-white bone with dark cracked roots and faint teal light glowing in the cracks. ${STYLE}`,
    faces: 1500
  },
  soul_skull: {
    prompt: `A single human skull with no body, jaw wide open in a scream, deep hollow eye sockets glowing bright teal, cracked ancient ivory bone with teal ghost light inside the mouth. ${STYLE}`,
    faces: 1500
  },
  tombstone: {
    prompt: `A massive tall weathered gravestone, a thick rounded-top slab of cracked dark grey granite with a carved skull at its head and rows of carved runes glowing teal down its face, chipped edges, patches of moss. ${STYLE}`,
    faces: 1500
  },
  // --- the other classes' skills (src/classFx.ts) ---
  aegis_shield: {
    prompt: `A single knight's heater shield standing upright, polished gold and steel, a roaring lion head crest embossed in the centre on a deep blue enamel field, a thick riveted gold rim, a soft golden glow along its edges. ${STYLE}`,
    faces: 1200
  },
  war_banner: {
    prompt: `A tall war banner standing upright: a dark wooden pole with a gold spear tip, a crossbar at the top, a long crimson cloth flag hanging down from it with a gold lion emblem and gold fringe, tattered lower edge. ${STYLE}`,
    faces: 1500
  },
  rock_shards: {
    prompt: `A cluster of seven jagged angular rock shards bursting up out of the ground like an eruption, dark grey basalt with bright glowing orange molten cracks, the tallest shard in the middle, the outer ones leaning outward. ${STYLE}`,
    faces: 1500
  },
  wolf_spirit: {
    prompt: `A ghostly spirit wolf sitting and howling with its head raised straight up to the sky, its whole body made of pale green-white ethereal light with wisps of mist for fur, bright glowing eyes. ${STYLE}`,
    faces: 2500
  },
  crystal_cluster: {
    prompt: `A cluster of seven tall sharp hexagonal crystals growing upward from one point, bright violet-purple amethyst with pale glowing tips, the tallest in the middle, the outer ones leaning outward. ${STYLE}`,
    faces: 1200
  }
}

const statePath = join(RAW, 'tasks.json')
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {}
const save = () => writeFileSync(statePath, JSON.stringify(state, null, 2))
const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }

async function post(body) {
  const res = await fetch(API, { method: 'POST', headers, body: JSON.stringify(body) })
  const text = await res.text()
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 400)}`)
  return JSON.parse(text).result
}

async function wait(name, stage, id) {
  let last = -1
  for (;;) {
    const res = await fetch(`${API}/${id}`, { headers })
    if (!res.ok) throw new Error(`${name} ${stage}: HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`)
    const task = await res.json()
    if (task.status === 'SUCCEEDED') return task
    if (task.status === 'FAILED' || task.status === 'CANCELED') throw new Error(`${name} ${stage}: ${task.status} ${JSON.stringify(task.task_error ?? {})}`)
    const step = Math.floor((task.progress ?? 0) / 25)
    if (step !== last) { last = step; console.log(`${name} ${stage}: ${task.status} ${task.progress ?? 0}%`) }
    await new Promise((r) => setTimeout(r, 6000))
  }
}

async function download(url, path) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`download ${path}: HTTP ${res.status}`)
  writeFileSync(path, Buffer.from(await res.arrayBuffer()))
}

async function generate(name) {
  const m = MODELS[name]
  const out = join(RAW, `${name}.glb`)
  if (process.env.REGEN) delete state[name]
  else if (existsSync(out)) return console.log(`${name}: have ${out}`)
  const s = (state[name] ??= {})
  if (!s.preview) {
    s.preview = await post({ mode: 'preview', prompt: m.prompt, model_type: 'smart-topology', ai_model: 'meshy-t2.5', target_polycount: m.faces, target_formats: ['glb'] })
    save()
  }
  await wait(name, 'preview', s.preview)
  if (!s.refine) {
    s.refine = await post({ mode: 'refine', preview_task_id: s.preview, enable_pbr: false, target_formats: ['glb'], ...(m.texture ? { texture_prompt: m.texture } : {}) })
    save()
  }
  const task = await wait(name, 'refine', s.refine)
  await download(task.model_urls.glb, out)
  if (task.thumbnail_url) await download(task.thumbnail_url, join(RAW, `${name}.png`))
  console.log(`${name}: wrote ${out}`)
}

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(MODELS)
for (const name of wanted) if (!MODELS[name]) throw new Error(`unknown model ${name}`)
const results = await Promise.allSettled(wanted.map(generate))
results.forEach((r, i) => { if (r.status === 'rejected') console.error(`${wanted[i]}: ${r.reason?.message ?? r.reason}`) })
if (results.some((r) => r.status === 'rejected')) process.exitCode = 1
