import { ensure, matches, pathTo, type Evidence, type State } from '@tavern/core'

export function retrieve(s: State, base: string, actor: string) {
  const allowed = new Set(pathTo(s,base).map(r => r.id))
  return Object.values(s.memories).filter((m): m is Evidence =>
    m.version === 1 && m.sources.length > 0 && m.sources.every(id => allowed.has(id)) &&
    (m.audience === '*' || m.audience === actor))
    .sort((a,b) => a.id < b.id ? -1 : a.id === b.id ? 0 : 1)
}

export function publishEvidence(s: State, jobId: string, evidence: Omit<Evidence,'id'|'version'>) {
  const job = s.jobs[jobId]
  ensure(job, 'unknown-job')
  if (job.status !== 'pending') return job.status
  const b = s.branches[job.branch]
  if (!b || !matches(b,job)) return job.status = 'stale'
  const path = new Set(pathTo(s,job.head).map(r => r.id))
  ensure(evidence.sources.includes(job.source) && evidence.sources.every(id => path.has(id)), 'invalid-evidence')
  ensure(evidence.text.trim() && evidence.text.length <= 2048, 'invalid-evidence')
  s.memories[job.id] = { ...evidence, id:job.id, version:1 }
  return job.status = 'published'
}

export {chapterRange,chapterRequest,contentUnits,typicalSummary,lineCost,lineSize,parseSummary,storyText,summaryRanges,summaryRequest,type StoryLine,type SummaryRange} from './writing.ts'
export {changedFacts,chooseFact,factChanges,factEnds,factRows,factSteps,joinLater,sameFacts,replayed,summaryOf,factsForReply,factsAt,factsRequest,publishFacts,readFactsReply,readReview,reviewFacts,reviewRequest,selectFacts,type FactRow,type FactStep} from './facts.ts'
export {projectKnowledge,type Knowledge,type KnowledgeScene} from './knowledge.ts'
export {factTimeline,type FactEvent,type FactTimeline} from './timeline.ts'
export {exposeFacts,type Certainty,type Exposure,type FactConflict,type FactExposure,type SentMemory} from './exposure.ts'
export {findPassages,type Passage} from './passages.ts'
export {chapterParts,coveringSummaries,hiddenSources,originalParts,publishSummary,reviseSummary,verbatimTurns} from './summaries.ts'
export {normalizeShadow,shadowSignals} from './shadow.ts'
export type {ShadowEvidence,ShadowKind,ShadowSource} from './shadow.ts'
