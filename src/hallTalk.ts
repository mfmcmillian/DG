// Talking to the hall's folk. Stand near one and the hold-to-talk prompt
// (src/hallPrompt.ts) offers a word; each has a few lines that teach one part
// of the game (the smith on armor, the guards on parties, the squire on the
// yard, the ranger on skills and levels, the witch on stamina), with a first line that changes for who is asking and how often they
// have asked. Most of them also do something: the last line carries a button
// that opens the wardrobe, the lobby, or points the way. Local only: the
// conversation is between the player and their own client.

import { engine, InputAction, inputSystem, PointerEventType, Transform } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { cinematicPlaying, playTalkShot } from './cinematics'
import { getDungeonState } from './dungeon'
import { floorLift } from './dungeon/config'
import { isMobile } from '@dcl/sdk/platform'
import { getPlayerCharacterState } from './playerCharacter'
import { consumeWorldPointer } from './combatControls'
import { attendHallFolk, FolkView, hallFolkNear } from './hallFolk'
import { showGuide } from './hallGuide'
import { questPrompt, questRunActive, questTalk } from './longNight'
import { openInventory, setInventoryFilter } from './inventory'
import { heroClassOf } from './heroClasses'
import { localXp } from './heroXp'
import { getLobbyState, myParty, myPhase, openLobby } from './party'
import { HUB } from './partyLookup'
import { MAX_LEVEL } from './shared/progression'
import { skillsFor } from './shared/skills'
import { MAX_PARTY } from './shared/levels'
import { t } from './i18n'

/** What a character can do for the hero, offered on their last line. */
export type TalkAction = { label: string; run: () => void }

/** `action` waits for the last line; `offer` is their trade, on every line, so nobody sits through the talk to get to it. */
export type TalkOpen = {
  title: string; lines: string[]; index: number; action?: TalkAction; offer?: TalkAction
  /** Played as a scene (src/cinematics.ts playTalkShot): no buttons, and turning the last page is the action. */
  scene?: boolean
}

export type TalkState = {
  /** Who is near enough to talk to, when nobody is being talked to. */
  near: FolkView | undefined
  /** The conversation open right now. */
  open: TalkOpen | undefined
}

/** How close a hero stands to be offered a word, and how far they walk before it ends. */
const TALK_REACH = 2.8
const WALK_AWAY = 4.5

const state: TalkState = { near: undefined, open: undefined }
/** How many times each title has been spoken to this session; the opening line changes. */
const visits = new Map<string, number>()
let talkingTo: FolkView | undefined

export function getTalkState(): Readonly<TalkState> {
  return state
}

export function openTalk() {
  const who = state.near
  // A captive of the Long Night stays caged while their guards stand.
  if (!who || state.open || questPrompt(who.title)?.locked) return
  const n = visits.get(who.title) ?? 0
  visits.set(who.title, n + 1)
  talkingTo = who
  // In a chapter of the Long Night its characters tell the story (src/longNight.ts); in the hall the folk say their own.
  const quest = questTalk(who.title, closeTalk)
  state.open = quest ?? { title: who.title, lines: linesFor(who.title, n), index: 0, action: actionFor(who.title), offer: offerFor(who.title) }
  const p = Transform.getOrNull(engine.PlayerEntity)?.position
  if (quest && p) {
    const y = floorLift(getDungeonState().style)
    playTalkShot(Vector3.create(who.x, y, who.z), Vector3.create(p.x, y, p.z), () => state.open === quest)
  }
  attendHallFolk(who.key)
}

export function nextLine() {
  const open = state.open
  if (!open) return
  if (open.index + 1 < open.lines.length) open.index++
  else if (open.scene && open.action) open.action.run()
  else closeTalk()
}

export function closeTalk() {
  if (!state.open) return
  consumeWorldPointer()
  state.open = undefined
  talkingTo = undefined
  attendHallFolk(undefined)
}

function update() {
  // In a dungeon a click on the talk panel must not also send the hero walking to the floor behind it.
  if (state.open) consumeWorldPointer()
  // A scene has no buttons: a click or a tap turns the page, as E does (src/hallPrompt.ts).
  if (state.open?.scene && cinematicPlaying() && inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN)) nextLine()
  // The hall, or a chapter of the Long Night, whose characters stand in the dungeon itself.
  const inHall = (questRunActive() || (myPhase() === HUB && !getLobbyState().open)) && getPlayerCharacterState().visible
  const p = inHall ? Transform.getOrNull(engine.PlayerEntity)?.position : undefined
  if (!p) {
    state.near = undefined
    if (state.open) closeTalk()
    return
  }
  if (state.open && talkingTo) {
    const dx = talkingTo.x - p.x
    const dz = talkingTo.z - p.z
    if (dx * dx + dz * dz > WALK_AWAY * WALK_AWAY) closeTalk()
    state.near = undefined
    return
  }
  state.near = hallFolkNear(p.x, p.z, TALK_REACH)
}

export function initializeHallTalk() {
  engine.addSystem(update)
}

// --- what they do --------------------------------------------------------------------------

/** The button on a character's last line: their purpose in the hall, in one press. */
function actionFor(title: string): TalkAction | undefined {
  switch (title) {
    case 'Quartermaster':
      return { label: t('Open the wardrobe'), run: () => { closeTalk(); openInventory() } }
    case 'Sellsword':
      return { label: t('Show me the weapons'), run: () => { closeTalk(); if (openInventory()) setInventoryFilter('weapon') } }
    case 'Hall Guard':
      return { label: t('Take me to the fortresses'), run: () => { closeTalk(); openLobby() } }
    case 'Squire':
      return { label: t('Show me the yard'), run: () => { closeTalk(); showGuide('yard') } }
    default:
      return undefined
  }
}

/** Their trade, on every line: the Quartermaster buys the bag's extras. */
function offerFor(title: string): TalkAction | undefined {
  switch (title) {
    case 'Quartermaster':
      return { label: t('Sell my extras'), run: () => { closeTalk(); openInventory() } }
    default:
      return undefined
  }
}

// --- what they say -----------------------------------------------------------------------

/** The hero as the folk see them: class, level, and where the skills stand. */
function hero() {
  const cid = getPlayerCharacterState().characterId
  const cls = heroClassOf(cid)
  const level = localXp().level
  const skills = skillsFor(cls.id)
  const next = skills.find((s) => s.level > level)
  return { cls, level, skills, next }
}

function linesFor(title: string, visit: number): string[] {
  const h = hero()
  const party = myParty()
  const cls = t(h.cls.label)
  switch (title) {
    case 'Quartermaster':
      return [
        visit === 0
          ? t('Hm. A {cls}. Your kit will want work before the deeper fortresses.', { cls })
          : t('Back again? Turn round, let me see what the fortresses left on you.'),
        t('Armor here is earned, not bought. Every set has a home, and the fortresses drop pieces for whoever is fighting in them. How rare a piece is was decided the moment it fell: the harder the run, the finer the steel. Any blade can fall plain or legendary; only the Pride weapons are what they are.'),
        t('Your bag holds sixty weapons and a hundred and twenty pieces of armor, what you wear aside. Every find is its own piece: two of the same sword, one plain and one legendary, sit side by side. When the bag is full, what the fortresses leave stays on the floor. Bring me what you do not need and I pay coin for it, more for finer steel and for anything the fire has been fed.'),
        t('Chest, shoulders and legs turn a blow aside; a helm and gauntlets put weight behind your own. Boots keep your wind. Four pieces of one set count for more, and the whole set doubles it. The weapon is no part of a set.'),
        t('The fire behind me is the upgrade pit. Feed it coin and steel and the steel comes back keener: the same blade, a level stronger, up to ten. It never refuses.'),
        t('The first levels come cheap. The higher the steel already stands, the more coin the fire asks for the next. A blade forged to its tenth is worth showing off.'),
        t('Open your Inventory and you will see every set your calling can wear, and which pieces you are still missing. What is greyed is still down there somewhere.'),
        t('This on my back? Came off a raider who had no further use for it.')
      ]
    case 'Hall Guard':
      return [
        visit === 0 ? t('Steady. The hall is for the living; save the steel for the fortresses.') : t('You again. Still standing, I see. Good.'),
        t('Press Play and choose: lead a party of your own, or step in with one that is going. A leader picks the fortress and how hard; their doors stand open a few breaths, and anyone in the hall may step in before they close.'),
        t('A party is up to {n}. Going alone is allowed, if you are that sort. Harder settings pay better, in experience and in what drops.', { n: MAX_PARTY }),
        t('When the fight is done the leader chooses: descend deeper, fight it again, or return to the hall. Anyone who has had enough can leave for the hall on their own.')
      ]
    case 'Squire':
      return [
        visit === 0 ? t('Ha! Watch this. No, wait. Watch that dummy. I will get it next time.') : t('Did you see that one? No? Watch, I will do it again.'),
        t('The yard is for finding out what your weapon does. Hit the dummies and the numbers come up over the hall: the last blow, the string, the damage a second.'),
        t('E for a light blow, F for a heavy. String the lights together and the third comes out different. Space raises your guard; Ctrl rolls you clear.'),
        t('The round targets on the east wall are for the archers and casters. I keep missing them.')
      ]
    case 'Ranger': {
      const first = h.skills[0]
      const standing = h.level >= MAX_LEVEL
        ? t('Level {level}. The summit. There is nothing left to open for you; now it is all in the using.', { level: h.level })
        : h.next
          ? t('Level {level}. Your next skill, {skill}, opens at level {n}{more}.', {
            level: h.level, skill: h.next.name, n: h.next.level, more: h.next.level - h.level === 1 ? t(': one more to go') : ''
          })
          : t('Level {level}. Every skill of the {cls} is yours; now it is all in the using.', { level: h.level, cls })
      return [
        visit === 0 ? t('Quietly. I am counting my steps.') : t('Still walking. Still counting.'),
        standing,
        t('Skills sit on keys 1 through 4. Each takes stamina and its time to come back; the bar at the foot of the screen shows both.'),
        first ? `${t('For a {cls}, key 1 is {skill}.', { cls, skill: first.name })} ${t(first.blurb)}` : t('Every calling has its own four.'),
        t('Experience comes with every kill and every cleared fortress, and it is shared across the party. Go deeper, or set it harder, and it pays more.')
      ]
    }
    case 'Hedge Witch':
      return [
        visit === 0 ? t('Careful where you stand, dear. Braziers bite.') : t('Oh, it is you. Come to be told again?'),
        t('Stamina is the thing nobody watches until it is gone. Every swing, every roll, every skill drinks from it. Stand still a moment and it comes back.'),
        // Guard and Roll are PC only; on mobile she skips that lesson.
        ...(isMobile() ? [] : [t('Guard with Space and a blow costs you little. Roll with Ctrl and, timed right, it costs you nothing. Run out of breath and you will manage neither.')]),
        t("Fall in a fortress and you are down a while before you are back on your feet. Hearts the enemies drop mend thirty; a Striker's Mend does the same for the whole party.")
      ]
    case 'Sellsword':
      return [
        visit === 0 ? t('Looking for a blade for hire? Not today. I am between wars.') : t('Still between wars. Ask me tomorrow.'),
        t('Weapons come up out of the fortresses too, and a weapon knows its calling: a sword for a Blade, a bow for a Scout, a staff for a Striker, an axe for a Berserker. What drops is what you can carry.'),
        t('A better weapon hits harder, staggers more, or throws them further. The inventory tells you which. Rarer is usually better. Usually.'),
        t('Killing the fortress boss hands you its reward on the spot now. Used to have to go and pick it up. Progress, of a kind.')
      ]
    default:
      return ['...']
  }
}
