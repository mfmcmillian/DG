import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { uiViewport, wholeCanvas } from './uiScale'
import { menuColors, emberSheet } from './emberMenuUi'
import { getLanguage, LANGUAGES, t } from './i18n'
import { CAMERA_OPTIONS, getSettings, setCameraPreference, setNativeAvatar, setLanguagePreference } from './settings'
import { getPickerState } from './characterPicker'
import { getHeroSaveState, isHeroSaveUnreachable, retryHeroLoad } from './heroSave'
import { isSavedHeroReady, isTitleLooking, isTitleReady, isTitleResuming, titleBegin, titleContinue, titleResumeSaved } from './titleScreen'
import { getPreloadGroup, releasePreload } from './preload'
import { heroGroupId, PRELOAD_HUB } from './preloadPlan'
import { startTutorial, tutorialOfferRequired } from './tutorial'
import { GAME_VERSION } from './version'
import { fxSound } from './combatFx'

const cream = Color4.create(.98,.95,.85,1)
const gold = Color4.create(.9,.7,.36,1)
const muted = Color4.create(.76,.75,.69,1)
const green = Color4.create(.65,.85,.45,1)
let page: 'start' | 'settings' | 'language' | 'controls' = 'start'
let hover = ''

function Button({ id, text, onClick, s, primary = false, width = 590, height = 78, disabled = false }: {
  id:string; text:string; onClick:()=>void; s:number; primary?:boolean; width?:number; height?:number; disabled?:boolean
}) {
  const art=(id==='play'||id==='start-settings')&&getLanguage()==='en'
  return <UiEntity uiTransform={{width:width*s,height:height*s,flexShrink:0,borderWidth:art?0:1,borderColor:menuColors.line,borderRadius:art?0:5,opacity:disabled?.5:1,pointerFilter:'block'}}
    uiBackground={art?{textureMode:'stretch',texture:{src:'images/ui/title-modern-v2/'+(id==='play'?'play':'settings')+'.png'},color:hover===id?Color4.create(1,1,1,1):Color4.create(.94,.94,.94,1)}:{color:primary?(hover===id?menuColors.goldHover:menuColors.gold):menuColors.card}}
    onMouseEnter={()=>{if(!disabled)hover=id}} onMouseLeave={()=>{if(hover===id)hover=''}}
    onMouseDown={()=>{if(!disabled){fxSound('click');onClick()}}}>
    <Label value={art?'':text} color={primary?menuColors.ink:cream} fontSize={(primary?36:24)*s} textAlign="middle-center"
      uiTransform={{width:'100%',height:'100%',padding:{left:30*s,right:30*s},pointerFilter:'none'}} />
  </UiEntity>
}
function Copy({ text, s, height=38, color=cream, size=22 }: {text:string;s:number;height?:number;color?:Color4;size?:number}) {
  return <Label value={text} color={color} fontSize={size*s} textAlign="middle-center"
    uiTransform={{width:'100%',height:height*s,flexShrink:0,pointerFilter:'none'}} />
}
function Gap({s,n=12}:{s:number;n?:number}) {return <UiEntity uiTransform={{height:n*s,flexShrink:0,pointerFilter:'none'}}/>}

function Loading({s, hero=false, connecting=false, entering=false}:{s:number;hero?:boolean;connecting?:boolean;entering?:boolean}) {
  const save=getHeroSaveState()
  const load=getPreloadGroup(hero?heroGroupId(save.cid):PRELOAD_HUB)
  const known=!connecting&&!entering&&!!load&&load.total>0
  const progress=known?Math.max(0,Math.min(1,load!.progress)):0
  const retry=connecting&&save.waited>=20
  const slow=!hero&&!connecting&&!entering&&(load?.elapsed??0)>=15
  const label=entering?t('Entering the hall…'):connecting?t('Loading your champion…'):hero?t('Preparing your champion'):t('Preparing the hall')
  const detail=connecting?(retry?t('Still connecting. You can safely retry.'):t('Connecting to your saved champion')):
    entering?t('Getting everything ready'):hero?t('Preparing your equipment'):t('Preparing the fortress')
  const hall=getPreloadGroup(PRELOAD_HUB)
  const hallReady=!!hall&&hall.total>0&&hall.done===hall.total&&hall.stragglers.length===0
  return <UiEntity uiTransform={{width:700*s,height:264*s,padding:{top:24*s,left:40*s,right:40*s,bottom:20*s},flexDirection:'column',alignItems:'center',flexShrink:0,pointerFilter:'none'}} uiBackground={emberSheet}>
    <Copy text={label} s={s} size={28} height={49}/>
    <Gap s={s} n={12}/>
    <UiEntity uiTransform={{width:'100%',height:28*s,borderWidth:2*s,borderColor:gold,padding:4*s,flexShrink:0,pointerFilter:'none'}} uiBackground={{color:Color4.create(.035,.03,.02,1)}}>
      {known?<UiEntity uiTransform={{width:`${progress*100}%`,height:'100%',pointerFilter:'none'}} uiBackground={{color:gold}}/>:
        <UiEntity uiTransform={{positionType:'absolute',position:{left:`${((Date.now()%2400)/2400)*72}%`,top:4*s},width:'24%',height:16*s,pointerFilter:'none'}} uiBackground={{color:gold}}/>}
    </UiEntity>
    <Copy text={detail} s={s} height={46} size={20} color={muted}/>
    {retry?<Button id="title-retry" text={t('Retry connection')} onClick={retryHeroLoad} s={s} width={330} height={54}/>:
      slow?<Button id="title-skip-wait" text={t('Enter anyway')} onClick={()=>releasePreload(PRELOAD_HUB)} s={s} width={300} height={54}/>:
      <Copy text={known?`${load!.done} / ${load!.total} ${t('assets ready')}`:hallReady?t('Hall ready'):t('Please wait…')} s={s} color={hallReady?green:muted} height={42} size={19}/>}
  </UiEntity>
}

export function EmberTitleScreen({onUpdates}:{onUpdates:()=>void}) {
  const vp=uiViewport()
  // Position live controls in the approved 1600x900 artwork coordinate system.
  const bgScale=Math.max(vp.width/1600,vp.height/900)
  const bgX=(vp.width-1600*bgScale)/2, bgY=(vp.height-900*bgScale)/2
  const s=bgScale
  const width=470*s, x=Math.max(24,bgX+96*s), y=bgY+480*s
  const save=getHeroSaveState(), created=getPickerState().hasCreatedCharacter
  const looking=isTitleLooking(), ready=isTitleReady(), resuming=isTitleResuming()
  const unreachable=isHeroSaveUnreachable()
  const preparing=save.found&&!created&&!isSavedHeroReady()
  const language=LANGUAGES.find(l=>l.id===getLanguage())!
  const settings=getSettings()
  const play=()=>{page='start'; if(tutorialOfferRequired())startTutorial();else if(save.found&&!created)titleResumeSaved();else if(created)titleContinue();else titleBegin()}
  return <UiEntity uiTransform={wholeCanvas()} uiBackground={{color:Color4.create(.035,.03,.025,1)}}>
    <UiEntity uiTransform={{positionType:'absolute',position:{left:bgX,top:bgY},width:1600*bgScale,height:900*bgScale,pointerFilter:'none'}} uiBackground={{textureMode:'stretch',texture:{src:'images/ui/title-modern-v2/start.png'}}}/>
    <UiEntity uiTransform={{positionType:'absolute',position:{left:x,top:y},width,flexDirection:'column',alignItems:'center',pointerFilter:'none'}}>
      {page==='start'?<UiEntity uiTransform={{width:'100%',flexDirection:'column',alignItems:'center',pointerFilter:'none'}}>
        {!ready?<Loading s={s*.65}/>:looking?<Loading s={s*.65} connecting/>:resuming?<Loading s={s*.65} entering/>:preparing?<Loading s={s*.65} hero/>:
          unreachable&&!created?<UiEntity uiTransform={{width:470*s,height:264*s,padding:16*s,flexDirection:'column',alignItems:'center',pointerFilter:'none'}} uiBackground={emberSheet}>
            <Copy text={t("Can't reach the server.")} s={s} color={gold} size={26}/>
            <Copy text={t('Your saved champion is safe. Offline progress is not saved.')} s={s} height={58} size={20}/>
            <Button id="reconnect" text={t('Retry connection')} onClick={retryHeroLoad} s={s} width={380} height={60}/>
            <Gap s={s} n={6}/><Button id="offline" text={t('Play offline')} onClick={play} s={s} width={300} height={48}/>
          </UiEntity>:
          <UiEntity uiTransform={{width:'100%',height:188*s,flexDirection:'column',alignItems:'flex-start',pointerFilter:'none'}}>
            <Button id="play" text={t('Play')} onClick={play} primary s={s} width={470} height={98}/>
            <Gap s={s} n={14}/>
            <Button id="start-settings" text={t('Settings')} onClick={()=>{page='settings'}} s={s} width={410} height={76}/>
          </UiEntity>}
        <Gap s={s} n={30}/>
        <UiEntity uiTransform={{width:470*s,height:46*s,padding:10*s,borderWidth:1,borderColor:menuColors.line,flexDirection:'row',alignItems:'center'}} uiBackground={{color:menuColors.ink}}>
          <Label value={ready&&!looking&&!resuming&&!preparing&&!unreachable?'●  READY':'●  CONNECTING'} color={ready&&!looking&&!unreachable?green:gold} fontSize={17*s} uiTransform={{width:155*s,height:'100%'}}/>
          <Label value={ready&&!looking&&!unreachable?'Connected to Decentraland':'Preparing your adventure'} color={cream} fontSize={15*s} uiTransform={{flexGrow:1,height:'100%'}}/>
        </UiEntity>
      </UiEntity>:
      <UiEntity uiTransform={{positionType:'absolute',position:{left:520*s,top:-210*s},width:700*s,height:342*s,padding:{top:22*s,bottom:20*s,left:34*s,right:34*s},flexDirection:'column',alignItems:'center',pointerFilter:'none'}} uiBackground={emberSheet}>
        <Copy text={t(page==='settings'?'Settings':page==='language'?'Language':'Controls')} s={s} size={28} height={40}/>
        {page==='language'?<UiEntity uiTransform={{width:'100%',height:200*s,flexDirection:'row',flexWrap:'wrap',justifyContent:'center',pointerFilter:'none'}}>
          {LANGUAGES.map(l=><UiEntity key={l.id} uiTransform={{margin:4*s,pointerFilter:'none'}}><Button id={'lang-'+l.id} text={(l.id===language.id?'✓ ':'')+l.name} onClick={()=>{setLanguagePreference(l.id);page='start'}} s={s} width={185} height={54}/></UiEntity>)}
        </UiEntity>:page==='controls'?<UiEntity uiTransform={{width:'100%',height:200*s,flexDirection:'column',pointerFilter:'none'}}>
          <Copy text={vp.mobile?t('Use the joystick to move. Tap attacks and skills.'):t('WASD: Move   •   E: Light attack   •   F: Heavy attack')} s={s} height={64} size={20}/>
          <Copy text={vp.mobile?t('Tap a skill, then tap the ground to aim.'):t('Space: Block   •   Ctrl: Dodge   •   1–4: Skills')} s={s} height={64} size={20}/>
          <Copy text={t('Choose your skills in the hall.')} s={s} color={muted} height={48} size={18}/>
        </UiEntity>:<UiEntity uiTransform={{width:'100%',height:200*s,flexDirection:'column',alignItems:'center',pointerFilter:'none'}}>
          <Button id="camera" text={t('Camera')+': '+t(CAMERA_OPTIONS.find(o=>o.id===settings.camera)!.name)} onClick={()=>setCameraPreference(settings.camera==='crawler'?'native':'crawler')} s={s} width={530} height={54}/>
          <Gap s={s} n={6}/>
          <Button id="body" text={t('Character')+': '+t(settings.nativeAvatar?'My avatar':'Game hero')} onClick={()=>setNativeAvatar(!settings.nativeAvatar)} s={s} width={530} height={54}/>
          <Gap s={s} n={6}/>
          <UiEntity uiTransform={{flexDirection:'row',pointerFilter:'none'}}>
            <Button id="help" text={t('Controls')} onClick={()=>{page='controls'}} s={s} width={260} height={54}/>
            <Button id="updates" text={t('Updates')} onClick={onUpdates} s={s} width={260} height={54}/>
          </UiEntity>
        </UiEntity>}
        <Button id="title-back" text={t('Back')} onClick={()=>{page=page==='controls'?'settings':'start'}} s={s} width={260} height={52}/>
      </UiEntity>}
    </UiEntity>
    <UiEntity uiTransform={{positionType:'absolute',position:{right:30,bottom:44},pointerFilter:'none'}}>
      <Button id="language" text={language.name+'  ▾'} onClick={()=>{page='language'}} s={Math.min(s,1)} width={170} height={42}/>
    </UiEntity>
    <Label value={'v'+GAME_VERSION} color={muted} fontSize={12} textAlign="middle-right" uiTransform={{positionType:'absolute',position:{right:24,bottom:12},width:180,height:20,pointerFilter:'none'}}/>
  </UiEntity>
}
