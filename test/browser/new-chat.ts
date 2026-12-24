import {expect,type Page} from '@playwright/test'

/** Starts a chat from the New chat dialog. An empty library offers the starter characters. */
export async function newChat(page:Page,title:string,{character='Captain Ilsa Varn',presetFree=false,persona}:{character?:string;presetFree?:boolean;persona?:string}={}){
  await page.getByRole('button',{name:'New chat',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'New chat'})
  await dialog.getByText('Options',{exact:true}).click()
  await dialog.getByRole('textbox',{name:'Chat name (optional)'}).fill(title)
  if(persona)await dialog.getByRole('combobox',{name:'Your persona'}).selectOption({label:persona})
  if(presetFree)await dialog.getByRole('checkbox',{name:'Start without a preset'}).check()
  await dialog.getByRole('button',{name:'Chat with '+character,exact:true}).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.tavernHeader h1')).toHaveText(title)
}
