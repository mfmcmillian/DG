import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { CHARACTERS, getPickerState, getSelectedCharacter, isCharacterUnlocked, selectCharacter, confirmCharacter, closePicker, rotatePreview } from './characterPicker'
import { getMenuLayout } from './menuLayout'
import { pickerBackToTitle } from './titleScreen'
import { classOfCharacter } from './heroClasses'
import { skillsFor } from './shared/skills'
import { skillTexture, sheetUvs } from './skillBarUi'
import { emberSheet } from './emberMenuUi'
import { menuColors } from './menuUi'
import { t, getLanguage } from './i18n'

const { gold, white, muted, coral } = menuColors
let selectedSkill = ''
const summaries: Record<string, [string, string, string]> = {
  vanguard: ['Melee / Party support', 'Lead the charge. Strike hard and strengthen your allies.', 'Close-range damage / Team protection'],
  scout: ['Ranged / Precision', 'Keep your distance. Pierce enemy ranks and support your party.', 'Ranged attacks / Battlefield control'],
  striker: ['Magic / Party support', 'Unleash elemental spells and keep your allies fighting.', 'Area damage / Healing magic'],
  brute: ['Melee / Heavy damage', 'Hit hard. Break through groups with powerful sweeping attacks.', 'Heavy blows / Area attacks'],
  gravecaller: ['Magic / Summoning', 'Command the fallen and drain the strength of your enemies.', 'Spectral allies / Life drain']
}

/** Uses the existing live 3D preview; no opaque UI is drawn over the hero. */
export function EmberChampionPicker({ onCustomize }: { onCustomize: () => void }) {
  const { x, y, scale: s, width, height } = getMenuLayout('picker')
  const state = getPickerState(), hero = getSelectedCharacter()
  const skills = skillsFor(classOfCharacter(hero.id)).slice(0, 4)
  const detail = skills.find(skill => selectedSkill === hero.id + ':' + skill.id)
  const copy = summaries[hero.id]
  const text = (value: string, left: number, top: number, w: number, h: number, size: number, color = white, serif = false) =>
    <Label value={t(value)} color={color} font="sans-serif" fontSize={size*s} textAlign="middle-center" textWrap="wrap"
      uiTransform={{positionType:'absolute',position:{left:left*s,top:top*s},width:w*s,height:h*s,pointerFilter:'none'}} />
  const button = (id: string, label: string, left: number, top: number, w: number, h: number, click: () => void, primary = false, disabled = false) =>
    <UiEntity key={id} uiTransform={{positionType:'absolute',position:{left:left*s,top:top*s},width:w*s,height:h*s,borderWidth:s,borderColor:primary?gold:menuColors.line,borderRadius:5*s,opacity:disabled?0.5:1}}
      uiBackground={{color:primary?gold:menuColors.card}} onMouseDown={disabled?undefined:click}>
      <Label value={t(label)} color={primary?menuColors.ink:white} fontSize={(primary?26:18)*s} textWrap="wrap" uiTransform={{width:'100%',height:'100%',pointerFilter:'none'}} />
    </UiEntity>
  const art = (name:string) => ({textureMode:'stretch' as const,texture:{src:'images/ui/champion-modern-v1/'+name+'.png'}})
  return <UiEntity uiTransform={{positionType:'absolute',position:{left:x,top:y},width,height,pointerFilter:'none'}}>
    {getLanguage()==='en'?<UiEntity uiTransform={{positionType:'absolute',position:{left:0,top:24*s},width:420*s,height:43*s,pointerFilter:'none'}} uiBackground={art('heading')}/>:text('Choose your champion',0,24,500,44,28)}
    {button('back','Back',1110,20,170,44,state.hasCreatedCharacter?closePicker:pickerBackToTitle,false,state.confirming)}
    {CHARACTERS.map((entry,i) => {
      const unlocked=isCharacterUnlocked(entry.id), active=entry.id===hero.id
      return <UiEntity key={entry.id} uiTransform={{positionType:'absolute',position:{left:0,top:(134+i*94)*s},width:234*s,height:82*s}}
        uiBackground={art(active?'selected':'row')} onMouseDown={state.confirming||!unlocked?undefined:()=>{selectedSkill='';selectCharacter(entry.id)}}>
        <UiEntity uiTransform={{positionType:'absolute',position:{left:10*s,top:6*s},width:72*s,height:70*s,pointerFilter:'none',opacity:unlocked?1:0.3}}
          uiBackground={{textureMode:'stretch',texture:{src:entry.portrait},color:unlocked?Color4.White():Color4.Black()}} />
        {getLanguage()==='en'?<UiEntity uiTransform={{positionType:'absolute',position:{left:90*s,top:23*s},width:(entry.id==='gravecaller'?132:entry.id==='brute'?116:entry.id==='vanguard'?114:82)*s,height:28*s,pointerFilter:'none'}} uiBackground={art(entry.id)}/>:<Label value={t(entry.name)} color={white} fontSize={18*s} uiTransform={{positionType:'absolute',position:{left:86*s,top:18*s},width:140*s,height:38*s}}/>}
        {!unlocked&&<Label value={t('Clear Bogmaw')} color={muted} fontSize={12*s} uiTransform={{positionType:'absolute',position:{left:88*s,top:55*s},width:138*s,height:20*s}}/>}
      </UiEntity>
    })}
    <UiEntity uiTransform={{positionType:'absolute',position:{left:794*s,top:106*s},width:486*s,height:510*s,pointerFilter:'none'}} uiBackground={art('panel')} />
    {getLanguage()==='en'?<UiEntity uiTransform={{positionType:'absolute',position:{left:820*s,top:130*s},width:(hero.id==='gravecaller'?330:hero.id==='vanguard'?285:hero.id==='brute'?300:210)*s,height:58*s,pointerFilter:'none'}} uiBackground={art(hero.id)}/>:text(hero.name,820,130,428,58,34)}
    {text(copy[0],820,197,428,30,17,muted)}
    {skills.map((skill,i) => <UiEntity key={skill.id} uiTransform={{positionType:'absolute',position:{left:(820+i*109)*s,top:248*s},width:98*s,height:104*s}}
      onMouseDown={()=>{selectedSkill=detail?.id===skill.id?'':hero.id+':'+skill.id}}>
      <UiEntity uiTransform={{width:96*s,height:84*s,borderWidth:2*s,borderColor:detail?.id===skill.id?gold:menuColors.line,pointerFilter:'none'}} uiBackground={{textureMode:'stretch',texture:{src:skillTexture(skill)},uvs:sheetUvs(skill)}}/>
      <Label value={'Lv. '+skill.level} color={muted} fontSize={13*s} uiTransform={{positionType:'absolute',position:{left:0,top:84*s},width:96*s,height:22*s,pointerFilter:'none'}}/>
    </UiEntity>)}
    {text(detail?detail.name:copy[1],820,365,428,62,21,white)}
    {text(detail?detail.blurb:copy[2],820,430,428,68,17,muted)}
    <UiEntity uiTransform={{positionType:'absolute',position:{left:818*s,top:532*s},width:438*s,height:64*s,opacity:state.confirming||state.loading==='loading'?.5:1}}
      uiBackground={art('action')} onMouseDown={state.confirming||state.loading==='loading'?undefined:state.loading==='error'?()=>selectCharacter(hero.id):confirmCharacter}>
      {getLanguage()==='en'&&!state.confirming&&state.loading!=='error'&&!state.hasCreatedCharacter?<UiEntity uiTransform={{positionType:'absolute',position:{left:58*s,top:12*s},width:322*s,height:40*s,pointerFilter:'none'}} uiBackground={art('enter')}/>:<Label value={t(state.confirming?'Entering the hall...':state.loading==='error'?'Retry this look':state.hasCreatedCharacter?'Switch champion':'Enter the hall')} color={menuColors.ink} fontSize={24*s} uiTransform={{width:'100%',height:'100%',pointerFilter:'none'}}/>}
    </UiEntity>
    {text(state.confirmationError || (state.loading==='loading'?'Preparing your champion...':state.loading==='error'?'Could not load this look. Retry below.':''),794,624,486,40,16,state.confirmationError?coral:muted)}
    {button('customize','Customize appearance',338,660,310,44,onCustomize,false,state.confirming)}
    {button('rotate-left','<',270,660,52,44,()=>rotatePreview(-45),false,state.confirming)}
    {button('rotate-right','>',664,660,52,44,()=>rotatePreview(45),false,state.confirming)}
  </UiEntity>
}
