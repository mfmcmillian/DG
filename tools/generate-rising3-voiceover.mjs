// The Rising — Chapter III narration (Gravekeeper voice). Writes
// sounds/gravewatch/rising-intro3-voice.mp3 and rising-outro3-voice.mp3;
// the Chapter I and II files are left untouched.
//   node tools/generate-rising3-voiceover.mjs [intro|outro]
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

// Chapter III: the one who knocks sends his priest. Morvane buried this yard;
// tonight the whole yard climbs out behind him. Third chain.
const PARTS = {
  intro: {
    file: 'rising-intro3-voice.mp3',
    text:
      'Three knocks. You know them by now. ' +
      'Two chains lie broken on that floor... and he has stopped sleeping. ' +
      'Tonight he does not come himself. He sends his priest. ' +
      'Morvane. He buried half this yard, and signed for the rest. ' +
      'Every grave he ever filled is climbing out to greet you. ' +
      'Cut him down, champions of Antrom... and leave the crowned one a single chain to hang from.'
  },
  outro: {
    file: 'rising-outro3-voice.mp3',
    text:
      'The priest falls. He buried so many... and no one will bury him. ' +
      'Three chains broken. One remains. ' +
      'He is not counting any more, champions. He is choosing. ' +
      'Next time, the door opens from the inside. ' +
      'Rest while you can. I will not shut the gate again.'
  }
}

const wanted = process.argv[2] ? [process.argv[2]] : ['intro', 'outro']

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
