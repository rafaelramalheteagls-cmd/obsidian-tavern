import type {CredentialVault,GrantStore} from '@tavern/server/platform'

// Stand-ins until the Keystore vault and the native transport arrive. The app runs in demo mode:
// connections can be configured, but no key is stored, so no provider can be called.

/** Refuses to store keys; nothing is ever kept in web storage. */
export const unavailableVault:CredentialVault={
  async store(){throw Error('credential-storage')},
  async remove(){},
  async unlock(){throw Error('credential-unavailable')},
  has:()=>false,
  fingerprint(){throw Error('credential-unavailable')}
}

/** Access grants last for the app session only. */
export function sessionGrants():GrantStore{
  let saved:Uint8Array|null=null
  return {durable:false,load:()=>saved,save:data=>{saved=data.slice()},clear:()=>{saved=null}}
}
