// The Long Night's spoken lines from ElevenLabs text to speech: the narrator
// over each chapter's opening shot and Krampus at its close. The words are
// read out of src/shared/longNight.ts (each chapter's `narration` and
// `krampus`), so there is one place to change them. Each clip is generated
// once as mp3, then shaped through ffmpeg (Krampus is dropped in pitch and
// given a hall's echo) to 64 kbps mono: sounds/voice/night_open_<n>.mp3 and
// sounds/voice/krampus_<n>.mp3, and sounds/voice/night_end.mp3 for the last
// word of the story, played by src/longNight.ts.
//
//   node tools/generate-voice.mjs              every line not yet in the cache
//   node tools/generate-voice.mjs krampus_2    just these
//   REGEN=1 node tools/generate-voice.mjs krampus_2   re-roll a line
//
// Needs ELEVENLABS_API_KEY (env, .env, or the koa bots .env) and ffmpeg on PATH.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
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

const RAW = join(process.env.LOCALAPPDATA ?? process.env.TEMP ?? '.', 'Temp', 'dcl-voice')
mkdirSync(RAW, { recursive: true })
mkdirSync('sounds/voice', { recursive: true })

/** Who speaks: the voices tried by name in this order, how they are asked to read, and what ffmpeg does to them after. */
const CAST = {
  narrator: {
    names: ['George', 'Brian', 'Daniel', 'Bill'],
    settings: { stability: 0.55, similarity_boost: 0.8, style: 0.3, use_speaker_boost: true },
    filter: 'highpass=f=70,loudnorm=I=-16:TP=-1.5'
  },
  krampus: {
    names: ['Callum', 'Clyde', 'Bill', 'Brian'],
    settings: { stability: 0.35, similarity_boost: 0.85, style: 0.7, use_speaker_boost: true },
    filter: 'asetrate=44100*0.8,aresample=44100,atempo=1.14,aecho=0.8:0.75:55:0.28,bass=g=5,loudnorm=I=-15:TP=-1.5'
  }
}

/** The lines, out of the chapters' own data. */
const source = readFileSync('src/shared/longNight.ts', 'utf8')
const quoted = (field) => [...source.matchAll(new RegExp(`\\b${field}: '((?:[^'\\\\]|\\\\.)*)'`, 'g'))].map((m) => m[1].replace(/\\'/g, "'"))
const LINES = {}
quoted('narration').forEach((text, i) => { LINES[`night_open_${i + 1}`] = { who: 'narrator', text } })
// (The last chapter has no line for Krampus, who is its boss: the narrator closes the story instead.)
quoted('krampus').forEach((text, i) => { if (text) LINES[`krampus_${i + 1}`] = { who: 'krampus', text } })
quoted('ending').forEach((text) => { LINES.night_end = { who: 'narrator', text } })

const headers = { 'xi-api-key': key, 'Content-Type': 'application/json' }
let voices
async function voiceFor(who) {
  if (!voices) {
    const res = await fetch('https://api.elevenlabs.io/v1/voices', { headers })
    if (!res.ok) throw new Error(`voices: HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
    voices = (await res.json()).voices ?? []
  }
  for (const name of CAST[who].names) {
    const found = voices.find((v) => v.name.split(/[\s-]/)[0].toLowerCase() === name.toLowerCase())
    if (found) return found
  }
  throw new Error(`no voice for ${who}: wanted one of ${CAST[who].names.join(', ')}; the account has ${voices.map((v) => v.name).join(', ')}`)
}

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(LINES)
for (const name of wanted) {
  const line = LINES[name]
  if (!line) throw new Error(`unknown line ${name}`)
  const raw = join(RAW, `${name}.mp3`)
  if (!existsSync(raw) || process.env.REGEN) {
    const voice = await voiceFor(line.who)
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice.voice_id}?output_format=mp3_44100_128`, {
      method: 'POST', headers: { ...headers, Accept: 'audio/mpeg' },
      body: JSON.stringify({ text: line.text, model_id: 'eleven_multilingual_v2', voice_settings: CAST[line.who].settings })
    })
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`)
    const audio = Buffer.from(await res.arrayBuffer())
    if (audio.length < 1000) throw new Error(`${name}: empty clip`)
    writeFileSync(raw, audio)
    console.log(`${name}: ${voice.name}, ${line.text.length} characters`)
  }
  const out = `sounds/voice/${name}.mp3`
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-af', CAST[line.who].filter, '-ac', '1', '-ar', '44100', '-codec:a', 'libmp3lame', '-b:a', '64k', out])
  if (r.status !== 0) throw new Error(`ffmpeg ${name}: ${r.stderr}`)
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out])
  console.log(`wrote ${out} (${Number(String(probe.stdout).trim()).toFixed(1)} s, ${(statSync(out).size / 1024).toFixed(0)} KB)`)
}
