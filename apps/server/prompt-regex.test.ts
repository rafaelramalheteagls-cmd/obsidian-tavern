import {createHash,randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {beforeAll,expect,test} from 'vitest'
import {decodeObsidianPreset} from '@tavern/compatibility'
import type {Json,Message,Mode,PresetRevision} from '@tavern/core'
import type {View} from '@tavern/contracts'
import {MemoryRepository} from '@tavern/database'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'
import {closing,fullNexus,opening,prose} from '../../test/fixtures/omp.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {createHost} from './src/host.ts'
import {Narrative} from './src/index.ts'
import {LorebookStudio} from './src/lorebooks.ts'
import type {RegexSandbox} from './src/platform.ts'
import {prepareGeneration,primeGeneration,requireDispatchable} from './src/prepare-generation.ts'
import {PresetLibrary} from './src/presets.ts'
import {nodeRegexSandbox} from './src/regex-sandbox.ts'
import {warmRegexWorker} from './src/regex-service.ts'

beforeAll(async()=>{expect(await warmRegexWorker(30_000,nodeRegexSandbox)).toBe(true)},60_000)

const owner='tester'
const rule=(extra:object):Json=>({id:randomUUID(),scriptName:'Rule',findRegex:'/lamp/g',replaceString:'star',trimStrings:[],placement:[2],
  disabled:false,markdownOnly:false,promptOnly:true,runOnEdit:false,substituteRegex:0,minDepth:null,maxDepth:null,...extra}) as Json
const withRules=(rules:Json[],preset=literalPreset()):PresetRevision=>({...preset,source:{...preset.source,extensions:{regex_scripts:rules}}})

function setup(preset:PresetRevision,options:{character?:string;group?:string[]}={}){
  const repo=new MemoryRepository(),app=new Narrative(repo,Date.now,true),library=new PresetLibrary(repo)
  library.save('Synthetic',preset)
  const characters=new CharacterLibraryService(repo,()=>false)
  const card=(name:string)=>characters.save({fields:{kind:'character',name,description:name+' tends the quay.',personality:'',scenario:'',
    firstMessage:'',alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',
    creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]}).revision.id
  const members=(options.group??(options.character?[options.character]:[])).map(card)
  const branch=app.createSession(owner,{key:'chat',title:'Harbor',presetFree:true,...(members[0]?{characterRevision:members[0]}:{}),
    ...(options.group?{group:members.map(revision=>({revision}))}:{})})
  library.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,strategy:'native',order:preset.orders[0]!.id})
  const settings=gatewaySettings(captureGateway([]))
  const command=(mode:Mode,text:string)=>({key:randomUUID(),mode,text,guard:app.view(branch).guard,configuration:app.view(branch).configuration!.id})
  const prepare=async(text='',mode:Mode='normal',sandbox:RegexSandbox=nodeRegexSandbox)=>{
    const input=[owner,command(mode,text),settings] as const
    await primeGeneration(sandbox,app,...input)
    return prepareGeneration(app,...input)
  }
  const texts=async(text='',mode:Mode='normal')=>(await prepare(text,mode)).inspection.messages.map(message=>message.content)
  const say=async(text:string,answer:string)=>{
    const id=app.execute(owner,(await prepare(text)).command)
    app.finish(owner,id,answer,'stop')
    app.execute(owner,{op:'accept',key:randomUUID(),attempt:id})
  }
  return {repo,app,branch,settings,command,prepare,texts,say}
}
const diagnostics=async(chat:ReturnType<typeof setup>,text='A lamp.',sandbox=nodeRegexSandbox)=>(await chat.prepare(text,'normal',sandbox)).inspection.diagnostics

test('prompt rules change what the model reads by speaker and depth, and never the saved chat',async()=>{
  const chat=setup(withRules([rule({minDepth:2}),rule({findRegex:'quay',replaceString:'QUAY',placement:[1],maxDepth:1}),
    rule({findRegex:'/bell/g',replaceString:'HIDDEN',markdownOnly:true,promptOnly:false}),rule({findRegex:'/bell/g',disabled:true})]))
  await chat.say('Old lamp at the quay.','A lamp and a bell.')
  await chat.say('Second lamp.','Newer lamp.')
  const texts=await chat.texts('Third quay lamp.')
  expect(texts).toEqual(expect.arrayContaining(['Old lamp at the quay.','A star and a bell.','Newer lamp.','Third QUAY lamp.']))
  expect(chat.app.view(chat.branch).history.map(row=>row.text)).toEqual(['Old lamp at the quay.','A lamp and a bell.','Second lamp.','Newer lamp.'])
  // A new version of the last reply leaves that reply out, so the earlier one is only one message back.
  expect(await chat.texts('','regenerate')).toEqual(expect.arrayContaining(['A lamp and a bell.','Second lamp.']))
})

test('replacements follow SillyTavern: groups, trims, names, and rules for the message itself first',async()=>{
  const chat=setup(withRules([
    rule({findRegex:'/B/g',replaceString:'C',placement:[1]}),
    rule({findRegex:'/a/g',replaceString:'B',placement:[1],promptOnly:false,minDepth:50}),
    rule({findRegex:'/<(?<word>[a-z]+)-x(y)?>/g',replaceString:'[$1|$<word>|$2|$9|{{match}}|{{USER}}|$]',trimStrings:['l'],placement:[1]}),
    rule({findRegex:'{{char}}?',replaceString:'someone',substituteRegex:2,placement:[1]})
  ]),{character:'Mr. (Vox)?'})
  const texts=await chat.texts('a <hello-x> Mr. (Vox)?? Mr. Vox')
  const user=chat.app.view(chat.branch).persona?.revision.fields.name??'User'
  // Trims also apply to the whole match when a rule asks for it.
  expect(texts).toContain('C [heo|heo|||<heo-x>|'+user+'|$] someone? Mr. Vox')
})

test('an emptied message is left out without moving depth prompts, and a continued reply counts as depth -1',async()=>{
  const chat=setup(withRules([rule({findRegex:'/^Second.*$/',replaceString:'',placement:[1]}),rule({minDepth:0})]))
  await chat.say('First.','A lamp.')
  await chat.say('Second.','Last lamp.')
  const messages=(await chat.prepare('','continue')).inspection.messages
  const history=messages.map(message=>message.content).filter(text=>['First.','A lamp.','A star.','Second.'].includes(text)||/^Last/.test(text))
  expect(history).toEqual(['First.','A star.','Last lamp.'])
  expect(chat.app.view(chat.branch).history.at(-1)!.text).toBe('Last lamp.')
  // Nothing left to continue.
  const empty=setup(withRules([rule({findRegex:'/^.*$/',replaceString:'',minDepth:-1})]))
  await empty.say('First.','A lamp.')
  expect((await empty.prepare('','continue')).inspection).toMatchObject({dispatchEligible:false,diagnostics:[{code:'missing-continue-prefix'}]})
})

test('lorebook entries take their own rules, and keys search the text the model will read',async()=>{
  const chat=setup(withRules([rule({findRegex:'/lamp/g',replaceString:'beacon',placement:[1]}),
    rule({findRegex:'/keeper/g',replaceString:'warden',placement:[5]}),rule({findRegex:'/^Drop.*/',replaceString:'',placement:[5]}),
    rule({findRegex:'/deep/g',replaceString:'DEEP',placement:[5],minDepth:3})]))
  const studio=new LorebookStudio(chat.repo),target={kind:'session',id:chat.branch}
  const saved=studio.save({name:'Beacon',entries:[
    {keys:['beacon'],enabled:true,order:9,content:'The keeper is deep asleep.'},{keys:['beacon'],enabled:true,order:8,content:'Drop this.'},
    {keys:['beacon'],enabled:true,order:7,content:'A deep channel.',position:'at-depth',depth:4},
    {keys:['lamp'],enabled:true,order:6,content:'Never.'}]})
  const pins=[{book:saved.summary.id,revision:saved.revision}]
  for(const runtime of [undefined,true])studio.bind({...target,pins,expectedRevision:studio.binding(target).revision,runtime})
  const texts=await chat.texts('A lamp.')
  // Depth limits only concern entries placed at a depth.
  expect(texts).toEqual(expect.arrayContaining(['A beacon.','The warden is DEEP asleep.','A DEEP channel.']))
  expect(texts.join()).not.toMatch(/Drop|Never/)
})

test('in a group the rule reads the message, and the speaker name is added after it',async()=>{
  const chat=setup(withRules([rule({findRegex:'/^A lamp/',replaceString:'One star'})]),{group:['Mira','Rowan']})
  await chat.say('Hello.','A lamp.')
  expect(await chat.texts('And you?')).toContain('Mira: One star.')
})

test('a rule that cannot run is skipped with a notice; one that runs away blocks the reply and says why',async()=>{
  for(const extra of [{replaceString:'{{random::a::b}}'},{findRegex:'/lamp/y'},{findRegex:'/(/'},{findRegex:'/open'},{substituteRegex:7}]){
    const chat=setup(withRules([rule({...extra,placement:[1]}),rule({placement:[1]})]))
    for(let run=0;run<2;run++){
      const {inspection}=await chat.prepare('A lamp.')
      expect(inspection.diagnostics).toEqual([{code:'prompt-regex-skipped',severity:'limited'}])
      expect(inspection.messages.map(message=>message.content)).toContain('A star.')
    }
  }
  const chat=setup(withRules([rule({placement:[1]})])),stuck:RegexSandbox={run:async()=>'timeout'}
  const {inspection}=await chat.prepare('A slow lamp.','normal',stuck)
  expect(inspection).toMatchObject({dispatchEligible:false,messages:[],diagnostics:[{code:'prompt-regex-failed',severity:'blocked'}]})
  expect(()=>requireDispatchable(inspection)).toThrow('compilation-blocked')
  // The next attempt runs again.
  expect(await chat.texts('A slow lamp.')).toContain('A slow star.')
  // Without the sandbox step nothing is sent unchanged.
  expect(prepareGeneration(chat.app,owner,chat.command('normal','Unseen lamp.'),chat.settings).inspection.diagnostics)
    .toEqual([{code:'prompt-regex-pending',severity:'blocked'}])
})

test('a runaway rule stops after a bounded wait, however long the history is',async()=>{
  const chat=setup(withRules([rule({findRegex:'/(a+)+$/',replaceString:'',placement:[1,2]})])),runaway='a'.repeat(60)+'!'
  for(let turn=0;turn<8;turn++){
    const id=chat.app.execute(owner,{op:'begin',...chat.command('normal',turn+runaway)} as never)
    chat.app.finish(owner,id,turn+' '+runaway,'stop')
    chat.app.execute(owner,{op:'accept',key:randomUUID(),attempt:id})
  }
  let runs=0
  const counted:RegexSandbox={run:(payload,options)=>{runs++;return nodeRegexSandbox.run(payload,{...options,deadline:performance.now()+400})}}
  expect(await diagnostics(chat,'Next.',counted)).toEqual([{code:'prompt-regex-failed',severity:'blocked'}])
  expect(runs).toBe(2)
},20_000)

test('long histories run in few batches, results are reused and one oversized text fails alone',async()=>{
  const chat=setup(withRules([rule({placement:[1,2]})]))
  let runs=0
  const counted:RegexSandbox={run:(...input)=>{runs++;return nodeRegexSandbox.run(...input)}}
  for(let turn=0;turn<12;turn++)await chat.say('Turn '+turn+' lamp.','lamp '.repeat(400)+turn)
  await chat.prepare('Next lamp.','normal',counted)
  expect(runs).toBe(1)
  await chat.prepare('Next lamp.','normal',counted)
  expect(runs).toBe(1)
  // A sandbox that refuses groups still finishes, one text at a time.
  const picky:RegexSandbox={run:async(payload,options)=>JSON.parse(payload).texts.length>1?{text:'{"failure":"budget-exceeded"}'}:nodeRegexSandbox.run(payload,options)}
  const other=setup(withRules([rule({replaceString:'moon',placement:[1,2]})]))
  await other.say('One lamp.','Two lamp.')
  expect(await diagnostics(other,'Three lamp.',picky)).toEqual([])
})

test('the host runs the rules before previews, comparisons and a reply',async()=>{
  const chat=setup(withRules([rule({placement:[1]})]))
  const host=createHost(chat.repo,{transport:nodeTransport,regex:nodeRegexSandbox}),session=host.pair(owner)
  const call=(method:'GET'|'POST',path:string,body?:unknown)=>host.dispatch({method,path,session:()=>session,body})
  type Seen={messages:Message[];diagnostics?:{severity:string}[]}
  const read=(result:unknown)=>(result as Seen).messages.map(message=>message.content)
  try{
    expect(read(await call('POST','/inspect/preview',chat.command('normal','Preview lamp.')))).toContain('Preview star.')
    const {guard}=chat.app.view(chat.branch)
    const compared=await call('POST','/inspect/compare',{...guard,text:'Compared lamp.',left:{mode:'normal'},right:{mode:'normal',strategy:'compatibility'}})
    expect(JSON.stringify(compared)).not.toContain('prompt-regex')
    await host.dispatch({method:'POST',path:'/generate',session:()=>session,body:chat.command('normal','Sent lamp.'),
      open:()=>({closed:false,async write(){},end(){}})})
    const view=await call('GET','/chats/'+chat.branch) as View
    expect(JSON.stringify(view)).toContain('Sent lamp.')
    expect(JSON.stringify(view)).not.toContain('Sent star.')
    expect(read(await call('GET','/inspect/'+chat.branch))).toContain('Sent star.')
    expect(await call('GET','/budget/'+chat.branch)).toMatchObject({contextLimit:expect.any(Number)})
  }finally{await host.close()}
})

const reference=process.env.TAVERN_ENGINE_REFERENCE
test.skipIf(!reference)('the original preset archives older trackers from the prompt once its rule is on',async()=>{
  const source=JSON.parse(readFileSync(reference!,'utf8'))
  const archive=source.extensions.regex_scripts.find((item:{promptOnly:boolean})=>item.promptOnly)
  archive.disabled=false
  const bytes=new TextEncoder().encode(JSON.stringify(source))
  const chat=setup(decodeObsidianPreset(bytes,{preset:'original',revision:'original-v1',sha256:createHash('sha256').update(bytes).digest('hex')}))
  const reply=(turn:number)=>[opening,prose+' '+turn,fullNexus,closing].join('\n\n')
  const settings={...chat.settings,contextLimit:100000}
  for(let turn=0;turn<5;turn++){
    const id=chat.app.execute(owner,{op:'begin',...chat.command('normal','Go on '+turn)} as never)
    chat.app.finish(owner,id,reply(turn),'stop')
    chat.app.execute(owner,{op:'accept',key:randomUUID(),attempt:id})
  }
  const input=[owner,chat.command('normal','And now?'),settings] as const
  await primeGeneration(nodeRegexSandbox,chat.app,...input)
  const {inspection}=prepareGeneration(chat.app,...input)
  expect(inspection.diagnostics?.filter(item=>item.severity==='blocked')).toEqual([])
  const replies=(inspection.messages as Message[]).filter(message=>message.role==='assistant'&&message.content.includes(prose))
  // Independent expectation: the rule as plain JavaScript, on replies six or more messages back.
  const last=archive.findRegex.lastIndexOf('/'),find=new RegExp(archive.findRegex.slice(1,last),archive.findRegex.slice(last+1))
  const expected=Array.from({length:5},(_,turn)=>10-(turn*2+1)>=6?reply(turn).replace(find,'$1'):reply(turn))
  expect(replies.map(message=>message.content)).toEqual(expected)
  expect(expected.map(text=>text.includes('<obs_nexus>'))).toEqual([false,false,true,true,true])
})
