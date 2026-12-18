const privateKeys=new Set([
  'privatenotes','private','appdata','localstate','workspace','library','collections','chats','chat','chatmetadata','conversation','conversations','session','sessions',
  'snapshots','attempts','userpersonas','persona','personas','credentials','credential','credentialref','authorization','proxyauthorization',
  'apikey','apikeys','keysecret','accesstoken','refreshtoken','authtoken','token','bearertoken','accesskey','privatekey','password','secret','secrets',
  'headers','xapikey','proxykey','accesstokens','apikeyvalue','bearer','liveaccess','liveauthorization','authorizationgrant','providerauth','providerprofile','providerprofiles','providercredentials',
  'csrf','pairingcode','reasoning','reasoningcontent','chainofthought','sourceid','assetid','favorite','fav'
])
const scriptKeys=new Set(['regexscripts','scripts','script','executable','javascript','lua','commands','shell','autocommands','autorun','jsscripts'])
const secretText=/(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\bBearer\s+[A-Za-z0-9._~+/-]{8,}|\b(?:sk-(?:proj-)?|nvapi-|gh[pousr]_|github_pat_|xox[baprs]-)[A-Za-z0-9_-]{12,}|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|[?&](?:api[_-]?key|token|access[_-]?token|secret|password)=[^ &#]+|https?:\/\/[^/\s:@]+:[^/\s@]+@)/i

// A PEM block can span lines. Leave its handling to the whole-field safety check.
export function redactPrivateFragments(value:string){
  if(/-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(value))return '[redacted]'
  return value.replace(new RegExp(secretText.source,'gi'),'[redacted]')
}

export function privateJsonText(value:string){return secretText.test(value)}
export function privateJsonKey(value:string){
  return privateKeys.has(value.toLowerCase().replace(/[^a-z0-9]/g,''))||privateJsonText(value)
}
export function scriptJsonKey(value:string){return scriptKeys.has(value.toLowerCase().replace(/[^a-z0-9]/g,''))}
