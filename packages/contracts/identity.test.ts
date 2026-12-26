import {expect,test} from 'vitest'
import {projectNames} from './src/index.ts'

test('names replace only flat tokens, once, and never read a name as a token',()=>{
  const show=(text:string,limit?:number)=>projectNames(text,{user:'{{char}}',char:'Mira'},limit)
  expect(show('{{ User }} and {{CHAR}}')).toBe('{{char}} and Mira')
  expect(show('\\{{user}} {{outer {{user}} }} {{other}} {{user')).toBe('\\{{user}} {{outer {{user}} }} {{other}} {{user')
  expect(show('{{char}}!',5)).toBe('Mira!')
  expect(show('{{char}}!',4)).toBeNull()
})
