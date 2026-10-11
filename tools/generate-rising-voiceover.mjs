import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'sounds', 'gravewatch', 'rising-intro-voice.mp3')
const SHARED_ENV = join(process.env.USERPROFILE ?? '', 'GitHub', 'koa', 'bots', '.env')

function keyFrom(path) {
  try {
    const match = readFileSync(path, 'utf8').match(/^\s*ELEVENLABS_API_KEY\s*=\s*(.+)\s*$/m)
    return match ? match[1].trim().replace(/^['"]|['"]$/g, '') : ''
  } catch {
    return ''
  }
}

const key = process.env.ELEVENLABS_API_KEY || keyFrom(join(ROOT, '.env')) || keyFrom(SHARED_ENV)
if (!key) throw new Error('No ELEVENLABS_API_KEY found')

const text =
  'Beyond the Lychgate... the dead have been waiting. Tonight, its doors close behind you. ' +
  'Stay close. Hold the line. Whatever claws its way from these graves must fall. ' +
  'Only then will the final ward open... and the master of this barrow come to claim you. ' +
  'Stand together, champions of Antrom. When the dead knock... answer with steel.'

const response = await fetch('https://api.elevenlabs.io/v1/text-to-speech/2EiwWnXFnvU5JabPnv8n?output_format=mp3_44100_128', {
  method: 'POST',
  headers: {
    'xi-api-key': key,
    'Content-Type': 'application/json',
    Accept: 'audio/mpeg'
  },
  body: JSON.stringify({
    text,
    model_id: 'eleven_multilingual_v2',
    voice_settings: {
      stability: 0.62,
      similarity_boost: 0.78,
      style: 0.34,
      speed: 0.88,
      use_speaker_boost: true
    }
  })
})

if (!response.ok) throw new Error(`ElevenLabs HTTP ${response.status}: ${(await response.text()).slice(0, 240)}`)
const audio = Buffer.from(await response.arrayBuffer())
if (audio.length < 1000) throw new Error('ElevenLabs returned an empty clip')
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, audio)
console.log(`wrote sounds/gravewatch/rising-intro-voice.mp3 (${(audio.length / 1024).toFixed(1)} KB)`)
