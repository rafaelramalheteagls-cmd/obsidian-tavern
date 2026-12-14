import {connection,type Catalog,type Connection} from '@tavern/contracts'
import {api} from './api.ts'

export type SavedConnection=Catalog['profiles'][number]

export function connectionSettings({credentialRef:_reference,provisioned:_present,...settings}:SavedConnection):Connection{
  return settings
}

export function sameConnectionSettings(left:Connection,right:Connection){
  return JSON.stringify(connection.parse(left))===JSON.stringify(connection.parse(right))
}

export function saveConnectionSettings(settings:unknown){
  // Normalize undefined fields exactly as the existing JSON request does before validating.
  return api<Catalog>('connections',connection.parse(JSON.parse(JSON.stringify(settings))))
}
