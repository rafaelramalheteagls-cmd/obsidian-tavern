/**
 * The system Back button, asked by MainActivity. Closes the topmost open dialog through its own cancel
 * event, so a busy dialog stays open and unsaved edits still ask, else an open side drawer. Returns
 * false when nothing was open, and the app then leaves as usual. Self-contained: the browser test
 * runs this same function in the page.
 */
export function goBack(){
  const open=document.querySelectorAll<HTMLDialogElement>('dialog:modal')
  if(open.length){
    // Everything behind the topmost modal is inert, so any point hits it or its backdrop.
    const top=document.elementFromPoint(0,0)?.closest<HTMLDialogElement>('dialog:modal')??open[open.length-1]!
    // Answered first: a confirmation blocks the page, and MainActivity would take that for a hung page.
    setTimeout(()=>{if(top.open&&top.dispatchEvent(new Event('cancel',{cancelable:true})))top.close()})
    return true
  }
  // The workspace answers this event when a drawer is open.
  return !window.dispatchEvent(new Event('tavernback',{cancelable:true}))
}
