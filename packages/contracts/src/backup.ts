import {z} from 'zod'

// The backup file is a ZIP: manifest.json, the parts named in it, and images/<id>.webp.
export const backupFormat='obsidian-tavern-backup'
/** The image file name of an asset inside the backup. */
export const backupImage=(id:string)=>'images/'+id+'.webp'
/** Largest part or image, unpacked. A part is closed near 4 MiB, but a single long record can exceed that. */
export const backupPartLimit=40*1024*1024

const count=z.int().min(0)
export const backupManifest=z.strictObject({
  format:z.literal(backupFormat),version:z.literal(1),
  /** Database schema of the records; a newer app converts them, an app with an older schema cannot read them. */
  schema:z.int().min(1),
  created:count,records:count,
  /** What the owner recognizes, for the confirmation before restoring. */
  counts:z.strictObject({chats:count,characters:count,personas:count,lorebooks:count,presets:count}),
  parts:z.array(z.string().regex(/^data\/(?:records-\d{4}|settings)\.json$/)).min(1).max(10000),
  images:z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(50000),
  /** Images the library mentions but that were already missing when the backup was made. */
  missing:count
})
export type BackupManifest=z.infer<typeof backupManifest>
export type BackupStart={ticket:string;manifest:BackupManifest}
/** `images` are the ones this device does not have yet. */
export type RestoreStart={ticket:string;images:string[]}

/**
 * Copies the app makes by itself. The name carries the local time and the installation that wrote it, so two
 * installations can share a folder and each removes only its own old copies.
 */
export const automaticCopyName=/^obsidian-tavern-(auto|before-restore)-(\d{4}-\d\d-\d\d)-(\d{6})-([a-f0-9]{8})\.zip$/
export const automaticBackupSettings=z.strictObject({
  enabled:z.boolean(),
  /** An absolute path, on Android the folder the system screen returned, or null for the usual place. */
  folder:z.string().trim().min(1).max(2000).refine(path=>!path.includes('\0')).nullable()
})
export type AutomaticBackupSettings=z.infer<typeof automaticBackupSettings>
export const automaticCopyRestore=z.strictObject({name:z.string().regex(automaticCopyName)})
export type AutomaticCopy={name:string;kind:'auto'|'before-restore';bytes:number
  /** Null when the file can no longer be read. */
  manifest:Pick<BackupManifest,'created'|'counts'>|null}
export type AutomaticBackupStatus={enabled:boolean;folder:string;usualFolder:string
  /** Set where the owner picks the folder on a system screen; `name` is null for copies kept inside the app. */
  picked?:{name:string|null}
  /** Copies still inside the app although a folder was picked. Uninstalling the app deletes them. */
  left?:number
  /** Newest first. */
  copies:AutomaticCopy[]
  /** Set while the last attempt failed. `long` means it has been failing with no copy for a week. */
  problem:{code:'folder'|'write';long:boolean}|null}
