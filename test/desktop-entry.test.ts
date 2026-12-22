import {expect,test} from 'vitest'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {existsSync} from 'node:fs'
import {join} from 'node:path'

test('the installed app entry hands one private link to its launcher and stops with its pipe',async()=>{
  const root=join(process.env.TAVERN_TEST_ROOT!,'desktop data')
  const child=spawn(process.execPath,['--import','tsx','--import','./test/child-guard.ts','apps/server/src/desktop.ts'],
    {env:{...process.env,TAVERN_DATA_ROOT:root},windowsHide:true,stdio:['pipe','pipe','pipe']})
  const exit=once(child,'exit')
  try{
    const [data]=await Promise.race([once(child.stdout,'data'),exit.then(()=>{throw Error('entry exited')})])
    expect(String(data)).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#pair=[a-f0-9]{48}\n$/)
    expect(existsSync(join(root,'stories.sqlite'))).toBe(true)
    child.stdin.end()
    expect((await exit)[0]).toBe(0)
  }finally{child.kill();await exit}
})
