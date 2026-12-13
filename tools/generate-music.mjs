// Music beds from ElevenLabs music generation (sounds/music/*.mp3, played by
// src/music.ts). The raw clip is kept in $TEMP/dcl-sfx and re-encoded through
// ffmpeg to 96 kbps with a short fade at each end so the loop turns over quietly.
//
//   node tools/generate-music.mjs            every track not yet in $TEMP/dcl-sfx
//   REGEN=1 node tools/generate-music.mjs sleigh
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

/** name → { prompt, seconds }. */
const TRACKS = {
  // Frostwatch's Sleigh Dash: the run's own track while the event is on.
  sleigh: {
    prompt: 'A fast, joyful instrumental for a sleigh race through a snowy pine forest at night, in a medieval fantasy folk style: sleigh bells and driving hand drums keep a galloping beat, a fiddle and a tin whistle trade a bright festive melody, lute and hurdy-gurdy underneath, a few warm brass swells. Around 150 bpm, energetic from the first bar, no slow intro, no vocals, no choir. It ends on the same groove it began with so it can loop.',
    seconds: 80
  }
}

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(TRACKS)
for (const name of wanted) {
  const track = TRACKS[name]
  if (!track) throw new Error(`unknown track ${name}`)
  const raw = join(RAW, `music-${name}.mp3`)
  if (!existsSync(raw) || process.env.REGEN) {
    const res = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128', {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ prompt: track.prompt, music_length_ms: track.seconds * 1000, force_instrumental: true })
    })
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}: ${(await res.text()).slice(0, 400)}`)
    const audio = Buffer.from(await res.arrayBuffer())
    if (audio.length < 10000) throw new Error(`${name}: empty clip`)
    writeFileSync(raw, audio)
  }
  const out = `sounds/music/${name}.mp3`
  const fade = `afade=t=in:d=0.15,afade=t=out:st=${track.seconds - 1.2}:d=1.2`
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-t', String(track.seconds), '-af', fade, '-codec:a', 'libmp3lame', '-b:a', '96k', out])
  if (r.status !== 0) throw new Error(`ffmpeg encode ${name}: ${r.stderr}`)
  console.log(`wrote ${out}`)
}
