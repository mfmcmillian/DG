// The game's sound effects and ambience loops from ElevenLabs sound generation,
// replacing the synthesised ones (scripts/build-*-sounds.py). Each clip is
// generated as mp3, then decoded through ffmpeg to the game's format: 22050 Hz
// mono 16-bit wav (combatFx fxSound plays sounds/<name>.wav), or 96 kbps mp3 for
// the Coast's placed voices (src/coastSet.ts). One-shots lose their leading
// silence and get a short tail fade; loops are asked for seamless and left whole.
// Everything is peak-normalised to -0.5 dBFS; the in-game volumes stay in code.
//
//   node tools/generate-sfx.mjs            every sound not yet in $TEMP/dcl-sfx
//   node tools/generate-sfx.mjs roar slam  just these
//   REGEN=1 node tools/generate-sfx.mjs roar   re-roll a clip
//
// Needs ELEVENLABS_API_KEY (env, .env, or the koa bots .env) and ffmpeg on PATH.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const HOME = process.env.USERPROFILE ?? ''
const ENV_FILES = ['.env', join(HOME, 'GitHub', 'koa', 'bots', '.env'), join(HOME, 'GitHub', 'koa-bots', 'bots', '.env')]
function keyFrom(path) {
  try {
    const match = readFileSync(path, 'utf8').match(/^\s*ELEVENLABS_API_KEY\s*=\s*(.+)\s*$/m)
    return match ? match[1].trim().replace(/^['"]|['"]$/g, '') : ''
  } catch {
    return ''
  }
}
const key = process.env.ELEVENLABS_API_KEY || ENV_FILES.map(keyFrom).find(Boolean)
if (!key) throw new Error('No ELEVENLABS_API_KEY found')

const RAW = join(process.env.LOCALAPPDATA ?? process.env.TEMP ?? '.', 'Temp', 'dcl-sfx')
mkdirSync(RAW, { recursive: true })
const RATE = 22050

/** name → { text, seconds, loop?, mp3? }. Seconds is what ElevenLabs is asked for (0.5–22). */
const SFX = {
  // --- combat (src/combatFx.ts fxSound) ---
  swing_light: { text: 'A quick light sword swing whooshing through the air, one fast blade swish, close and dry, no impact, no music.', seconds: 0.8 },
  swing_heavy: { text: 'A heavy two-handed weapon swung hard through the air, one deep slow powerful whoosh, no impact, no music.', seconds: 1.0 },
  hit_light: { text: 'A sword striking a body, one sharp fleshy impact with a brief metal ring, close and dry, no music.', seconds: 0.8 },
  hit_heavy: { text: 'A heavy crushing weapon impact on armour and flesh, one deep punchy thud with a metal clank, close, no music.', seconds: 1.0 },
  block: { text: 'A sword blow blocked by a steel shield, one sharp metallic clang with a short ring, no music.', seconds: 0.8 },
  hurt: { text: 'A male warrior grunting sharply in pain when struck, one short grunt, no words, no music.', seconds: 0.8 },
  dodge: { text: 'A fast tumbling roll across a stone floor, quick cloth and leather rustle with a soft body thump, one roll, no music.', seconds: 0.8 },
  coin: { text: 'A few gold coins dropping and clinking together, one bright short metallic jingle, no music.', seconds: 0.7 },
  heal: { text: 'A soft magical healing shimmer, a warm rising sparkle chime, gentle and short, no music.', seconds: 1.2 },
  slam: { text: 'A giant monster slamming the ground, one massive deep impact thud with stone rubble and a low rumble, no music.', seconds: 1.3 },
  roar: { text: 'A huge monster roaring, one deep guttural beastly roar echoing in a stone hall, no music.', seconds: 1.6 },
  death: { text: 'A body collapsing dead onto a stone floor with a final groan and armour clatter, one fall, no music.', seconds: 1.3 },
  thunk_wood: { text: 'A wooden training dummy struck with a sword, one solid dull wood thunk, no music.', seconds: 0.7 },
  thud_straw: { text: 'A straw-stuffed training dummy struck with a weapon, one soft dull straw thud, no music.', seconds: 0.7 },
  // --- the pit (src/pitFire.ts), the board (src/gravewatchUi.tsx) ---
  fire_flare: { text: 'A forge fire flaring up suddenly, a whoosh of flame bursting upward then crackling, one flare, no music.', seconds: 1.8 },
  reveal: { text: 'A magical reveal: a shimmering rising chime with a glittering sparkle burst resolving into a warm tone, short, no music.', seconds: 2.6 },
  dice: { text: 'Two dice rattling in a leather cup then tumbling onto a wooden table, one throw, no music.', seconds: 1.0 },
  hop: { text: 'A small wooden game piece hopping onto a wooden board, one short light tap, no music.', seconds: 0.5 },
  // --- Bogmaw (src/bogFx.ts, goblins) ---
  gong: { text: 'A large war gong struck once, a deep bronze crash with a long shimmering decay, no music.', seconds: 4.0 },
  explosion: { text: 'A black powder bomb exploding, one sharp fiery blast with debris and a short echo, no music.', seconds: 1.8 },
  thunder: { text: 'A close thunderclap, a sharp crack then a long rolling rumble over a swamp, no rain, no music.', seconds: 3.6 },
  bow: { text: 'A wooden longbow releasing an arrow, one taut string twang with a short whistle, no music.', seconds: 0.8 },
  // --- the Crypt (src/cryptFx.ts, the Lich) ---
  bell: { text: 'A single toll of a large old chapel bell, a deep solemn bronze ring with a long decay in a graveyard at night, no music.', seconds: 5.0 },
  raise_dead: { text: 'Necromancy: a dark wordless choir swell rising while bones rattle and click together as the dead rise, eerie and short, no music.', seconds: 2.6 },
  // --- the Coast (src/coastSet.ts) ---
  gull_cry: { text: 'A single seagull cry, one sharp squawking call outdoors, no music.', seconds: 1.0 },
  // --- loops ---
  crypt_loop: { text: 'Cold wind moving under a hill through a stone crypt, distant water drips, faint stone groans, seamless ambience loop, no music, no voices.', seconds: 15, loop: true },
  rain_loop: { text: 'Steady rain falling on a swamp, water dripping from leaves, seamless loop, no thunder, no music.', seconds: 6, loop: true },
  pit_loop: { text: 'A roaring forge fire burning steadily, deep flame rumble and crackle, seamless loop, no music.', seconds: 4, loop: true },
  fire_loop: { text: 'A small brazier fire crackling and popping gently, seamless loop, no voices, no music.', seconds: 6, loop: true },
  coast_surf: { text: 'Ocean waves rolling onto a rocky shore, foam hissing over stones, steady surf, seamless loop, no gulls, no music.', seconds: 20, loop: true },
  coast_buoy: { text: 'A distant bell buoy ringing slowly as it rocks on the swell, gentle lapping water, seamless loop, no music.', seconds: 20, loop: true, mp3: true },
  coast_cave: { text: 'Water dripping and echoing inside a sea cave, hollow reverb, small waves sloshing deep within, seamless loop, no music.', seconds: 16, loop: true, mp3: true },
  coast_gulls: { text: 'Seagulls calling and wheeling overhead at a harbour, several birds, occasional wingbeats, seamless loop, no music.', seconds: 20, loop: true, mp3: true },
  coast_timbers: { text: 'An old wooden sailing ship\'s timbers creaking and groaning, rope straining, gentle rocking, seamless loop, no music.', seconds: 18, loop: true, mp3: true }
}

async function generate(name, s) {
  const raw = join(RAW, `${name}.mp3`)
  if (existsSync(raw) && !process.env.REGEN) return raw
  const url = 'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128'
  const headers = { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' }
  const body = { text: s.text, duration_seconds: s.seconds, prompt_influence: 0.4 }
  if (s.loop) body.loop = true
  let res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
  if (!res.ok && s.loop) {
    delete body.loop
    res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
  }
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const audio = Buffer.from(await res.arrayBuffer())
  if (audio.length < 1000) throw new Error(`${name}: empty clip`)
  writeFileSync(raw, audio)
  return raw
}

/** Decode to mono float samples at RATE. */
function decode(path) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-'], { maxBuffer: 1 << 28 })
  if (r.status !== 0) throw new Error(`ffmpeg decode ${path}: ${r.stderr}`)
  return new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 4)
}

function shape(samples, loop) {
  let x = samples
  if (!loop) {
    // Leading silence off (keep 5 ms before the first sound), tail fade so the clip never clicks off.
    const gate = 0.01
    let start = 0
    while (start < x.length && Math.abs(x[start]) < gate) start++
    start = Math.max(0, start - Math.round(RATE * 0.005))
    let end = x.length
    while (end > start && Math.abs(x[end - 1]) < 0.002) end--
    end = Math.min(x.length, end + Math.round(RATE * 0.05))
    x = x.slice(start, end)
    const fade = Math.min(x.length, Math.round(RATE * 0.02))
    for (let i = 0; i < fade; i++) x[x.length - 1 - i] *= i / fade
  }
  let peak = 0
  let sq = 0
  for (const v of x) { peak = Math.max(peak, Math.abs(v)); sq += v * v }
  const rms = Math.sqrt(sq / Math.max(1, x.length))
  // One-shots sit at −0.5 dBFS peak. A loop is sparse (a crackle is mostly quiet between pops), so it is
  // brought to −20 dBFS RMS instead and the pops above full scale are rounded off rather than clipped.
  let gain = peak > 0 ? 0.944 / peak : 1
  if (loop && rms > 0) gain = Math.max(gain, 0.1 / rms)
  const pcm = new Int16Array(x.length)
  for (let i = 0; i < x.length; i++) {
    let v = x[i] * gain
    if (Math.abs(v) > 0.8) v = Math.sign(v) * (0.8 + 0.2 * Math.tanh((Math.abs(v) - 0.8) / 0.2))
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)))
  }
  return pcm
}

function wavBytes(pcm) {
  const data = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.length * 2)
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8)
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22)
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34)
  h.write('data', 36); h.writeUInt32LE(data.length, 40)
  return Buffer.concat([h, data])
}

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SFX)
for (const name of wanted) {
  const s = SFX[name]
  if (!s) throw new Error(`unknown sound ${name}`)
  const raw = await generate(name, s)
  const pcm = shape(decode(raw), !!s.loop)
  const wav = wavBytes(pcm)
  if (s.mp3) {
    const tmp = join(RAW, `${name}.wav`)
    writeFileSync(tmp, wav)
    const out = `sounds/${name}.mp3`
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-codec:a', 'libmp3lame', '-b:a', '96k', out])
    if (r.status !== 0) throw new Error(`ffmpeg encode ${name}: ${r.stderr}`)
    console.log(`wrote ${out} (${(pcm.length / RATE).toFixed(2)} s)`)
  } else {
    writeFileSync(`sounds/${name}.wav`, wav)
    console.log(`wrote sounds/${name}.wav (${(pcm.length / RATE).toFixed(2)} s, ${(wav.length / 1024).toFixed(0)} KB)`)
  }
}
