/**
 * The one way into the world engine: what a source says that one message states. Internal, not a format for presets or
 * other apps. A source translates; it never changes the state, and the engine never learns where a value was written.
 * No observations means that nothing changes.
 */

/** The version is part of the type: a source written for other rules does not compile. */
export type ObservationSource={contract:1;id:string;version:number
  /**
   * `keeper`: the model was asked to keep this state in every reply, so new things and what changes all the time count
   * while the text does not deny them. `witness`: nothing counts unless the text of the story tells it.
   * Neither changes what lasts, or ends anything, without the text.
   */
  authority:'keeper'|'witness'}
/** The numbers a source allows for a value, and its largest step. The engine has none of its own. */
export type Scale={least:number;most:number;step:number}
export type EndKind='dead'|'gone'|'done'|'failed'
/** By names as written, without IDs: who they are is for the host and the engine to tell. */
export type Subject={kind:'person'|'item'|'quest';name:string;owner?:string}|{kind:'pair';from:string;to:string}|{kind:'scene'}
export type Observation={source:ObservationSource;subject:Subject
  /** `owner` of an item, `bond` of a pair and `present` (names with "; " between them) in a scene have a meaning for the engine. The rest are words. */
  attribute:string
  /** What it is after this message. There is no other operation: leaving something out never removes it. */
  value:string
  /** Only a `fact` can change the world. What somebody says, believes or wants is not what happened. */
  modality:'fact'|'claim'|'belief'|'intention'
  /** `lasting`: owner, role. `moving`: changes all the time, such as a place. `passing`: over with the next message, so never told to a prompt. */
  time:'lasting'|'moving'|'passing'
  /** This value means that it is over. */
  ends?:EndKind
  /** Makes it a number with a stated change. A number without a scale is only a text. */
  number?:{scale:Scale;change?:number}
  /** Perhaps not everybody may know it. It is kept, and never told to a prompt. */
  audience?:'doubtful'
  /** Where one source speaks of the same thing in two places, the lower rank counts. */
  rank?:number
  /** Where the message says it. */
  span:{start:number;end:number}}
/**
 * What a source reads in one message. The owner of a thing comes before the rest that is said of it.
 * `people`: everybody named as a person, also without any value. `prose`: the text of the story without marks of the source.
 */
export type SourceReading={observations:readonly Observation[];people:readonly string[];prose:string}
/**
 * A reading with what only the host knows: the accepted message, its place in this path, and the configuration it was
 * written with. `cut`: it was accepted before its end, so it proves nothing.
 */
export type ActiveReply=SourceReading&{id:string;place:number;edited?:true;cut?:true;configuration?:string
  /** What the player decided about this message, the oldest first. */
  words?:readonly PlayerWord[]}
/** One decision of the player. `value`: so it is. `not`: this reading is wrong. `over`: this was so until now. */
export type PlayerWord={id:string;about:Exclude<Subject,{kind:'scene'}>;attribute:string;choice:{value:string;ends?:EndKind}|{not:string}|{over:string}}
