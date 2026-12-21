/**
 * Runs `attempt` again after each delay while it fails, then gives up with the last error.
 * Right after an update or a quick reopen, the previous WebView process can still hold the
 * OPFS access handles for a moment; opening the database again shortly after succeeds.
 */
export async function retrying<T>(attempt:(tries:number)=>Promise<T>,delays:readonly number[],
  wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))):Promise<T>{
  for(let tries=0;;tries++){
    try{return await attempt(tries)}catch(error){
      if(tries>=delays.length)throw error
      await wait(delays[tries]!)
    }
  }
}
/** About 10 seconds in all. */
export const openDelays=[200,400,800,1200,1600,2000,2000,2000] as const
