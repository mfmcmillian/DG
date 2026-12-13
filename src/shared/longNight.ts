// The Long Night: Yuletide Slayer's story quest. Each chapter is one walk
// through the Frozen Depths (src/shared/levels.ts FROST_LEVEL) on that
// chapter's own map, picked from the dungeon menu like any dungeon, alone or
// in a party. The story is told inside it: a guide waits at the entrance and
// someone else is found in a room off the trail (src/longNight.ts places
// them). Hearing each out pays snowflakes once; clearing the map pays more and
// opens the next chapter. Along the way the raiders' camps hold captives to
// be freed once their guards are down, and rune traps (src/frostTraps.ts) to
// walk the raiders over; clearing a chapter also leaves a piece of rare armor.
// Each chapter has its own errand (`mission`): free the captives, bring back
// the stolen sacks, or break the charms Krampus watches through. Freeing a
// captive springs the raiders lying in wait at that camp, and when the one
// who holds the gorge falls Krampus himself is seen, and heard.
// The story follows Beowulf, which is long out of copyright: the hall raided
// in the night (Act I), the revenge that comes for it and the lair under the
// lake (Act II), and the cup stolen from a sleeping hoard that wakes what
// lies on it (Act III), down to the companions who run and the one who stays.
// A hero's place is kept by the host (src/gravewatchServer.ts), which alone
// pays. Pure data, shared by both.

/** One character's part in a chapter: their baked body (src/folkBodies.json), who they are when that is not the body's own title, what they say, and what hearing it out pays. */
export type QuestTalk = { body: string; name?: string; lines: string[]; flakes: number }

/**
 * A hero's deeds in their chapter, as bits of one number (the ledger's
 * `questTalks`): the guide heard, the one off the trail found, the trap bonus
 * earned, from `captive` up one bit for each captive freed, and from `item`
 * up one for each of the chapter's sacks brought back or charms broken.
 */
export const QUEST_BIT = { guide: 0, find: 1, traps: 2, captive: 3, item: 8 }

/** Raiders lying in wait at each captive's camp, who come out when the captive is freed. */
export const QUEST_AMBUSH = 2

/** Seconds the chapter's closing shot holds the screen after its boss falls; the results stay up that much longer (src/partyServer.ts). */
export const QUEST_CLOSE_SECONDS = 11

/** The camps that hold a chapter's captives: `count` of the gorge's camps, spread along it. The host and every client pick the same ones. */
export function questCamps<T>(camps: T[], count: number): T[] {
  const n = Math.min(count, camps.length)
  const out: T[] = []
  for (let i = 0; i < n; i++) out.push(camps[Math.floor(((i + 0.5) * camps.length) / n)])
  return out
}

/** The trap bonus: this many raiders finished by the gorge's rune traps in one run, and what it pays. */
export const QUEST_TRAP_KILLS = 2
export const QUEST_TRAP_FLAKES = 40

/** What a deed pays in a chapter; 0 for a bit the chapter has nothing behind. */
export function questDeedFlakes(chapter: QuestChapter, bit: number): number {
  if (bit === QUEST_BIT.guide) return chapter.guide.flakes
  if (bit === QUEST_BIT.find) return chapter.find.flakes
  if (bit === QUEST_BIT.traps) return QUEST_TRAP_FLAKES
  if (bit >= QUEST_BIT.item) return bit - QUEST_BIT.item < chapter.items ? chapter.itemFlakes : 0
  return chapter.captives[bit - QUEST_BIT.captive]?.flakes ?? 0
}

export type QuestChapter = {
  title: string
  /** Waits at the entrance. */
  guide: QuestTalk
  /** Found in a room off the trail. */
  find: QuestTalk
  /** Held in the raiders' camps along the way, one to a camp; freed once that camp's guards are down. Their names must differ from each other's and from the two above. */
  captives: QuestTalk[]
  /** Snowflakes for clearing the chapter's map. */
  flakes: number
  /** The armor clearing it leaves: epic (legendary one time in four), or a sure legendary. */
  prize: 'epic' | 'legendary'
  /** The chapter's errand: free the captives; bring back the stolen sacks; or break Krampus's charms. In the last two the captives are a bonus. */
  mission: 'rescue' | 'recover' | 'charms'
  /** How many sacks or charms the errand has (0 for a rescue), and what each pays. */
  items: number
  itemFlakes: number
  /** Spoken over the chapter's opening shot (sounds/voice/night_open_<n>.mp3). */
  narration: string
  /** What Krampus says when the chapter's boss has fallen (sounds/voice/krampus_<n>.mp3); empty in the last chapter, where he is the boss. */
  krampus: string
  /** The last chapter: Krampus himself holds the gorge (src/dungeon/rosters.ts QUEST_KRAMPUS), and when he falls the narrator has the last word (sounds/voice/night_end.mp3). */
  finale?: boolean
  ending?: string
}

/** Chapter n is walked on map n (maps count from 1; see FROST_QUEST_MAPS). */
export const QUEST_CHAPTERS: QuestChapter[] = [
  // --- Act I: The Stolen Night -------------------------------------------------------
  {
    title: 'Tracks in the Snow', flakes: 100, prize: 'epic', mission: 'rescue', items: 0, itemFlakes: 0,
    narration: 'The Yule hoard is gone from the hall. Two sets of tracks lead north into the snow. One of them is not a man\'s.',
    krampus: 'Little thief. You have taken one sack from me. I have counted them all.',
    captives: [
      {
        body: 'folk-quartermaster', name: 'Brewer', flakes: 25, lines: [
          'Mind the barrels! Oh. You are not one of them.',
          'They wanted the winter mead and took the brewer along with it. I owe you a cup. Several.'
        ]
      },
      {
        body: 'folk-guard-a', name: 'Night Watchman', flakes: 25, lines: [
          'Get this open and I swear I will never sleep on watch again.',
          'They came over the wall behind the sound of bells. Something big walked in front of them, and the snow hissed where it stepped.'
        ]
      }
    ],
    guide: {
      body: 'folk-ranger', flakes: 20, lines: [
        'You came. Good. Keep your voice down; sound carries in the cuttings.',
        'The Yule hoard is gone from the hall. Forty sacks, the winter mead, and the bell from the hall tree. Taken in one night, while the fires were low.',
        'Two sets of tracks lead here. One is a boot: the Jarl\'s raiders. The other is a cloven hoof, and deep. Whatever made it is heavy.',
        'Their captain is camped at the end of this trail. Break him and we will see what he carries. Look in the side rooms as you go; they took more than sacks.'
      ]
    },
    find: {
      body: 'folk-squire', flakes: 30, lines: [
        'Oh, thank the fires. I thought you were one of them coming back.',
        'I had the night watch at the store. I heard bells, little ones, like a harness. Then a sack came down over my head.',
        'They talked while they carried me. They are paid by the sack, and the one who pays them does not use coin. He pays in tally sticks, cut with a hoof.',
        'Go on, I can find my own way back. Their captain keeps his stick on his belt.'
      ]
    }
  },
  {
    title: 'The Hoof Mark', flakes: 120, prize: 'epic', mission: 'recover', items: 4, itemFlakes: 15,
    narration: 'A tally stick, cut with a hoof. The old folk have a name for the one who carries it.',
    krampus: 'You know my name now. Say it again, and I will come to hear it.',
    captives: [
      {
        body: 'folk-sellsword', name: 'Sledge Driver', flakes: 25, lines: [
          'About time. I have been listening to them count sacks all night.',
          'They made me haul for them. Every third sledge went on north, to something that did not fit through the cutting.'
        ]
      },
      {
        body: 'folk-guard-b', name: 'Woodcutter', flakes: 25, lines: [
          'Careful, the bars are iced over. There.',
          'I saw the hoof prints myself. Longer than my axe. You be careful, friend.'
        ]
      }
    ],
    guide: {
      body: 'folk-ranger', flakes: 20, lines: [
        'The captain carried this: a tally stick, cut with a hoof for a mark, and three notches under it.',
        'I showed it to the Hedge Witch. She would not touch it. She said the name once, quietly. Krampus. Out of the barrow, with our bell in his sack.',
        'That bell is rung at midnight on the longest night. The old folk say it is what keeps him a story. He is not stealing gifts. He is stealing the night.',
        'Three notches, three keepers, each holding a share of the hoard. The raiders dropped gifts from the sacks as they ran. Bring back every pile you find, and then find their new captain.'
      ]
    },
    find: {
      body: 'folk-herald', flakes: 30, lines: [
        'A friendly face! I was sent north with word of the theft and rode straight into their camp. Not my finest hour.',
        'Listen. The keepers answer to a horn. I heard it twice: one long call from the deep, and every raider in the cuttings stopped to listen.',
        'After the second call they doubled the guard on the sacks. He is counting them. He knows how many there should be.',
        'So take them back loudly, I say. Let him count short.'
      ]
    }
  },
  {
    title: 'The First Keeper', flakes: 150, prize: 'legendary', mission: 'charms', items: 3, itemFlakes: 20,
    narration: 'Three keepers hold the stolen hoard. The first of them is waiting.',
    krampus: 'The first notch is yours. The night is still mine.',
    captives: [
      {
        body: 'folk-quartermaster', name: 'Toymaker', flakes: 25, lines: [
          'The toys! Are the toys safe? Never mind me, are the toys safe?',
          'Thirteen sacks for the valley children, every one made by my own hand. The keeper sits on them like a hen. Go and move him.'
        ]
      },
      {
        body: 'folk-herald', name: 'Bell Ringer', flakes: 25, lines: [
          'I rang the hall bell every midnight for thirty winters. They took me because I would not say where the rope was kept.',
          'It is not the bell he wants quiet. It is the hour. Hurry.'
        ]
      }
    ],
    guide: {
      body: 'folk-ranger', flakes: 20, lines: [
        'This is the first keeper\'s ground. See the trees? Dressed, every one. They have been into our hoard.',
        'The keepers are Jarls, sworn to him for the winter. This one holds the toys for the valley children. Thirteen sacks.',
        'He will not come out to meet you. You will have to go through his camp to reach his fire.',
        'Break the charms he has hung along the way, they are how he watches. Then bring the keeper down and the first notch is ours.'
      ]
    },
    find: {
      body: 'folk-witch', flakes: 30, lines: [
        'Do not look so surprised, dear. Somebody had to come and read the marks, and the Ranger cannot tell a ward from a wine stain.',
        'He has hung his own charms on our trees. Horn and holly. They are how he watches the hoard without standing over it.',
        'I have turned the ones in this room. He will see snow and nothing else. It will not last.',
        'When the keeper falls the horn will sound again. That will be him, noticing. Be gone before the echo is.'
      ]
    }
  },
  // --- Act II: Under the Ice (the lair beneath the mere) ---------------------------------
  {
    title: 'The Empty Chair', flakes: 150, prize: 'epic', mission: 'rescue', items: 0, itemFlakes: 0,
    narration: 'The hall feasted the first keeper\'s fall. Before dawn, something came down the pass to collect for him.',
    krampus: 'You took a son. His father took a friend. Now you see how my tally works.',
    captives: [
      {
        body: 'folk-witch', name: 'Cook', flakes: 25, lines: [
          'I threw a ladle at him. A ladle! It was what I had.',
          'He looked at me the way you look at weather. Then he picked up the Quartermaster and left. Go on, I can walk.'
        ]
      },
      {
        body: 'folk-guard-b', name: 'Door Warden', flakes: 25, lines: [
          'I had the doors. I want that known. I had the doors and I did not open them.',
          'He opened them. Both leaves, off the hinges. Tell the Ranger the bar was down.'
        ]
      }
    ],
    guide: {
      body: 'folk-ranger', flakes: 20, lines: [
        'They came back while the hall slept off the feast. Not for the sacks this time.',
        'The keeper you felled had a father. The Old Jarl. He walked in through the front doors and took the Quartermaster from his chair at the high table.',
        'He took others on the way out, anyone who stood up. Their tracks are a night old, and they did not hurry.',
        'Get our people out of his camps first. Then find whoever he left holding this gorge, and ask him where the old man went.'
      ]
    },
    find: {
      body: 'folk-sellsword', flakes: 30, lines: [
        'Put that down, I am on your side. Mostly. I was paid to guard the feast and I was the only one sober.',
        'I followed them this far. The old one did not speak once. He carried your Quartermaster under one arm like a rolled blanket.',
        'They went north to the Black Mere. The lake does not freeze there, not ever. The raiders say he lives under it.',
        'I would want more than coin to go down there. But then, nobody is paying you either, are they.'
      ]
    }
  },
  {
    title: 'The Black Mere', flakes: 160, prize: 'epic', mission: 'charms', items: 3, itemFlakes: 20,
    narration: 'North of the pass lies a lake that never freezes. The raiders will not say what lives beneath it.',
    krampus: 'Go down, then. Many have. The water keeps what it is given.',
    captives: [
      {
        body: 'folk-sellsword', name: 'Fisher', flakes: 25, lines: [
          'I only came for the eels. Warm water, fat eels. Never again.',
          'Something goes down the cliff path at dusk and comes up before light. It is always carrying something down. Never up.'
        ]
      },
      {
        body: 'folk-guard-a', name: 'Shepherd', flakes: 25, lines: [
          'They took my flock for his table and me for the counting of it.',
          'Forty ewes went under that cliff. I heard them for a while. Then I did not.'
        ]
      }
    ],
    guide: {
      body: 'folk-ranger', flakes: 20, lines: [
        'This is the mere. Look at it. Midwinter, and not a skin of ice on it. The water is warm to the hand.',
        'We found the Quartermaster\'s cap on a stake at the shore. Only the cap. I am choosing to take that as a message and not an answer.',
        'The way down is under the cliff, and it is warded. Hoof-cut charms, the same as on the trees. While they stand, the door is only rock.',
        'Break every one. I will hold the shore. If the water starts to boil, do not wait for me.'
      ]
    },
    find: {
      body: 'folk-herald', flakes: 30, lines: [
        'You again! Good. I have something for you and a speech to go with it, and you are getting both.',
        'This was my grandfather\'s sword. Winterbite. It has never failed a hand that held it, and I say so at every feast.',
        'I am no use down there. I know it. But the blade can go where I cannot. Take it under the ice.',
        'Bring it back, mind. The speech is much shorter without it.'
      ]
    }
  },
  {
    title: 'The Old Jarl', flakes: 180, prize: 'legendary', mission: 'recover', items: 4, itemFlakes: 15,
    narration: 'Under the mere there is a hall older than ours. Its fire is lit, and someone sits at the high seat.',
    krampus: 'Two notches. You grow expensive, little thief. The third I keep myself.',
    captives: [
      {
        body: 'folk-quartermaster', flakes: 25, lines: [
          'About time. Do you know how he keeps his accounts? In notches. On a stick. I have been in agony.',
          'He means to trade me for his son\'s weight in silver. I told him the hall does not have it. He said he knew.'
        ]
      },
      {
        body: 'folk-guard-b', name: 'Mead Keeper', flakes: 25, lines: [
          'Every barrel of the winter mead is down here and not one has been opened. He does not drink. He only counts.',
          'Carry what you can. I will roll the rest out myself if I have to.'
        ]
      }
    ],
    guide: {
      body: 'folk-ranger', flakes: 20, lines: [
        'A hall. Under a lake. With a fire burning. I have stopped asking how; I only write it down.',
        'The Old Jarl is at the end of it with the second share of the hoard, and our Quartermaster, if he still lives.',
        'One thing. The Herald\'s sword will not bite him. The first of us to reach him tried it. The edge turned like wet reed.',
        'There are older blades on these walls, made for bigger hands than ours. Gather what he took as you go, and if the fine sword fails, take down a rude one.'
      ]
    },
    find: {
      body: 'folk-squire', flakes: 30, lines: [
        'Over here! Quietly. Look what is hanging on this wall.',
        'It is too big for a man. The hilt alone is the length of my arm. Giants made it, the Witch says, before there was a hall to hang it in.',
        'The Herald\'s sword bent on the old one\'s hide. I saw it. This will not bend.',
        'Take it. If it melts in his blood like the stories say, bring me back the hilt. I want to have held it.'
      ]
    }
  },
  // --- Act III: The Hoard (one cup taken, and what sleeps on the rest wakes) ---------------
  {
    title: 'The Cup', flakes: 180, prize: 'epic', mission: 'rescue', items: 0, itemFlakes: 0,
    narration: 'Two keepers had fallen. Then a runaway crept into the last barrow, and came out carrying one golden cup.',
    krampus: 'One cup. I felt it leave. For one cup, I will take the valley.',
    captives: [
      {
        body: 'folk-guard-a', name: 'Farmer', flakes: 25, lines: [
          'The barn went first. Then the snow round the barn. The snow burned, friend.',
          'He walked through the yard and did not look at us. The raiders came behind and did the taking.'
        ]
      },
      {
        body: 'folk-quartermaster', name: 'Miller', flakes: 25, lines: [
          'He stood on my mill dam and it cracked end to end under him.',
          'He is not angry the way a man is angry. He is counting, and he has come up one short.'
        ]
      }
    ],
    guide: {
      body: 'folk-ranger', flakes: 20, lines: [
        'A thrall ran from the raiders three nights ago. He wanted to buy his pardon from the hall, so he went into the last barrow and took a cup.',
        'One cup, out of a hoard you could not count in a winter. And the thing that sleeps on that hoard woke, and knew.',
        'He is not sending raiders now. He came himself, in the night. The farms along the north road are burning, in the snow. I did not know snow could burn.',
        'There are people in those camps who did nothing but live near a road. Get them out. Then we talk about the cup.'
      ]
    },
    find: {
      body: 'folk-squire', name: 'Runaway', flakes: 30, lines: [
        'Do not hit me. I know what I did. Everyone has told me what I did.',
        'The barrow was open. He was asleep on it, all of it, heaped like grain. I took the smallest thing I could see.',
        'He did not wake while I was there. He woke when I was a mile gone. I heard it. The whole pass heard it.',
        'Here. Take the cup. I do not want pardon any more, I only want to not be holding it.'
      ]
    }
  },
  {
    title: 'The Barrow Road', flakes: 190, prize: 'epic', mission: 'charms', items: 3, itemFlakes: 20,
    narration: 'The last barrow lies at the end of an old road. No one built the road. It was worn there.',
    krampus: 'You walk my road as if it led somewhere you could leave.',
    captives: [
      {
        body: 'folk-sellsword', name: 'Road Mender', flakes: 25, lines: [
          'I mend roads. I came to look at this one. That is the whole of my crime.',
          'It does not need mending. Not a stone out of place in a thousand years. I did not like that.'
        ]
      },
      {
        body: 'folk-guard-b', name: 'Charcoal Burner', flakes: 25, lines: [
          'They wanted my kilns. Something up the road likes to be warm.',
          'Follow the black snow. Where it has melted and frozen again, he has stood.'
        ]
      }
    ],
    guide: {
      body: 'folk-ranger', flakes: 20, lines: [
        'This road is older than the hall. Hoof-worn, the Witch says. One set of hooves, going out and back, every winter since there were winters.',
        'The third keeper holds it, and he is the best of them. He does not want the hoard. He wants to be the one standing when Krampus looks round.',
        'The road is hung with charms from end to end. He will know every step we take on it unless they come down.',
        'The hall is sending its guard up behind us. Eleven of them, the pick of the wall. Clear the road and they will hold it.'
      ]
    },
    find: {
      body: 'folk-witch', flakes: 30, lines: [
        'Stand still, dear. No, stiller. There is a ward under your left foot and I would rather it stayed asleep.',
        'I have been reading the road. Every winter he comes down it to take, and every midnight on the longest night the bell sends him back up.',
        'That is all the bell ever was. Not a blessing. A door, shutting.',
        'He has the bell now. So the door stays open, and this winter he does not have to go home.'
      ]
    }
  },
  {
    title: 'Eleven Who Ran', flakes: 200, prize: 'epic', mission: 'recover', items: 4, itemFlakes: 15,
    narration: 'Eleven of the hall\'s best marched up the barrow road. At the barrow\'s mouth, they heard him breathe.',
    krampus: 'Your shield wall is in the trees, little thief. Who stands with you now?',
    captives: [
      {
        body: 'folk-guard-a', name: 'Shield Captain', flakes: 25, lines: [
          'Do not look at me. Open the cage and do not look at me.',
          'Thirty winters on the wall, and I ran from a sound. Tell the boy he was right to stay. Tell him I said it.'
        ]
      },
      {
        body: 'folk-guard-b', name: 'Banner Bearer', flakes: 25, lines: [
          'I dropped the banner. I have carried it since I was sixteen and I dropped it in the snow.',
          'It is by the barrow mouth. If you see it, stand it up. That is all. Just stand it up.'
        ]
      }
    ],
    guide: {
      body: 'folk-ranger', flakes: 20, lines: [
        'I will say it plainly. The guard broke. Eleven shields, and when the barrow breathed out they dropped everything and ran for the trees.',
        'I do not blame them. I heard it too. I am only still here because my legs would not do what I told them.',
        'They threw down what they carried, and they carried the hall\'s gifts for the mound, to buy the bell back if buying would do it.',
        'Pick up what they dropped. The third keeper is between us and the door. And look in the camps; not all eleven got as far as the trees.'
      ]
    },
    find: {
      body: 'folk-squire', flakes: 30, lines: [
        'I did not run. I want you to know that before you say anything. I thought about it very hard, and I did not.',
        'They are better fighters than me, all eleven. I carry shields for them. But somebody should be standing here when you come up, and nobody else was.',
        'So I am coming in with you. I have a shield. It is not mine, it was on the ground, but I have it.',
        'Do not tell me to go back. I have already not gone back once today and I do not think I could do it twice.'
      ]
    }
  },
  // --- The end: Krampus himself ----------------------------------------------------------
  {
    title: 'The Longest Night', flakes: 300, prize: 'legendary', mission: 'charms', items: 3, itemFlakes: 20, finale: true,
    narration: 'The longest night of the year. In the barrow, on a hill of stolen gold, he has stopped pretending to sleep.',
    krampus: '',
    ending: 'At midnight the bell rang, and the long night ended. In the valley they still leave one gift by the door. Just in case.',
    captives: [
      {
        body: 'folk-herald', name: 'Bell Ringer', flakes: 25, lines: [
          'He keeps me by the bell. He wants someone who knows it to watch it stay silent.',
          'One pull. That is all it needs. I have counted every midnight I have missed.'
        ]
      },
      {
        body: 'folk-sellsword', name: 'Runaway', flakes: 25, lines: [
          'I came back. To put the cup back. I thought if it was all there he would sleep again.',
          'He let me put it back. Then he shut the cage. He said the count was right now, and it changed nothing.'
        ]
      }
    ],
    guide: {
      body: 'folk-ranger', flakes: 20, lines: [
        'This is the end of the road. He is in there, on the hoard, with our bell hung round his neck like a goat\'s.',
        'The Witch says midnight is close. If the bell is not rung by a hand from the hall, the door she spoke of stays open and he never goes back up.',
        'He watches through the charms. Break them and he fights blind in his own house. It is the only edge I can give you.',
        'The Squire is already inside. Of course he is. Go and stand next to him. And ring that bell.'
      ]
    },
    find: {
      body: 'folk-squire', flakes: 30, lines: [
        'You came. I said you would. I said it out loud, to nobody, about forty times.',
        'He spoke to me. He asked my name, and how many sacks I thought I was worth. I did not tell him either.',
        'He is old. Older than the road. But he bleeds; the snow hisses where it falls. I saw it when he scratched himself on the gold.',
        'I will be right behind you. Properly behind you, with the shield. Go.'
      ]
    }
  }
]
