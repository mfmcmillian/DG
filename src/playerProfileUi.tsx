import { localXp } from './heroXp'
import { myPhase } from './party'
import { HUB } from './partyLookup'
import ReactEcs,{UiEntity,Label} from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { MenuAction,menuColors as c } from './menuUi'
import { uiViewport } from './uiScale'
import { localAddress } from './multiplayer'
import { playerDisplayName } from './heroNameTag'
import { ACHIEVEMENTS,allowed,FRAMES,PlayerProfile,reward } from './shared/playerProfile'
import { closePlayerProfile,ensureProfile,equipProfile,profileFor,profilePortraitUrl,profileTab,profileTarget,requestProfile,rewardNotice,dismissRewardNotice,setProfileTab,showPlayerProfile } from './playerProfile'
import { PROFILE_ATLAS,DUNGEON_FRAME_ATLAS,ASCENDANT_FRAME_ATLAS,ADVANCED_FRAME_ATLAS,advancedFrameIds,achievementArtwork } from './profileAssets'
import { presence } from './presence'
import { CHARACTERS } from './characterPicker'
let publicPreview=false
let filter='All',page=0,appearanceKind:'frame'|'title'|'background'='frame',selected='',lastTarget=''
// The frame, title or background picked on its tab (undefined: the one equipped). Its own variable because '' is a real choice: no title.
let picked:string|undefined=undefined
const backgroundSrc=(id:string)=>id==='champion'?'images/levels/fortress.jpg':'images/ui/kit/title-bg.jpg'
function uvs(tile:number,cols=3,rows=3){const x=tile%cols,y=Math.floor(tile/cols);return [x/cols,1-(y+1)/rows,x/cols,1-y/rows,(x+1)/cols,1-y/rows,(x+1)/cols,1-(y+1)/rows]}
function Art({tile,size,src=PROFILE_ATLAS,rows=3,locked=false}:{tile:number;size:number;src?:string;rows?:number;locked?:boolean}){
 return <UiEntity uiTransform={{width:size,height:size,flexShrink:0,pointerFilter:'none'}} uiBackground={{textureMode:'stretch',texture:{src},uvs:uvs(tile,3,rows),color:locked?Color4.create(0,0,0,1):Color4.White()}}/>
}
function BadgeArt({achievement,size,locked=false}:{achievement:typeof ACHIEVEMENTS[number];size:number;locked?:boolean}){
 const art=achievementArtwork(achievement.id)
 if(!art)return null
 return <UiEntity uiTransform={{width:size,height:size,flexShrink:0,alignItems:'center',justifyContent:'center',pointerFilter:'none',borderRadius:8}} uiBackground={{color:locked?Color4.create(.32,.36,.39,1):Color4.create(0,0,0,0)}}>
 <UiEntity uiTransform={{width:size,height:size/art.aspect,pointerFilter:'none'}} uiBackground={{textureMode:'stretch',texture:{src:art.src},uvs:uvs(art.tile,art.cols,art.rows),color:locked?Color4.create(0,0,0,1):Color4.White()}}/>
 </UiEntity>
}
function Text({value,size=20,height=32,color=c.white}:{value:string;size?:number;height?:number;color?:Color4}){
 return <Label value={value} fontSize={size} color={color} textAlign="middle-center" uiTransform={{width:'100%',height,flexShrink:0,pointerFilter:'none'}}/>
}
const dungeonTiles:Record<string,number>={fortress:0,pass:1,bog:2,crypt:3,coast:4}
function FrameArt({frame,size,locked=false}:{frame:string;size:number;locked?:boolean}){
 const f=FRAMES.find(x=>x.id===frame),realm=frame.replace('-prestige','')
 if(advancedFrameIds.includes(frame))return <Art tile={advancedFrameIds.indexOf(frame)} size={size} locked={locked} src={ADVANCED_FRAME_ATLAS} rows={2}/>
 if(realm in dungeonTiles)return <Art tile={dungeonTiles[realm]} size={size} locked={locked} src={frame.endsWith('-prestige')?ASCENDANT_FRAME_ATLAS:DUNGEON_FRAME_ATLAS} rows={2}/>
 // Generated frames have unequal padding; use measured bounds rather than equal grid cells.
 const bounds:Record<number,number[]>={0:[60,10,434,392],1:[440,0,818,400],2:[820,0,1214,414],3:[40,400,440,802]}
 const b=f?bounds[f.tile]:undefined
 if(!b)return null
 const [x0,y0,x1,y1]=b,atlas=1254
 const artW=size*(x1-x0)/Math.max(x1-x0,y1-y0),artH=size*(y1-y0)/Math.max(x1-x0,y1-y0)
 return <UiEntity uiTransform={{width:size,height:size,flexShrink:0,alignItems:'center',justifyContent:'center',pointerFilter:'none'}}>
 <UiEntity uiTransform={{positionType:'absolute',position:{left:(size-artW)/2,top:(size-artH)/2},width:artW,height:artH,pointerFilter:'none'}} uiBackground={{textureMode:'stretch',texture:{src:PROFILE_ATLAS},color:locked?Color4.create(0,0,0,1):Color4.White(),uvs:[x0/atlas,1-y1/atlas,x0/atlas,1-y0/atlas,x1/atlas,1-y0/atlas,x1/atlas,1-y1/atlas]}}/>
 </UiEntity>
}
export function ProfilePortrait({id,size=48,frame}:{id:string;size?:number;frame?:string}){
 const p=profileFor(id)?.data
 const equippedFrame=frame??p?.frame??'plain'
 const portraitSize=equippedFrame==='plain'?size:size*.72
 // Current champion portrait remains available locally even when remote artwork is unavailable.
 const cls=presence().find(x=>x.id===id)?.cls??''
 const portrait=profilePortraitUrl(id)||(CHARACTERS.find(x=>cls.startsWith(x.name))?.portrait??'images/characters/vanguard-idle.png')
 return <UiEntity uiTransform={{width:size,height:size,flexShrink:0,alignItems:'center',justifyContent:'center',pointerFilter:'none'}}>
 <UiEntity uiTransform={{width:portraitSize,height:portraitSize,pointerFilter:'none'}} uiBackground={{textureMode:'stretch',texture:{src:portrait}}}/>
 <UiEntity uiTransform={{positionType:'absolute',position:{left:0,top:0},width:size,height:size,pointerFilter:'none'}}><FrameArt frame={equippedFrame} size={size}/></UiEntity>
 </UiEntity>
}
export function ProfileLink({id,size=40}:{id:string;size?:number}){
 ensureProfile(id)
 return <UiEntity uiTransform={{width:size,height:size,flexShrink:0}} onMouseDown={()=>showPlayerProfile(id)}><ProfilePortrait id={id} size={size}/></UiEntity>
}
export function PlayerProfileUi(){
 if(lastTarget!==profileTarget){lastTarget=profileTarget;page=0;selected='';picked=undefined;filter='All';publicPreview=false}
 const v=uiViewport(),mobile=v.mobile
 // Leave the expanded desktop chat usable; the explorer does not always report its full width.
 const left=Math.max(mobile?12:390,v.reserved.left+12),right=Math.max(16,v.reserved.right+12)
 const top=Math.max(mobile?12:76,v.reserved.top+12),bottom=Math.max(16,v.reserved.bottom+12)
 const w=Math.min(v.width-left-right,1260),h=Math.min(v.height-top-bottom,790)
 const x=left+Math.max(0,(v.width-left-right-w)/2),y=top+Math.max(0,(v.height-top-bottom-h)/2)
 const own=profileTarget===localAddress()&&!publicPreview
 const state=profileFor(profileTarget),p=state?.data
 const button=(id:string,text:string,click:()=>void,width=160,disabled=false,primary=false)=><MenuAction id={'profile-'+id} text={text} width={width} height={44} scale={1} fontSize={18} disabled={disabled} primary={primary} onClick={click}/>
 const change=(changes:Partial<PlayerProfile>)=>{if(p&&own)equipProfile({...p,...changes})}
 const bodyH=h-146,leftW=mobile?210:Math.min(270,w*.24),rightW=w-leftW-68
 const featured=p?.featured.map(id=>ACHIEVEMENTS.find(a=>a.id===id)).filter((a):a is typeof ACHIEVEMENTS[number]=>!!a)??[]
 const tracked=own&&p&&(ACHIEVEMENTS.find(a=>a.id===p.tracked&&!p.earned[a.id])??ACHIEVEMENTS.find(a=>!p.earned[a.id]))
 const cols=mobile?3:4,rows=mobile?1:2,gridSize=cols*rows
 const list=p?ACHIEVEMENTS.filter(a=>filter==='All'||filter==='Earned'&&p.earned[a.id]||filter==='In progress'&&!p.earned[a.id]||filter==='Tracked'&&p.tracked===a.id):[]
 const pages=Math.max(1,Math.ceil(list.length/gridSize));if(profileTab==='Achievements')page=Math.min(page,pages-1)
 const badge=ACHIEVEMENTS.find(a=>a.id===selected)??list[0]??ACHIEVEMENTS[0]
 const choiceList=p?(appearanceKind==='frame'?FRAMES.map(f=>({id:f.id,name:f.name})):appearanceKind==='title'?[{id:'',name:'No title'},...ACHIEVEMENTS.filter(a=>a.title).map(a=>({id:a.title!,name:a.title!}))]:[{id:'hall',name:'Hall of Antrom'},{id:'champion',name:'Champion hall'}]):[]
 // Frames, titles and backgrounds are each a tab of their own, laid out as the badges are: a grid of cards, the picked one on the left.
 const choicePages=Math.max(1,Math.ceil(choiceList.length/gridSize));if(profileTab==='Appearance')page=Math.min(page,choicePages-1)
 const choices=choiceList.slice(page*gridSize,(page+1)*gridSize)
 const pick=p&&profileTab==='Appearance'?choiceList.find(x=>x.id===(picked??p[appearanceKind]))??choiceList[0]:undefined
 const pickFrom=pick&&ACHIEVEMENTS.find(a=>a[appearanceKind]===pick.id)
 const tabs:{id:string;text:string;tab:typeof profileTab;kind?:typeof appearanceKind}[]=[{id:'Profile',text:'Profile',tab:'Profile'},{id:'Achievements',text:'Badges',tab:'Achievements'},
 ...(own?[{id:'frame',text:'Frames',tab:'Appearance' as const,kind:'frame' as const},{id:'title',text:'Titles',tab:'Appearance' as const,kind:'title' as const},{id:'background',text:'Backgrounds',tab:'Appearance' as const,kind:'background' as const}]:[])]
 const tabW=Math.min(220,(w-36)/tabs.length-4)
 return <UiEntity uiTransform={{positionType:'absolute',position:{left:x,top:y},width:w,height:h,padding:18,flexDirection:'column',borderWidth:1,borderColor:c.goldLine,borderRadius:8}} uiBackground={{color:c.ink}}>
 <UiEntity uiTransform={{height:48,width:'100%',flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
 <Label value="ANTROM / PLAYER PROFILE" color={c.gold} fontSize={mobile?22:28} uiTransform={{width:w-230,height:48}}/>
 {button('back',publicPreview?'Edit profile':'Back',()=>{if(publicPreview)publicPreview=false;else closePlayerProfile()},130)}
 </UiEntity>
 <UiEntity uiTransform={{height:56,width:'100%',flexDirection:'row',justifyContent:'center',flexShrink:0}}>
 {tabs.map(t=><MenuAction key={t.id} id={'profile-tab-'+t.id} text={t.text} width={tabW} height={44} scale={1} fontSize={tabW<170?16:20} active={profileTab===t.tab&&(!t.kind||t.kind===appearanceKind)} onClick={()=>{setProfileTab(t.tab);if(t.kind)appearanceKind=t.kind;page=0;selected='';picked=undefined;filter='All'}}/>)}
 </UiEntity>
 {!p?<UiEntity uiTransform={{width:'100%',flexDirection:'column',alignItems:'center'}}><Text value={state?.error||'Loading your Antrom profile...'} height={80}/>{button('retry','Retry',()=>requestProfile(profileTarget))}</UiEntity>:
 <UiEntity uiTransform={{width:'100%',height:bodyH,flexDirection:'row',justifyContent:'space-between',flexShrink:0}}>
 <UiEntity uiTransform={{width:leftW,height:'100%',flexDirection:'column',alignItems:'center',padding:12,borderWidth:1,borderColor:c.goldLine}} uiBackground={{textureMode:'stretch',texture:{src:backgroundSrc(pick&&appearanceKind==='background'?pick.id:p.background)},color:Color4.create(.4,.4,.4,1)}}>
 {profileTab==='Achievements'?<UiEntity uiTransform={{width:'100%',flexDirection:'column',alignItems:'center'}}>
 <BadgeArt achievement={badge} size={mobile?70:165} locked={!p.earned[badge.id]}/>
 <Text value={badge.name} size={20} height={48}/>
 <Text value={p.earned[badge.id]?'Earned ✓':'Locked'} size={16} height={24} color={c.gold}/>
 <Text value={badge.goal} size={16} height={52}/>
 <Text value={Math.min(badge.target,badge.value(p))+' / '+badge.target} size={16} height={24}/>
 <Text value={'Reward: '+reward(badge)} size={15} height={48} color={c.gold}/>
 {own&&button('badge-action',p.earned[badge.id]?(p.featured.includes(badge.id)?'Remove featured':'Feature on profile'):(p.tracked===badge.id?'Tracking':'Track progress'),()=>change(p.earned[badge.id]?{featured:p.featured.includes(badge.id)?p.featured.filter(x=>x!==badge.id):[...p.featured,badge.id].slice(-3)}:{tracked:badge.id}),leftW-26,!!state?.busy)}
 </UiEntity>:pick?<UiEntity uiTransform={{width:'100%',flexDirection:'column',alignItems:'center'}}>
 <ProfilePortrait id={profileTarget} size={mobile?70:165} frame={appearanceKind==='frame'?pick.id:p.frame}/>
 <Text value={pick.name} size={20} height={48}/>
 <Text value={p[appearanceKind]===pick.id?'Equipped ✓':allowed(p,appearanceKind,pick.id)?'Unlocked':'Locked'} size={16} height={24} color={c.gold}/>
 <Text value={pickFrom?pickFrom.goal:'Always available'} size={16} height={52}/>
 <Text value={pickFrom?Math.min(pickFrom.target,pickFrom.value(p))+' / '+pickFrom.target:''} size={16} height={24}/>
 {button('equip',p[appearanceKind]===pick.id?'Equipped':allowed(p,appearanceKind,pick.id)?'Equip':'Locked',()=>change({[appearanceKind]:pick.id}),leftW-26,!allowed(p,appearanceKind,pick.id)||!!state?.busy||p[appearanceKind]===pick.id,true)}
 </UiEntity>:<UiEntity uiTransform={{width:'100%',flexDirection:'column',alignItems:'center'}}>
 <ProfilePortrait id={profileTarget} size={Math.min(leftW-30,bodyH-225)} frame={p.frame}/>
 <Text value={(state?.name||playerDisplayName(profileTarget)||'Adventurer').slice(0,22)} size={mobile?20:24} height={42}/>
 <Text value={p.title||'Adventurer of Antrom'} size={18} color={c.gold} height={44}/>
 <Text value={Object.keys(p.earned).length+' badges earned'} size={17}/>
 {own&&button('customize','Customize',()=>{setProfileTab('Appearance');page=0},leftW-30)}
 {own&&button('public','Public preview',()=>{publicPreview=true;setProfileTab('Profile')},leftW-30)}
 </UiEntity>}
 </UiEntity>
 <UiEntity uiTransform={{width:rightW,height:'100%',flexDirection:'column'}}>
 {profileTab==='Profile'?<UiEntity uiTransform={{width:'100%',height:'100%',flexDirection:'column'}}>
 <Text value="Featured badges" size={26} height={40}/>
 <UiEntity uiTransform={{width:'100%',height:mobile?132:220,flexDirection:'row',justifyContent:'space-around',flexShrink:0}}>
 {Array.from({length:3},(_,i)=>{const a=featured[i];return <UiEntity key={i} uiTransform={{width:rightW/3-10,height:'100%',flexDirection:'column',alignItems:'center',borderWidth:1,borderColor:c.goldLine}} uiBackground={{color:c.card}} onMouseDown={()=>{setProfileTab('Achievements');filter='All';selected=a?.id??'';page=0}}>
 {a?<BadgeArt achievement={a} size={Math.min(mobile?84:155,rightW/3-14)}/>:<Text value="+" height={mobile?84:155} size={36}/>}
 <Text value={a?.name??'Choose a badge'} size={mobile?16:20} height={42}/>
 </UiEntity>})}
 </UiEntity>
 {tracked?<UiEntity uiTransform={{width:'100%',flexGrow:1,flexDirection:'row',alignItems:'center',margin:{top:12},padding:12,borderWidth:1,borderColor:c.goldLine}} uiBackground={{color:c.card}}>
 {tracked.frame?<FrameArt frame={tracked.frame} size={mobile?92:140}/>:<BadgeArt achievement={tracked} size={mobile?92:140}/>}
 <UiEntity uiTransform={{flexGrow:1,flexBasis:0,minWidth:0,flexDirection:'column',alignItems:'center'}}>
 <Text value={own?'Next reward':'In progress'} size={20} color={c.gold} height={28}/>
 <Text value={reward(tracked)} size={mobile?18:23} height={36}/>
 <Text value={tracked.goal} size={mobile?16:18} height={44}/>
 <UiEntity uiTransform={{width:'90%',height:10}} uiBackground={{color:c.line}}><UiEntity uiTransform={{width:((100*Math.min(1,tracked.value(p)/tracked.target))+'%') as `${number}%`,height:'100%'}} uiBackground={{color:c.cyan}}/></UiEntity>
 <Text value={Math.min(tracked.target,tracked.value(p))+' / '+tracked.target} size={18} height={28}/>
 </UiEntity></UiEntity>:<Text value={own?"All current achievements earned!":p.clears+" dungeon clears / "+p.rescues+" qualifying revivals"} height={90}/>}
 </UiEntity>:profileTab==='Achievements'?<UiEntity uiTransform={{width:'100%',height:'100%',flexDirection:'column'}}>
 <UiEntity uiTransform={{width:'100%',height:48,flexDirection:'row',justifyContent:'space-between',flexShrink:0}}>
 {['All','In progress','Earned'].map(f=><MenuAction key={f} id={'badge-filter-'+f} text={f==='In progress'?'Locked':f} active={filter===f} width={rightW/3-6} height={44} scale={1} fontSize={18} onClick={()=>{filter=f;page=0;selected=''}}/>)}
 </UiEntity>
 <Text value={Object.keys(p.earned).length+' / '+ACHIEVEMENTS.length+' earned · Black silhouettes are not yet unlocked'} size={14} height={28}/>
 <UiEntity uiTransform={{width:'100%',height:bodyH-126,flexDirection:'column',flexShrink:0}}>
 {Array.from({length:rows},(_,row)=><UiEntity key={row} uiTransform={{width:'100%',height:(bodyH-126)/rows,flexDirection:'row',flexShrink:0}}>
 {list.slice(page*gridSize+row*cols,page*gridSize+(row+1)*cols).map(a=>{const earned=!!p.earned[a.id],cw=rightW/cols-8,ch=(bodyH-126)/rows-8;return <UiEntity key={a.id} uiTransform={{width:cw,height:ch,margin:{right:8,bottom:8},padding:6,flexDirection:'column',alignItems:'center',justifyContent:'center',flexShrink:0,borderRadius:8,borderWidth:2,borderColor:badge.id===a.id?c.gold:c.line}} uiBackground={{color:c.card}} onMouseDown={()=>selected=a.id}>
 <BadgeArt achievement={a} size={Math.max(40,Math.min(cw-16,ch-80,140))} locked={!earned}/>
 <Text value={a.name} size={16} height={44}/>
 <Text value={earned?'Earned ✓':Math.min(a.target,a.value(p))+' / '+a.target} size={15} height={24} color={earned?c.gold:c.muted}/>
 {!earned&&<UiEntity uiTransform={{width:'80%',height:5,flexShrink:0}} uiBackground={{color:c.line}}><UiEntity uiTransform={{width:`${Math.min(1,a.value(p)/a.target)*100}%`,height:'100%'}} uiBackground={{color:c.cyan}}/></UiEntity>}
 </UiEntity>})}</UiEntity>)}
 </UiEntity>
 {!list.length&&<Text value="No badges in this filter. Choose All to explore the collection." height={90}/>}
 <UiEntity uiTransform={{height:46,width:'100%',flexDirection:'row',justifyContent:'space-between',margin:{top:4}}}>
 {button('prev','Previous',()=>page--,120,page===0)}<Label value={(page+1)+' / '+pages} color={c.white} fontSize={18} uiTransform={{width:90,height:44}}/>{button('next','Next',()=>page++,120,page+1>=pages)}
 </UiEntity></UiEntity>:
 <UiEntity uiTransform={{width:'100%',height:'100%',flexDirection:'column'}}>
 <Text value={choiceList.filter(x=>allowed(p,appearanceKind,x.id)).length+' / '+choiceList.length+' unlocked · Select one to preview it'} size={14} height={28}/>
 <UiEntity uiTransform={{width:'100%',height:bodyH-78,flexDirection:'column',flexShrink:0}}>
 {Array.from({length:rows},(_,row)=><UiEntity key={row} uiTransform={{width:'100%',height:(bodyH-78)/rows,flexDirection:'row',flexShrink:0}}>
 {choices.slice(row*cols,(row+1)*cols).map(item=>{const unlocked=allowed(p,appearanceKind,item.id),equipped=p[appearanceKind]===item.id,a=ACHIEVEMENTS.find(a=>a[appearanceKind]===item.id),cw=rightW/cols-8,ch=(bodyH-78)/rows-8,art=Math.max(40,Math.min(cw-16,ch-80,140));return <UiEntity key={appearanceKind+':'+item.id} uiTransform={{width:cw,height:ch,margin:{right:8,bottom:8},padding:6,flexDirection:'column',alignItems:'center',justifyContent:'center',flexShrink:0,borderRadius:8,borderWidth:2,borderColor:pick?.id===item.id?c.gold:c.line}} uiBackground={{color:c.card}} onMouseDown={()=>{picked=item.id}}>
 <UiEntity uiTransform={{width:art,height:art,flexShrink:0,alignItems:'center',justifyContent:'center',pointerFilter:'none'}}>
 {appearanceKind==='frame'?<FrameArt frame={item.id} size={art} locked={!unlocked}/>:appearanceKind==='title'?(a?<BadgeArt achievement={a} size={art} locked={!unlocked}/>:null):<UiEntity uiTransform={{width:art,height:art,pointerFilter:'none'}} uiBackground={{textureMode:'stretch',texture:{src:backgroundSrc(item.id)},color:unlocked?Color4.White():Color4.create(.2,.2,.2,1)}}/>}
 </UiEntity>
 <Text value={item.name} size={16} height={44}/>
 <Text value={equipped?'Equipped ✓':unlocked?'Unlocked':a?Math.min(a.target,a.value(p))+' / '+a.target:'Locked'} size={15} height={24} color={unlocked?c.gold:c.muted}/>
 {!unlocked&&a&&<UiEntity uiTransform={{width:'80%',height:5,flexShrink:0}} uiBackground={{color:c.line}}><UiEntity uiTransform={{width:`${Math.min(1,a.value(p)/a.target)*100}%`,height:'100%'}} uiBackground={{color:c.cyan}}/></UiEntity>}
 </UiEntity>})}</UiEntity>)}
 </UiEntity>
 <UiEntity uiTransform={{height:46,width:'100%',flexDirection:'row',justifyContent:'space-between',margin:{top:4}}}>
 {button('appearance-prev','Previous',()=>page--,120,page===0)}<Label value={(page+1)+' / '+choicePages} color={c.white} fontSize={18} uiTransform={{width:90,height:44}}/>{button('appearance-next','Next',()=>page++,120,page+1>=choicePages)}
 </UiEntity></UiEntity>}
 </UiEntity>
 </UiEntity>}
 {state?.error&&p&&<UiEntity uiTransform={{positionType:'absolute',position:{left:20,bottom:4},width:w-40,height:36,flexDirection:'row',alignItems:'center'}} uiBackground={{color:c.ink}}><Label value={state.error} color={c.coral} fontSize={16} uiTransform={{flexGrow:1,height:32}}/>{button('retry-save','Retry',()=>requestProfile(profileTarget),100)}</UiEntity>}
 </UiEntity>
}
export function ProfileRewardToast(){
 if(myPhase()!==HUB||localXp().levelUp||profileTarget||!rewardNotice||Date.now()>rewardNotice.until)return null
 const a=ACHIEVEMENTS.find(a=>a.id===rewardNotice!.ids[0]);if(!a)return null
 const w=Math.min(460,uiViewport().width*.8)
 return <UiEntity key="achievement-toast" uiTransform={{positionType:'absolute',position:{left:(uiViewport().width-w)/2,top:220},width:w,height:132,flexDirection:'row',alignItems:'center',padding:14,borderRadius:10,borderWidth:1,borderColor:c.goldLine,pointerFilter:'block'}} uiBackground={{color:c.ink}}>
 <BadgeArt achievement={a} size={76}/>
 <UiEntity uiTransform={{width:w-150,height:104,flexDirection:'column',margin:{left:10},flexShrink:0}}>
 <Text value="Achievement unlocked" size={16} color={c.gold} height={24}/>
 <Text value={a.name} size={22} height={40}/>
 <MenuAction id="achievement-view" text="View achievement" width={210} height={34} scale={1} fontSize={16} onClick={()=>{dismissRewardNotice();showPlayerProfile();setProfileTab('Achievements')}}/>
 </UiEntity>
 <UiEntity uiTransform={{positionType:'absolute',position:{right:8,top:8},width:36,height:36,pointerFilter:'block'}} onMouseDown={dismissRewardNotice} uiBackground={{color:c.ink}}>
 <Label value="X" fontSize={20} color={c.white} textAlign="middle-center" uiTransform={{width:36,height:36,pointerFilter:'none'}}/>
 </UiEntity>
 </UiEntity>
}
