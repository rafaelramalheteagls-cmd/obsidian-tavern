// Messages between the app page and the host worker. The page sends what fetch would send to /api;
// the worker answers like the desktop server would (status, JSON or bytes, or NDJSON event lines).

export type HostCall={kind:'request';id:number;method:'GET'|'POST';url:string;type:string|null;body:ArrayBuffer|null}
  |{kind:'abort';id:number}
export type HostAnswer={kind:'ready'}|{kind:'failed';reason:string}
  |{kind:'response';id:number;status:number;type:string;headers:Record<string,string>;body:ArrayBuffer}
  |{kind:'stream';id:number}
  |{kind:'event';id:number;line:string}
  |{kind:'end';id:number}
