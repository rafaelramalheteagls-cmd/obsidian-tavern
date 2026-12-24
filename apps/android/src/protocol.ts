// Messages between the app page and the host worker. The page sends what fetch would send to /api;
// the worker answers like the desktop server would (status, JSON or bytes, or NDJSON event lines).

export type HostCall={kind:'request';id:number;method:'GET'|'POST';url:string;type:string|null;body:ArrayBuffer|null}
  |{kind:'abort';id:number}
  |{kind:'native-reply';id:number;value?:unknown;error?:string}
  |{kind:'native-event';event:NativeHttpEvent}
export type HostAnswer={kind:'ready'}|{kind:'failed';reason:string}
  |{kind:'response';id:number;status:number;type:string;headers:Record<string,string>;body:ArrayBuffer}
  |{kind:'stream';id:number}
  |{kind:'event';id:number;line:string}
  |{kind:'end';id:number}
  |{kind:'native';id:number;method:NativeMethod;args:Record<string,unknown>}

// Native plugin calls the worker asks the page to make (Capacitor plugins live on the page).
export type NativeMethod='seal'|'open'|'resolve'|'request'|'cancel'
  |'copiesCheck'|'copiesKeep'|'copiesList'|'copiesBegin'|'copiesWrite'|'copiesEnd'|'copiesRead'|'copiesRemove'
/** Streamed provider response events from the native plugin, keyed by request id. */
export type NativeHttpEvent={id:string}&({kind:'head';status:number;retryAfter?:string}|{kind:'chunk';data:string}|{kind:'end'}
  |{kind:'error';code:string;headed:boolean})
