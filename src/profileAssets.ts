// Versioned external artwork. No profile textures are included in the scene upload.
export const PROFILE_ASSET_BASE = 'https://antrom-profile-assets.vercel.app'
export const PROFILE_ATLAS = PROFILE_ASSET_BASE + '/profile-rewards-v1.png'
export const DUNGEON_FRAME_ATLAS = PROFILE_ASSET_BASE + '/dungeon-frames-v1.png'

export const MILESTONE_ATLAS = PROFILE_ASSET_BASE + '/clear-milestones-v1.png'

export const ADVENTURE_BADGE_ATLAS = PROFILE_ASSET_BASE + '/adventure-badges-v1.png'
export const REALM_BADGE_ATLAS = PROFILE_ASSET_BASE + '/realm-badges-v1.png'
// Explicit IDs keep existing saves and artwork stable if the catalogue is reordered.
const milestoneIds=['first','return','veteran','champion']
const adventureIds=['help','oath','angel','together','explorer','versatile','odds','flawless','board','best']
const advancedIds=['legend','immortal','savior','untouchable','slayer','nemesis','record','conqueror','paragon','solo','lone','swift','storm','krampus','sealbreaker','arms']
const realmIds=['fortress','pass','bog','crypt','coast']
const realmTiers=['boss','frame','master','prestige']
export function achievementArtwork(id:string){
 let tile=milestoneIds.indexOf(id)
 if(tile>=0)return {src:MILESTONE_ATLAS,tile,cols:2,rows:2,aspect:1}
 tile=adventureIds.indexOf(id)
 if(tile>=0)return {src:ADVENTURE_BADGE_ATLAS,tile,cols:2,rows:5,aspect:(1024/2)/(1536/5)}
 for(let row=0;row<realmIds.length;row++)for(let col=0;col<realmTiers.length;col++){
  if(id===realmTiers[col]+'-'+realmIds[row])return {src:REALM_BADGE_ATLAS,tile:row*4+col,cols:4,rows:5,aspect:(1402/4)/(1122/5)}
 }
 tile=advancedIds.indexOf(id)
 if(tile>=0)return {src:ADVANCED_BADGE_ATLAS,tile,cols:4,rows:4,aspect:1}
 return undefined
}
// The advanced achievements: sixteen badges (4 x 4) and six frames (3 x 2), each in an even grid of square cells.
export const ADVANCED_BADGE_ATLAS = PROFILE_ASSET_BASE + '/advanced-badges-v1.png'
export const ADVANCED_FRAME_ATLAS = PROFILE_ASSET_BASE + '/advanced-frames-v1.png'
export const advancedFrameIds=['immortal','nemesis','paragon','lone','storm','krampus']

export const ASCENDANT_FRAME_ATLAS = PROFILE_ASSET_BASE + '/ascendant-frames-v1.png'
