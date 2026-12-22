import {expect,test} from 'vitest'
import {connection,defaults,detectProvider,presetBase,providerPreset,providerPresets,suggestModel,sortModels} from '@tavern/contracts'
import {destination,isLoopbackBase} from '@tavern/provider-gateway'
import {approved} from './src/profiles.ts'

test('every preset endpoint passes the unchanged destination rules',()=>{
  for(const preset of providerPresets){
    if(preset.group==='custom'){expect(preset.base).toBe('');continue}
    if(preset.group==='local'){
      expect(isLoopbackBase(preset.base)).toBe(true)
      expect(preset.auth).toBe('keyless')
    }else{
      expect(preset.base.startsWith('https://')).toBe(true)
      expect(destination(preset.base).href.replace(/\/$/,'')).toBe(preset.base)
    }
    // A profile built from the preset is accepted by the server's own validation.
    const profile={...defaults(crypto.randomUUID()),name:preset.name,base:preset.base,model:'model-id',auth:preset.auth}
    expect(approved(connection.parse(profile)).base).toBe(preset.base)
  }
})

test('presets keep destination security: LAN and plain remote HTTP stay rejected',()=>{
  for(const base of ['http://192.168.1.20:5001/v1','http://api.openai.com/v1','https://api.openai.com/v1/chat/completions'])
    expect(()=>destination(base)).toThrow('destination')
})

test('native Anthropic and Gemini are selectable protocols',()=>{
  const anthropic=providerPreset('anthropic')
  expect(anthropic).toMatchObject({protocol:'anthropic-messages',protocols:['anthropic-messages','openai-compatible'],
    native:{api:'anthropic-messages',status:'available'}})
  const gemini=providerPreset('gemini')
  expect(gemini).toMatchObject({protocol:'gemini-generate-content',protocols:['gemini-generate-content','openai-compatible'],
    base:'https://generativelanguage.googleapis.com/v1beta',native:{api:'gemini-generate-content',status:'available'}})
  expect(presetBase(gemini,'openai-compatible')).toBe('https://generativelanguage.googleapis.com/v1beta/openai')
  expect(detectProvider('https://generativelanguage.googleapis.com/v1beta/openai').id).toBe('gemini')
  expect(providerPresets.filter(preset=>!preset.native).every(preset=>preset.protocol==='openai-compatible')).toBe(true)
  expect(providerPresets.filter(preset=>preset.native).map(preset=>preset.id).sort()).toEqual(['anthropic','gemini'])
})

test('saved profiles are recognized from their base URL without a new stored field',()=>{
  expect(detectProvider('https://openrouter.ai/api/v1').id).toBe('openrouter')
  expect(detectProvider('https://api.groq.com/openai/v1/').id).toBe('groq')
  expect(detectProvider('https://api.deepseek.com').id).toBe('deepseek')
  expect(detectProvider('http://localhost:11434/v1').id).toBe('ollama')
  expect(detectProvider('http://[::1]:5001/v1').id).toBe('koboldcpp')
  expect(detectProvider('http://127.0.0.1:9999/v1').id).toBe('custom')
  expect(detectProvider('https://llm.example.com/v1').id).toBe('custom')
  expect(detectProvider('').id).toBe('custom')
  expect(detectProvider('not a url').id).toBe('custom')
  expect(providerPreset('unknown').id).toBe('custom')
})

test('the suggested model is the first good choice the provider lists, or a backend\'s only model',()=>{
  const listed=['anthropic/claude-sonnet-4.5','deepseek/deepseek-chat','openrouter/free']
  expect(suggestModel(providerPreset('openrouter'),listed)).toBe('openrouter/free')
  expect(suggestModel(providerPreset('openrouter'),['vendor/a','vendor/b'])).toBeUndefined()
  // Gemini lists models with a models/ prefix.
  expect(suggestModel(providerPreset('gemini'),['models/gemini-2.5-flash','models/other'])).toBe('models/gemini-2.5-flash')
  expect(suggestModel(providerPreset('ollama'),['llama3.2'])).toBe('llama3.2')
  expect(suggestModel(providerPreset('custom'),[])).toBeUndefined()
  // Every suggestion is a valid model ID.
  for(const preset of providerPresets)for(const id of preset.suggested??[])expect(connection.shape.model.safeParse(id).success).toBe(true)
})

test('models sort by lowest price with free ones first and unpriced ones last',()=>{
  const offers=[{id:'auto'},{id:'dear',input:3,output:15},{id:'b-cheap',input:.1,output:.4},{id:'a-cheap',input:.1,output:.4},
    {id:'half-free',input:0,output:.2},{id:'cheap-out',input:.1,output:.3},{id:'gift:free',input:0,output:0}]
  const ids=(order:Parameters<typeof sortModels>[1])=>sortModels(offers,order).map(({id})=>id)
  expect(ids('price')).toEqual(['gift:free','half-free','cheap-out','a-cheap','b-cheap','dear','auto'])
  expect(ids('name')).toEqual(['a-cheap','auto','b-cheap','cheap-out','dear','gift:free','half-free'])
  expect(ids('provider')).toEqual(offers.map(({id})=>id))
})
