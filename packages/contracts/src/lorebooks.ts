import {z} from 'zod'

const key=z.uuid()
const targetKey=z.string().regex(/^[a-zA-Z0-9-]{1,80}$/)
export const studioDialects=['sillytavern-1.19.1','card-v2','card-v3'] as const
export const studioPositions=['before-character','after-character','authors-note-start','authors-note-end','at-depth','examples-start','examples-end'] as const
export const studioRoles=['system','user','assistant'] as const
export const studioDialect=z.enum(studioDialects)
const entry=z.strictObject({
  id:key.optional(),keys:z.array(z.string()).max(1024),secondaryKeys:z.array(z.string()).max(1024).optional(),
  content:z.string(),comment:z.string().optional(),enabled:z.boolean().optional(),constant:z.boolean().optional(),
  selective:z.boolean().optional(),order:z.number().optional(),position:z.enum(studioPositions).optional(),
  role:z.enum(studioRoles).optional(),depth:z.int().nonnegative().optional()
})
export const lorebookHead=z.strictObject({book:key,expectedRevision:key,epoch:z.int().nonnegative()})
export const lorebookRead=z.strictObject({book:key,revision:key.optional()})
export const lorebookSave=z.strictObject({
  target:lorebookHead.optional(),name:z.string().optional(),description:z.string().optional(),entries:z.array(entry).max(1024)
})
export const lorebookRevert=lorebookHead.extend({revision:key})
export const lorebookArchive=lorebookHead.extend({archived:z.boolean()})
export const lorebookImport=z.strictObject({dialect:studioDialect,text:z.string().max(256*1024)})
export const lorebookExtract=z.strictObject({character:targetKey,revision:targetKey,dialect:studioDialect})
export const lorebookConfirm=z.strictObject({ticket:key,accept:z.literal(true),target:lorebookHead.optional()})
export const lorebookExport=z.strictObject({book:key,revision:key,dialect:studioDialect,accept:z.boolean().optional()})
export const lorebookTarget=z.strictObject({kind:z.enum(['character','session']),id:targetKey})
const pin=z.strictObject({book:key,revision:key})
export const lorebookBind=lorebookTarget.extend({expectedRevision:targetKey,pins:z.array(pin).max(32)})

export type StudioDialect=z.infer<typeof studioDialect>
export type StudioEntry=z.infer<typeof entry>
export type StudioPin=z.infer<typeof pin>
export type StudioTarget=z.infer<typeof lorebookTarget>
export type StudioHead=z.infer<typeof lorebookHead>
export type StudioNotice={path:string;reason:string}
export type StudioSummary={
  id:string;revision:string;epoch:number;archived:boolean;number:number;name:string;description:string;
  count:number;dialect:StudioDialect
}
export type StudioEditor={
  summary:StudioSummary
  revision:string
  name?:string
  description?:string
  dialect:StudioDialect
  entries:(StudioEntry & {id:string;advanced:Record<string,unknown>})[]
  advanced:Record<string,unknown>
  diagnostics:StudioNotice[]
  history:{id:string;number:number}[]
}
export type StudioCatalog={
  books:StudioSummary[]
  revisions:Record<string,number>
  characters:{id:string;name:string;revision:string;dialect:StudioDialect|null;embedded:boolean}[]
  sessions:{id:string;name:string;revision:string}[]
}
export type StudioReview={
  ticket:string;name:string;description:string;count:number;dialect:StudioDialect;diagnostics:StudioNotice[]
  targetCandidates:StudioSummary[]
}
export type StudioExport={diagnostics:StudioNotice[];text?:string}
export type StudioBinding={revision:string;pins:StudioPin[]}
