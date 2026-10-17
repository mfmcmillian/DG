// The Rising — Chapter II narration (Gravekeeper voice). Writes
// sounds/gravewatch/rising-intro2-voice.mp3 and rising-outro2-voice.mp3;
// the Chapter I files are left untouched.
//   node tools/generate-rising2-voiceover.mjs [intro|outro]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const HOME = process.env.USERPROFILE ?? ''
const ENV_FILES = [
  join(ROOT, '.env'),
  join(HOME, 'GitHub', 'koa', 'bots', '.env'),
  join(HOME, 'GitHub', 'koa-bots', 'bots', '.env')
]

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

const PARTS = {
  intro: {
    file: 'rising-intro2-voice.mp3',
    text:
      'You knocked... and the barrow answered. ' +
      'The Lychgate closes behind you once more... and this night, the dead come thicker. ' +
      'Above the ward, something that was never dead begins to stir... ' +
      'stone that has watched this door for a thousand years. ' +
      'The Gargoyle wakes. ' +
      'Hold the line, champions of Antrom. Break the stone... and the second chain breaks with it.'
  },
  outro: {
    file: 'rising-outro2-voice.mp3',
    text:
      'Stone cracks... stone falls. ' +
      'The second chain is broken... two remain. ' +
      'Far below, the crowned one stirs in his sleep... and smiles. ' +
      'Rest, champions of Antrom. The dead will knock again.'
  }
}

const wanted = process.argv[2] ? [process.argv[2]] : Object.keys(PARTS)

for (const name of wanted) {
  const part = PARTS[name]
  if (!part) throw new Error(`Unknown part "${name}" (intro|outro)`)
  const response = await fetch(
    'https://api.elevenlabs.io/v1/text-to-speech/2EiwWnXFnvU5JabPnv8n?output_format=mp3_44100_128',
    {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text: part.text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.62,
          similarity_boost: 0.78,
          style: 0.34,
          speed: 0.88,
          use_speaker_boost: true
        }
      })
    }
  )
  if (!response.ok) throw new Error(`ElevenLabs HTTP ${response.status}: ${(await response.text()).slice(0, 240)}`)
  const audio = Buffer.from(await response.arrayBuffer())
  if (audio.length < 1000) throw new Error('ElevenLabs returned an empty clip')
  const out = join(ROOT, 'sounds', 'gravewatch', part.file)
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, audio)
  console.log(`wrote sounds/gravewatch/${part.file} (${(audio.length / 1024).toFixed(1)} KB)`)
}
