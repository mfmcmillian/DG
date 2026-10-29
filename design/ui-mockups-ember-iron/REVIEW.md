# Dungeons of Antrom: Ember & Iron UI review

Review only. No gameplay source changes, preview launches, exports, builds or smoke tests.

## Repo findings
SDK7 World dungeons.dcl.eth, branch performance. Server-authoritative co-op action RPG. Four classes: Vanguard, Berserker, Scout, Striker. Four-player dungeon parties; eight-hero Pit of Chains. Persistent gear and character progression, equipment comparison/sales/capacity and Upgrade Pit. PvP, six languages, mobile combat controls. Gravewatch includes Barrow Run, training, Wheel of Bones, Gravewalk, The Rising and Reliquary.
README's three-realm description is outdated relative to src/shared/levels.ts. Nine realm definitions: Dark Fortress, Frozen Pass, Bogmaw, Fallen Crown (coming soon), Thornwood (coming soon), Crypt, Jade Gate (coming soon), Drowned Coast, Dwarven Forge (raid).
Current uncommitted work on entry: voiceover generation script, two take-2 audio files and tmp-demon-reference.png. Leave untouched. Recommend an intentional checkpoint before UI implementation, including approved audio only; do not automatically commit temporary art.

## Visual contract
Use Wildbond's approved torchlit illustrated environment, charcoal/iron panels, restrained gold frames, large hero/gear illustrations, amber selection and clear primary actions.
Use readable sans serif body text and reserved serif headings. Do not bake dynamic labels, stats or translated text into art.
Keep 3D action clear. HUD uses the same material language in compact bars rather than a full illustrated menu plate.
Preserve all existing gameplay, stats, class names and bindings. Generated boards contain illustrative names, amounts and occasional noncanonical lettering; they are layout/art direction references, not implementation specifications. In particular: Space is BLOCK, Ctrl is DODGE, E is LIGHT ATTACK, F is HEAVY ATTACK, WASD moves. Skill keys 1–4 unlock at 2/5/9/14. No weight/critical/fire-damage stats or extra quests/maps/mage classes should be inferred from generated copy.
Barrow training uses mileage, not embers. Coming-soon realms must remain unavailable. Dwarven Forge belongs to the raid. Do not invent run lengths or new reward rules from image text.

## UX rules
- One dominant action per screen. Never put multiple equal gold buttons against a busy background.
- Back returns to the previous menu; close returns to world. Confirmation cancels without changing state.
- Selected item or champion stays large; stats are aligned, concise and comparison changes include signs.
- Four party slots and readiness are explicit. Captain-only controls are clearly distinguished.
- Empty, loading, reconnecting, locked, disabled, pending and error states use the same component layout.
- Region/dungeon choices show availability, difficulty and intended party before entry.
- Destructive sale/leave/admin actions require a concise consequence and safe cancel.
- Six-language text must flex without overlap. Mobile needs larger targets and reduced panels, not scaled-down desktop.
- Preserve Decentraland reserved HUD/chat space and release input focus on close.
- Admin/debug tools remain separate from player navigation.

## Screen coverage
### 1. Entry and onboarding
Title screen: DUNGEONS OF ANTROM logo, castle hall artwork, primary Enter Antrom, secondary Choose champion, quiet language selector. Loading screen: same hall art, concise Loading your champion progress and reconnect status. Updates screen: readable compact Gravewatch news card and Back, no wall of text. Tutorial overlay: large E light attack, F heavy attack, Space block, Ctrl dodge, concise Next / Skip.

### 2. Champion selection
Choose champion: four large illustrated cards Vanguard shield tank, Berserker axe bruiser, Scout archer, Striker agile swordsman, one clear selected hero and Enter hall button. Appearance editor: large full body hero preview, hair/skin controls and Save / Back. Outfit presets: large costume cards beside same hero preview and Apply outfit. Returning champion / connection recovery: saved hero level and gear, Continue, and a small Reconnect status variant; never suggest deleting save.

### 3. Dungeons and party
Dungeon chooser: cinematic realm art for Dark Fortress, Fallen Crown, Dwarven Forge, Crypt; selected fortress details and Create party. Join party browser: readable rows host, dungeon, difficulty, 2/4 seats, Join; honest empty state. Party ready room: four large hero portraits, selected dungeon art, invite and Ready/Start, captain controls only. Invite dialog: nearby players, selected invitee, Send invite, plus small incoming invitation Accept / Decline state.

### 4. Inventory and gear
Inventory: big full-body Vanguard preview left, equipment slots framing hero, middle readable icon grid, selected item right with Equip and stats. Compare gear: two large sword illustrations, current versus selected, damage/defense changes with + and - symbols not color alone. Sell confirmation: one selected item, coin return, clear Sell / Cancel, preserve equipped protection. Bag capacity: compact capacity meter, expandable weapon/armor tabs and Expand bag coin cost confirmation, no invented premium currency.

### 5. Upgrade Pit and settings
Upgrade Pit: forge illustration, large selected weapon, current/next level stats, coins cost and primary Offer to the fire; no random success chance invented. Upgrade confirmation/result: same weapon glowing, level-up stat deltas, Done / Back. Settings: clean aligned rows for six languages, shoulder/overhead camera, Hero body/My avatar, Feedback. Controls/help: readable keyboard diagrams and four skill slots 1-4 unlock levels 2/5/9/14; Back.

### 6. Gameplay and results
Hall exploration HUD: third-person low-poly knight in torchlit 3D hall, compact health/stamina/XP top, party silhouettes and menu icons, center completely clear, an NPC interaction prompt. Dungeon combat HUD: low-poly over-shoulder action, boss bar top, health/stamina left, four cooldown skills bottom, room objective, minimap right and run clock, minimal frame ornament. Mobile combat HUD: same scene with large reachable light/heavy/block/dodge touch controls, thumb-safe bottom corners, small skills. Run results screen: victory prominent loot illustrations, coins XP time rank and Return to hall; a small clearly labeled defeat variant with Retry / Return, no invented rewards.

### 7. Arena and raid
Arena lobby: friendly PvP selection and teams, four-player party context, Join arena button, readable consent. PvP active HUD: two teams health top, compact score/time, skill bar and mostly open 3D combat view. Pit of Chains entry: dramatic eight-hero raid art, 8 slots, join/ready controls and Back. Raid combat: enormous colossus boss bar, readable phase objective, compact eight-player status list and personal skills without filling screen.

### 8. Gravewatch and Barrow Run
Gravewatch event home: torchlit cemetery illustration, embers balance, big activity cards Barrow Run, Wheel of Bones, Gravewalk, The Rising, Reliquary, Back. Barrow Run menu: haunted road art, personal best distance, Start run, reward milestones. Training and leaderboard: understandable stat training cards with mileage cost and Endurance, Speed, Luck choices, adjacent distance leaderboard no fake real player names. Barrow Run gameplay/result: ghoul chase HUD with distance and embers, clear leave prompt and compact run complete result overlay showing reached milestone.

### 9. Gravewatch activities
Wheel of Bones: large gold and bone wheel, free daily spin state, next free spin countdown and one Spin button, reward result inset. Gravewalk: big readable board, dice and current tile highlight, embers balance, Roll dice, short move outcome, no invented payment transaction. The Rising: cinematic demon raid art, schedule Saturday 9:15 PM ET, event phase/countdown, next objective and participation CTA. Reliquary: three large wearable reward cards, earned ember requirement/progress and Claim disabled/available states.

### 10. Dialogs and transitions
NPC conversation: painted guide portrait, short two-line dialogue and relevant action, Back to world visible. Leave-run confirmation: dark translucent overlay, concise consequence, Stay primary safe choice and Leave run secondary. Rewards and transitions: compact loot toast with item art, level-up notice, unobtrusive loading veil and skip control only where applicable; show all as separate components within this panel. Feedback and wearable steps: feedback entry form plus short numbered eligibility steps and progress, clear Submit / Back; distinguish feedback from wearable claim.

### 11. Staff-only tools
Developer tools screen with obvious STAFF ONLY header, grouped test toggles and scene diagnostic values, muted amber charcoal theme and safe close. Rising admin screen with explicit event controls, current chapter and guarded confirmation before consequential commands. Streamer admin screen: wallet list, add/remove controls, chest party eligibility, destructive confirmation modal. Dungeon diagnostics: compact systems readout and weapon tuning panel, clearly labeled DEBUG and no intrusion into player navigation.

## Source anchors
src/characterPickerUi.tsx: title, loading, updates, tutorial, picker/appearance/outfits.
src/lobbyUi.tsx: choose, create/party, join, invite, arena.
src/inventoryUi.tsx: equipment, compare, sell and bag capacity.
src/upgradeUi.tsx and src/settingsUi.tsx: forge, settings, controls and staff panels.
src/worldHudUi.tsx, skillBarUi.tsx, minimapUi.tsx, combatUi.tsx, mobileCombatUi.tsx: gameplay, notices, dialogue, training tally, results, leave confirmation.
src/pvpUi.tsx and src/raid/raidHudUi.tsx: multiplayer HUDs.
src/gravewatchUi.tsx and barrowRunUi.tsx: event activity pages and states.
src/feedbackNoticeUi.tsx, sceneTransitionUi.tsx, scene-feedback/lib/client/ui.tsx: feedback and transitions.
src/dungeon/ui.tsx: developer diagnostics and weapon tools.

## Production boundary
Approve visual direction first; then implement one screen at a time with existing uiKit/menuUi/menuLayout patterns. Final illustrations must reflect the actual heroes and gear, not replace models with the concept's generic characters. All artwork here was generated with the built-in image tool using the approved Wildbond screenshot as style reference. Full prompts are saved beside this file.
