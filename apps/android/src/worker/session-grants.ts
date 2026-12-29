import type {GrantStore} from '@tavern/server/platform'

// Access grants are kept for the app session only until a Keystore-backed grant store exists.
// The owner is asked again after the app restarts; nothing is weakened by forgetting a grant.

/** Access grants last for the app session only. */
export function sessionGrants():GrantStore{
  let saved:Uint8Array|null=null
  return {durable:false,load:async()=>saved,save:data=>{saved=data.slice()},clear:()=>{saved=null},settled:async()=>{}}
}
