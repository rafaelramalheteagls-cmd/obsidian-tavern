import { ensure } from '@tavern/core'

export const cast = {
  guide:{name:'Mira', description:'A ferrymaster who knows the hidden crossings.', revision:'guide-1'},
  traveler:{name:'Rowan', description:'A traveler mapping the river towns.', revision:'traveler-1'}
} as const

export type Cast={speaker:string;char:string;user:string;character:string;persona:string;version:string}

/** A chat without a character: who answers tells the story. The name of the player is the one `{{user}}` has without a persona. */
export function narrator(actor:string):Cast {
  ensure(actor === 'guide' || actor === 'traveler','unknown-actor')
  return {speaker:actor === 'guide'?'Narrator':'User',char:'Narrator',user:'User',character:'',persona:'',version:'narrator-1/traveler-1'}
}

export function project(actor:string):Cast {
  ensure(actor === 'guide' || actor === 'traveler','unknown-actor')
  return {speaker:cast[actor].name, char:cast.guide.name, user:cast.traveler.name,
    character:cast.guide.description, persona:cast.traveler.description,
    version:cast.guide.revision + '/' + cast.traveler.revision}
}
