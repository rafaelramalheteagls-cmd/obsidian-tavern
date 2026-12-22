import {useMemo} from 'react'
import type {View,WorkspacePreferences} from '@tavern/contracts'
import {Fields} from './OmpResponse.tsx'
import {schemaName} from './omp-copy.ts'
import {sceneReport,type Absence,type SceneGroup} from './scene-report.ts'
import type {Translator} from './workspace.tsx'
import './scene-dashboard.css'

function explanation(reason:Absence,t:Translator){
  return {
    empty:t('No accepted replies yet.','Ainda não há respostas aceitas.'),
    unbound:t('This reply was written without a preset reply format (OMP), so there is no scene panel.','Esta resposta foi escrita sem um formato de preset (OMP), então não há painel de cena.'),
    absent:t('No public tracker report in this reply.','Esta resposta não contém um relatório público de rastreadores.'),
    incomplete:t('The report is incomplete.','O relatório está incompleto.'),
    invalid:t('The report has structural errors.','O relatório contém erros estruturais.'),
    uncertain:t('The closing state is uncertain.','O estado final é incerto.')
  }[reason]
}

function Category({group,expanded,t}:{group:SceneGroup;expanded:boolean;t:Translator}){
  const {id,placement,panels}=group
  const label=placement==='closing'?t('Closing World State','Estado final do mundo'):
    placement==='opening'?t('Opening World State','Estado inicial do mundo'):schemaName(id,t)
  const records=panels.flatMap(panel=>panel.records)
  const empty=panels[0]!.empty
  const state=empty&&{None:t('None','Nenhum'),Unknown:t('Unknown','Desconhecido'),Inactive:t('Inactive','Inativo')}[empty]
  return <details className="sceneCategory" data-tracker={id} open={expanded}>
    <summary>{label}{(state||records.length>1)&&<small>{state??records.length}</small>}</summary>
    {empty&&<p>{t('Reported state','Estado informado')} · <bdi>{empty}</bdi></p>}
    {records.map(record=><div className="sceneRecord" key={record.span.start}>
      {record.legacy&&<small>{t('Legacy record','Registro legado')}</small>}
      <Fields fields={record.fields} t={t}/>
    </div>)}
  </details>
}

export default function SceneDashboard({view,prefs,branch,t,busy}:{
  view:View;prefs:WorkspacePreferences;branch:string;t:Translator;busy:boolean
}){
  const {ompRendering,ompRaw,ompHidden}=prefs
  const {source,reason,limited,disabled}=useMemo(()=>sceneReport(view,{ompRendering,ompRaw,ompHidden}),
    [view,ompRendering,ompRaw,ompHidden])
  return <details className="sceneDashboard" open>
    <summary>{t('Scene dashboard','Painel da cena')}</summary>
    <p>{t('Read-only · Model reports may be inaccurate.','Somente leitura · O modelo pode errar.')}</p>
    {busy&&<p role="status">{t('Generating · Accepted replies only','Gerando · Apenas respostas aceitas')}</p>}
    {!busy&&view.candidate&&<p>{t('Pending reply excluded','Resposta pendente excluída')}</p>}
    {disabled?<p>{t('Dashboard hidden in raw mode. Enable native panels in Appearance.',
      'Painel oculto no modo bruto. Ative os painéis nativos em Aparência.')}</p>:
      <div className="sceneSummary" role="status">
        <strong>{limited?t('History scan limit reached','Limite de busca no histórico atingido'):
          !source?t('No eligible report','Nenhum relatório elegível'):
          source.later?t('Older report','Relatório anterior'):t('Latest accepted reply','Última resposta aceita')}</strong>
        {source&&<p><bdi>{branch}</bdi> · {t('Message','Mensagem')} {source.position}</p>}
        {!!source?.later&&<p>{t('Newer accepted replies','Respostas aceitas mais recentes')} · {source.later}</p>}
        {reason&&(!limited||reason!=='empty')&&<p>{reason!=='empty'&&t('Latest reply · ','Última resposta · ')}{explanation(reason,t)}</p>}
        {limited&&<p>{t('Earlier messages were not checked.','As mensagens anteriores não foram verificadas.')}</p>}
      </div>}
    {source&&<div key={source.message}>
      <details className="sceneSource">
        <summary>{t('Report source','Origem do relatório')}</summary>
        <p>{t('Valid reply format (OMP)','Formato da resposta (OMP) válido')}</p>
        <dl>
          <div><dt>{t('Selected branch','Ramificação selecionada')}</dt><dd>{source.branch}</dd></div>
          <div><dt>{t('Message revision','Revisão da mensagem')}</dt><dd>{source.message}</dd></div>
          <div><dt>{t('Preset revision used','Revisão do preset usada')}</dt><dd>{source.revision}</dd></div>
        </dl>
        {source.repaired&&<p>{t('Locally repaired formatting','Formatação reparada localmente')}</p>}
      </details>
      {source.hidden&&<p>{t('Tracker visibility filters applied.','Filtros de visibilidade aplicados.')}</p>}
      {source.groups.map((group,index)=><Category key={group.id+group.placement}
        group={group} expanded={index===0&&group.id==='obs-T01'} t={t}/>)}
    </div>}
  </details>
}
