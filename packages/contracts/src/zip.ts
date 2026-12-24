// A small ZIP writer and reader for backups. Files stay in Blobs, so a large library never sits in memory at once.
// Only what backups need: no ZIP64, no encryption, stored or deflated entries.

const table=Uint32Array.from({length:256},(_,index)=>{
  let value=index
  for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1
  return value>>>0
})
export function crc32(bytes:Uint8Array){
  let crc=0xffffffff
  for(const byte of bytes)crc=table[(crc^byte)&255]!^(crc>>>8)
  return (crc^0xffffffff)>>>0
}
const limit=0xffffffff
const utf8=0x0800

async function deflate(bytes:Uint8Array<ArrayBuffer>){
  return new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))
}
async function inflate(packed:Uint8Array<ArrayBuffer>,size:number){
  const reader=new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const out=new Uint8Array(size)
  let used=0
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    if(used+value.length>size){await reader.cancel();throw Error('zip')}
    out.set(value,used)
    used+=value.length
  }
  if(used!==size)throw Error('zip')
  return out
}

export class ZipWriter{
  private parts:BlobPart[]=[]
  private directory:Uint8Array<ArrayBuffer>[]=[]
  private offset=0
  private readonly date:number
  private readonly time:number
  constructor(now=new Date()){
    this.date=(Math.max(0,now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate()
    this.time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1)
  }
  /** `packed` compresses the entry; images are already compressed. */
  async add(name:string,bytes:Uint8Array<ArrayBuffer>,packed:boolean){
    const body=packed?await new Response(await deflate(bytes)).blob():new Blob([bytes])
    const label=new TextEncoder().encode(name)
    const header=(central:boolean)=>{
      const start=central?46:30,out=new Uint8Array(start+label.length),view=new DataView(out.buffer)
      view.setUint32(0,central?0x02014b50:0x04034b50,true)
      let at=4
      const short=(value:number)=>{view.setUint16(at,value,true);at+=2}
      const long=(value:number)=>{view.setUint32(at,value,true);at+=4}
      if(central)short(20)
      short(20);short(utf8);short(packed?8:0);short(this.time);short(this.date)
      long(crc);long(body.size);long(bytes.length);short(label.length);short(0)
      if(central){short(0);short(0);short(0);long(0);long(this.offset)}
      out.set(label,start)
      return out
    }
    const crc=crc32(bytes)
    const local=header(false)
    this.directory.push(header(true))
    this.parts.push(local,body)
    this.offset+=local.length+body.size
    if(this.offset>limit||this.directory.length>=0xffff)throw Error('zip-size')
  }
  finish(type='application/zip'){
    const size=this.directory.reduce((sum,entry)=>sum+entry.length,0)
    if(this.offset+size>limit)throw Error('zip-size')
    const end=new DataView(new ArrayBuffer(22))
    end.setUint32(0,0x06054b50,true)
    end.setUint16(8,this.directory.length,true);end.setUint16(10,this.directory.length,true)
    end.setUint32(12,size,true);end.setUint32(16,this.offset,true)
    return new Blob([...this.parts,...this.directory,end.buffer],{type})
  }
}

type Entry={method:number;crc:number;packed:number;size:number;offset:number}
/** A file read piece by piece, for storage that cannot offer a Blob without loading everything. */
export type FileSource={size:number;read(from:number,to:number):Promise<Uint8Array<ArrayBuffer>>}
const sourceOf=(file:Blob|FileSource):FileSource=>file instanceof Blob?
  {size:file.size,read:async(from,to)=>new Uint8Array(await file.slice(from,to).arrayBuffer())}:file
export class ZipReader{
  private constructor(private file:FileSource,private entries:Map<string,Entry>){}
  static async open(input:Blob|FileSource){
    const file=sourceOf(input)
    const tail=await file.read(Math.max(0,file.size-22-0xffff),file.size),view=new DataView(tail.buffer)
    let end=tail.length-22
    while(end>=0&&view.getUint32(end,true)!==0x06054b50)end--
    if(end<0)throw Error('zip')
    const count=view.getUint16(end+10,true),size=view.getUint32(end+12,true),start=view.getUint32(end+16,true)
    if(start+size>file.size)throw Error('zip')
    const bytes=await file.read(start,start+size),list=new DataView(bytes.buffer)
    const entries=new Map<string,Entry>()
    for(let index=0,at=0;index<count;index++){
      if(at+46>bytes.length||list.getUint32(at,true)!==0x02014b50)throw Error('zip')
      const length=list.getUint16(at+28,true)
      const name=new TextDecoder().decode(bytes.subarray(at+46,at+46+length))
      entries.set(name,{method:list.getUint16(at+10,true),crc:list.getUint32(at+16,true),packed:list.getUint32(at+20,true),
        size:list.getUint32(at+24,true),offset:list.getUint32(at+42,true)})
      at+=46+length+list.getUint16(at+30,true)+list.getUint16(at+32,true)
    }
    return new ZipReader(file,entries)
  }
  /** The unpacked entry, checked against its size and checksum; throws when absent, damaged or over `most` bytes. */
  async read(name:string,most:number){
    const entry=this.entries.get(name)
    if(!entry||entry.size>most||entry.packed>most+1024)throw Error('zip')
    const head=new DataView((await this.file.read(entry.offset,Math.min(this.file.size,entry.offset+30))).buffer)
    if(head.byteLength<30||head.getUint32(0,true)!==0x04034b50)throw Error('zip')
    const start=entry.offset+30+head.getUint16(26,true)+head.getUint16(28,true)
    if(start+entry.packed>this.file.size)throw Error('zip')
    const body=await this.file.read(start,start+entry.packed)
    const bytes=entry.method===0?body:entry.method===8?await inflate(body,entry.size):undefined
    if(!bytes||bytes.length!==entry.size||crc32(bytes)!==entry.crc)throw Error('zip')
    return bytes
  }
}
