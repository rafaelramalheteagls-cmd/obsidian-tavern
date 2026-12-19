import {useEffect,useRef,type ReactNode} from 'react'

export function Modal({title,close,children,workspace=false,busy=false,className}:{title:string;close:()=>void;children:ReactNode;workspace?:boolean;busy?:boolean;className?:string}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[])
  return <dialog ref={ref} className={workspace?'inspectorDialog':className} aria-label={title}
    onCancel={e=>{e.preventDefault();if(!busy)close()}}
    onClick={e=>{if(!busy&&e.target===ref.current)close()}}>
    {workspace?children:<div className="modalBody"><h2>{title}</h2>{children}</div>}
  </dialog>
}
