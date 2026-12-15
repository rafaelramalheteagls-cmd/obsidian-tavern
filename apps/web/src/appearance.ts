import {appearanceFile,appearanceLibrary,readingStyle,themeIds,workspaceDefaults,
  type AppearanceFile,type AppearanceLibrary,type Palette,type ReadingStyle,type WorkspacePreferences} from '@tavern/contracts'
import type {CSSProperties} from 'react'

export const colorKeys=['narration','dialogue','italic','bold','player','speaker','background','panel','accent','border','foreground','muted'] as const
function theme(id:typeof themeIds[number],name:string,...colors:string[]){
  const palette=Object.fromEntries(colorKeys.map((key,i)=>[key,'#'+colors[i]]))
  return {id,...appearanceFile.parse({version:1,name,palette,reading:reading(workspaceDefaults)})}
}
export function reading({narrative,narrativeFont,narrativeSize,narrativeSpacing,showAvatars,showCampaignCovers}:ReadingStyle){
  return readingStyle.parse({narrative,narrativeFont,narrativeSize,narrativeSpacing,showAvatars,showCampaignCovers})
}
export const classic=theme('classic','Obsidian Classic','e0dce0','f4dfc9','ddc6b9','f5e5d5','d6cffa','f1c49e',
  '131419','1e1f25','efbc8e','595861','e9e5e1','aaa9b3')
export const builtins=[classic,
  theme('midnight','Midnight','d5e3fa','8fe9fd','bcb4fa','fafaff','aecaff','91ccff',
    '090f1d','131f33','78d6fa','466080','e1efff','adbed5'),
  theme('parchment','Parchment','382b24','8d3217','674266','201713','164c66','77361a',
    'f7efdc','fffaf0','913e18','9b8568','30271e','655648'),
  theme('arcane','Arcane','ede1ff','fbb5ef','b8d7ff','ffecb5','9ae3d1','d5b2ff',
    '181122','271d35','dbb4ff','745989','f3eaff','c3b5d1')
] as const
export const initialLibrary:AppearanceLibrary={active:'classic',profiles:[]}
export function applied(prefs:WorkspacePreferences){
  const library=prefs.appearance??initialLibrary
  return library.applied??builtins.find(item=>item.id===library.active)!.palette
}
export function classicSurfaces(palette:Palette){
  return colorKeys.slice(6).every(key=>palette[key]===classic.palette[key])
}
export function luminance(hex:string){
  const channel=(start:number)=>{
    const v=parseInt(hex.slice(start,start+2),16)/255
    return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4
  }
  return .2126*channel(1)+.7152*channel(3)+.0722*channel(5)
}
export function contrast(a:string,b:string){
  const x=luminance(a),y=luminance(b)
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)
}
export function paletteStyle(colors:Palette){
  return {...Object.fromEntries(colorKeys.map(key=>['--ink-'+key,colors[key]])),
    '--ink-on-accent':luminance(colors.accent)>.179?'#000000':'#ffffff',
    colorScheme:luminance(colors.background)>.179?'light':'dark'} as CSSProperties
}

export type Profile=AppearanceFile & {id:string}
export type AppearanceChange={appearance:AppearanceLibrary}&Partial<ReadingStyle>
export function applyProfile(library:AppearanceLibrary,id:string):AppearanceChange{
  const theme=builtins.find(p=>p.id===id)
  const item=theme??library.profiles.find(p=>p.id===id)
  if(!item)throw Error('missing-profile')
  return {appearance:appearanceLibrary.parse({active:id,profiles:library.profiles,...(theme?{}:{applied:item.palette})}),...item.reading}
}
export function saveProfile(library:AppearanceLibrary,profile:Profile):AppearanceChange{
  const profiles=library.profiles.filter(p=>p.id!==profile.id)
  if([...builtins,...profiles].some(p=>p.name.toLowerCase()===profile.name.toLowerCase()))throw Error('duplicate')
  return {appearance:appearanceLibrary.parse({...library,profiles:[...profiles,profile]})}
}
export function removeProfile(library:AppearanceLibrary,id:string):AppearanceChange{
  const profiles=library.profiles.filter(p=>p.id!==id)
  if(profiles.length===library.profiles.length)throw Error('missing-profile')
  return library.active===id?applyProfile({...library,profiles},classic.id):
    {appearance:appearanceLibrary.parse({...library,profiles})}
}
export const fileLimit=4096
export function parseAppearance(bytes:Uint8Array){
  if(bytes.byteLength>fileLimit)throw Error('size')
  return appearanceFile.parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)))
}
export function exportAppearance({version,name,palette,reading}:Profile){
  return JSON.stringify(appearanceFile.parse({version,name,palette,reading}),null,2)
}
