import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Catalog } from '@tavern/contracts'
import { Icon } from './icons.tsx'
import { ModelChoices } from './ModelChoices.tsx'
import { scriptedReplies } from './platform.ts'
import type { Translator } from './workspace.tsx'

export function QuickConnectionPicker({
  catalog,
  connectionLabel,
  connectionNote,
  connected,
  selecting,
  error,
  refresh,
  verified,
  selectionKnown,
  t,
  demoLabel,
  boundModel,
  chatTokens,
  onSelect,
  onModel,
  onManage,
  onClose
}:{
  catalog: Catalog
  connectionLabel: string
  connectionNote: string
  connected: boolean
  selecting: boolean
  error: string
  refresh?: ReactNode
  verified: boolean
  selectionKnown: boolean
  t: Translator
  demoLabel: string
  onSelect: (id: string) => Promise<void> | void
  /** The chat has a model profile of its own, which fits one model only. */
  boundModel: boolean
  /** What the chat sends with each reply, when it is known. */
  chatTokens: number | undefined
  onModel: (model: string) => void
  onManage: () => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    // On a phone the keyboard would cover the list before the owner asks to search.
    if (matchMedia('(pointer: coarse)').matches) return
    const id = requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(id)
  }, [])
  const normalized = query.trim().toLocaleLowerCase()
  const activeProfile = catalog.profiles.find(p => p.id === catalog.selected)

  const demoMatches = !normalized ||
    demoLabel.toLocaleLowerCase().includes(normalized) ||
    'demo'.includes(normalized) ||
    'offline'.includes(normalized) ||
    'local'.includes(normalized)

  const matchingProfiles = catalog.profiles.filter(p =>
    !normalized ||
    p.name.toLocaleLowerCase().includes(normalized) ||
    p.model.toLocaleLowerCase().includes(normalized)
  )

  return <>
    <button type="button" className="close icon" aria-label={t('Close', 'Fechar')} disabled={selecting} onClick={onClose}>
      <Icon name="close"/>
    </button>
    <div className="quickPickerCurrent" data-connected={connected}>
      <div>
        <span className="quickPickerMetaLabel">{selectionKnown ? t('Current selection', 'Seleção atual') : t('Last known selection', 'Última seleção conhecida')}</span>
        <strong>{activeProfile ? activeProfile.name : demoLabel}</strong>
        <span className="quickPickerModel">
          {activeProfile
            ? (activeProfile.model || t('Missing model ID', 'ID do modelo ausente'))
            : scriptedReplies() ? t('Scripted local replies', 'Respostas locais pré-escritas') : t('No replies', 'Sem respostas')}
        </span>
      </div>
      <div className="quickPickerStatusBlock">
        <span className="quickPickerStatusBadge" data-connected={connected}>{connectionLabel}</span>
        {connectionNote && <small>{connectionNote}</small>}
      </div>
    </div>
    <label className="quickPickerSearch">
      <span>{t('Search profiles or models', 'Buscar perfis ou modelos')}</span>
      <input
        ref={searchRef}
        type="search"
        value={query}
        disabled={selecting}
        maxLength={128}
        placeholder={t('Filter by name or model ID…', 'Filtrar por nome ou ID do modelo…')}
        onChange={e => setQuery(e.target.value)}
      />
    </label>
    {error && <p role="alert" className="notice">{error}</p>}
    {refresh && <div className="quickPickerRecovery">{refresh}</div>}
    {activeProfile && selectionKnown && <ModelChoices profile={activeProfile} query={query} connected={connected}
      busy={selecting} disabled={!verified} chatTokens={chatTokens} t={t} onChoose={onModel}/>}
    {activeProfile && boundModel && <p className="quickPickerNote">{t(
      'This chat has a model profile of its own. With another model, choose a matching profile in Model Profiles.',
      'Esta conversa tem um perfil de modelo próprio. Com outro modelo, escolha um perfil compatível em Perfis de modelo.'
    )}</p>}
    <h3 className="quickPickerHeading">{t('Connections', 'Conexões')}</h3>
    <div className="quickPickerList" role="region" aria-label={t('Available profiles', 'Perfis disponíveis')}>
      {demoMatches && <button
        type="button"
        className="quickPickerItem"
        aria-pressed={selectionKnown && catalog.selected === 'demo'}
        disabled={!verified}
        onClick={() => void onSelect('demo')}
      >
        <span className="quickPickerItemHead">
          <span className="quickPickerName truncate" title={demoLabel}>{demoLabel}</span>
          <span className="quickPickerState">
            {selectionKnown && catalog.selected === 'demo' ? t('Selected', 'Selecionado') : ''}
          </span>
        </span>
        <span className="quickPickerItemMeta truncate">
          {scriptedReplies() ? t('Scripted local replies · No external requests', 'Respostas locais pré-escritas · Sem solicitações externas') :
            t('Read and edit only · No external requests', 'Só leitura e edição · Sem solicitações externas')}
        </span>
      </button>}
      {matchingProfiles.map(item => {
        const selected = selectionKnown && catalog.selected === item.id
        const missing = !item.model
        return <button
          key={item.id}
          type="button"
          className="quickPickerItem"
          aria-pressed={selected}
          disabled={!verified}
          onClick={() => void onSelect(item.id)}
        >
          <span className="quickPickerItemHead">
            <span className="quickPickerName truncate" title={item.name}>{item.name}</span>
            <span className="quickPickerState">
              {selected ? t('Selected', 'Selecionado') : missing ? t('Missing model', 'Sem modelo') : ''}
            </span>
          </span>
          <span
            className={'quickPickerItemMeta truncate' + (missing ? ' quickPickerMissing' : ' quickPickerModel')}
            title={item.model || undefined}
          >
            {item.model || t('No model ID saved · Configure in Settings', 'Nenhum ID de modelo salvo · Configure em Configurações')}
          </span>
        </button>
      })}
      {catalog.profiles.length === 0 && !normalized && <p className="quickPickerEmpty">
        {t(
          'No saved provider profiles yet. Add a connection and model ID in Settings.',
          'Nenhum perfil de provedor salvo ainda. Adicione uma conexão e um ID de modelo em Configurações.'
        )}
      </p>}
      {!demoMatches && matchingProfiles.length === 0 && (activeProfile ?
        <p className="quickPickerEmpty">{t('No matching connections.', 'Nenhuma conexão correspondente.')}</p> : <div className="quickPickerEmpty">
        <p>{t('No matching profiles or models.', 'Nenhum perfil ou modelo correspondente.')}</p>
        <button type="button" className="outline" onClick={() => setQuery('')}>
          {t('Clear search', 'Limpar busca')}
        </button>
      </div>)}
    </div>
    <div className="quickPickerFoot">
      <button type="button" className="outline" disabled={selecting} onClick={onManage}>
        <Icon name="sliders"/>{t('Manage in Settings', 'Gerenciar em Configurações')}
      </button>
      <button type="button" className="outline" disabled={selecting} onClick={onClose}>
        {t('Close', 'Fechar')}
      </button>
    </div>
  </>
}
