import {expect,it} from 'vitest'
import {parseOmp} from '../packages/core/src/index.ts'
import {trackerStories,truths,writtenReplies} from './fixtures/tracker-stories.ts'
import {defaultTrackers} from './fixtures/world-stories.ts'
import {fullReplies,holding,keyOf,listed,sameValue,withoutReplaced} from './tracker-requests.ts'

const contract={...defaultTrackers,trackers:['obs-T01','obs-T02','obs-T03','obs-T05','obs-T06','obs-T13']}
it.each(trackerStories.map(story=>[story.id,story] as const))('leaves out of old replies only what a newer one says again: %s',(_,story)=>{
  const replies=writtenReplies(story),short=withoutReplaced(replies)
  expect(replies).toHaveLength(30)
  for(const reply of replies)expect(parseOmp(reply,contract).structure).toBe('valid')
  expect(short.slice(-fullReplies)).toEqual(replies.slice(-fullReplies))
  expect(short.join('').length).toBeLessThan(replies.join('').length*.7)
  // The last thing said of each value is still there, so nothing that holds is lost.
  const last=(texts:readonly string[])=>new Map(texts.flatMap(listed).map(row=>[keyOf(row),row.value]))
  expect(last(short)).toEqual(last(replies))
  for(const [index,row] of story.rows.entries())expect(short[index]).toContain(row.prose)
  for(const text of short)expect(text).toContain('<obs_memory>')
  // The lists of the stories do leave something out that still holds.
  const newest=last(replies.slice(-fullReplies))
  expect(holding(truths(story).at(-1)!).filter(row=>!sameValue(newest.get(keyOf(row))??'',row.value)).length).toBeGreaterThan(5)
})
