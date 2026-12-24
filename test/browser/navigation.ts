import {expect,type Locator,type Page} from '@playwright/test'

// Shared navigation helper for the Phase 3.10.1 Application Shell.
// In Tavern mode the workspace navigation is a retractable drawer; in Studio
// (desktop) it is permanently visible. This helper is idempotent: it opens the
// navigation drawer only when the navigation is not already visible.
// `label` optionally selects the localized toggle name; by default either the
// English ('Open conversations') or Portuguese ('Abrir conversas') toggle matches.
export async function openWorkspaceNavigation(page:Page,label?:string){
  const nav=page.locator('#workspace-navigation')
  if(await nav.isVisible())return
  const toggle=label?
    page.getByRole('button',{name:label,exact:true}):
    page.getByRole('button',{name:/^(Open conversations|Abrir conversas)$/,exact:true})
  await toggle.click()
  await expect(nav).toBeVisible()
}

/** The switch between the look of a message and its original text is in the message's own menu. */
export async function showOriginal(row:Locator,pt=false){
  await row.getByRole('button',{name:pt?'Mais ações da mensagem':'More message actions',exact:true}).click()
  await row.getByRole('button',{name:pt?'Mostrar original':'Show original',exact:true}).click()
}
/** A permission already given for how messages look is in the session details. */
export async function openDetails(page:Page,pt=false){
  await page.getByRole('button',{name:pt?'Detalhes da sessão':'Session details',exact:true}).filter({visible:true}).first().click()
}
export async function closeDetails(page:Page,pt=false){
  await page.getByRole('button',{name:pt?'Fechar detalhes da sessão':'Close session details',exact:true}).click()
}
export async function revokeDisplay(page:Page,name:string,pt=false){
  await openDetails(page,pt)
  await page.getByRole('button',{name,exact:true}).click()
  await expect(page.getByRole('button',{name,exact:true})).toHaveCount(0)
  await closeDetails(page,pt)
}

/** Settings shows one part at a time. A phone goes through the list of parts. */
export async function openSettingsPart(page:Page,name:string){
  await expect(page.locator('main.connections')).toBeVisible()
  const list=page.getByRole('button',{name:/^(All settings|Todas as configurações)$/})
  if(await list.isVisible())await list.click()
  const part=page.getByRole('navigation',{name:/^(Settings sections|Seções de configurações)$/}).getByRole('button',{name,exact:true})
  await part.click()
}
