// Messages between the app page and the host worker. The page sends what fetch would send to /api;
// the worker answers like the desktop server would (status, JSON or bytes, or NDJSON event lines).

export type HostCall={kind:'request';id:number;method:'GET'|'POST';url:string;type:string|null;body:ArrayBuffer|null}
  |{kind:'abort';id:number}
  |{kind:'choice';choice:Choice}
  |{kind:'native-reply';id:number;value?:unknown;error?:string}
  |{kind:'native-event';event:NativeHttpEvent}
export type HostAnswer={kind:'ready'}|{kind:'trouble';trouble:Trouble}|{kind:'failed';reason:string}
  |{kind:'response';id:number;status:number;type:string;headers:Record<string,string>;body:ArrayBuffer}
  |{kind:'stream';id:number}
  |{kind:'event';id:number;line:string}
  |{kind:'end';id:number}
  |{kind:'native';id:number;method:NativeMethod;args:Record<string,unknown>}

/**
 * Why the library did not open. `blocked`: another page of the app still holds it. `unavailable`: it could not be read now.
 * `lost`: there was one and it is gone. `damaged`: it is there and cannot be read safely. `settings`: only the settings and
 * images are missing. `newer`: a newer version of the app wrote it.
 */
export type Trouble={kind:'blocked'|'unavailable'|'lost'|'damaged'|'settings'|'newer'|'space';detail:string
  /** From the note of the last start: 0 when unknown. */
  chats:number;opened:number
  /** Automatic copies that can be seen, and the date of the newest one. */
  copies:number;newest:string|null}
/** `fresh` starts an empty library beside what is there; `continue` opens the chats without their settings. */
export type Choice='fresh'|'continue'

// Native plugin calls the worker asks the page to make (Capacitor plugins live on the page).
export type NativeMethod='seal'|'open'|'resolve'|'request'|'cancel'
  |'copiesCheck'|'copiesKeep'|'copiesList'|'copiesBegin'|'copiesWrite'|'copiesEnd'|'copiesRead'|'copiesRemove'
  |'libraryTrace'|'libraryNote'|'libraryKeep'
/** Streamed provider response events from the native plugin, keyed by request id. */
export type NativeHttpEvent={id:string}&({kind:'head';status:number;retryAfter?:string}|{kind:'chunk';data:string}|{kind:'end'}
  |{kind:'error';code:string;headed:boolean})
