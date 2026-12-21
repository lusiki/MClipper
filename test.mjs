// Offline fixtures only. No account or network is needed for these checks.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { cleanTerms } from './public/terms.mjs'
import { windowFor, queryFor, totals, summary, projectRow, guidesIn, rounded, forbidden } from './feed.mjs'
import { apiRequest, throttle } from './api.mjs'

const now=Date.parse('2026-03-30T12:20:30.750Z')
const search={...windowFor('10',now),terms:['Čakovec','Novi Zagreb']}
const env={MEDIA_TOKEN:'test-only-secret',MEDIA_ENDPOINT:'https://example.org/api/',
  MEDIA_EXCLUDE:'sourcename,secondname',SESSION_KEY:randomBytes(32).toString('base64')}
const example={id:'fixture',type:'instagram',url:'https://www.instagram.com/p/TEST/?utm_source=abc',
  title:'ČAKOVEC',fullText:'Novi Zagreb', insertTime:now/1000 - 20,author:'hidden'}
const blocked=forbidden(env)

test('terms normalize accented text and spaces, deduplicate, and enforce limits',()=>{
  assert.deepEqual(cleanTerms([' čakovec ','ČAKOVEC',' Novi  Zagreb ']),['čakovec','Novi Zagreb'])
  const ten=Array.from({length:10},(_,i)=>'term '+i)
  assert.equal(cleanTerms(ten).length,10)
  assert.throws(()=>cleanTerms([...ten,'extra']),/limit/)
  for(const terms of [[],['a b c'],[''],['a" OR'],['test*'],['#'],['a'.repeat(101)]]) assert.throws(()=>cleanTerms(terms))
})

test('Zagreb days are adjacent including DST and leap February',()=>{
  assert.equal(search.days.length,10)
  assert.equal(search.from,'2026-03-20T23:00:00Z')
  assert.equal(search.to,'2026-03-30T12:20:30Z')
  const autumn=windowFor('30',Date.parse('2026-10-28T15:00Z'))
  assert.equal(autumn.days.length,30)
  for(const [range,label,hours] of [[search,'2026-03-29',23],[autumn,'2026-10-25',25]]) {
    const d=range.days.find(d=>d.date===label)
    assert.equal(Date.parse(d.to)-Date.parse(d.from)+1000,hours*3600000)
    range.days.slice(1).forEach((day,i)=>assert.equal(Date.parse(day.from),Date.parse(range.days[i].to)+1000))
  }
  assert.equal(windowFor('previous',Date.parse('2024-02-29T23:15Z')).days.length,29)
  assert.throws(()=>windowFor('365'))
})

test('quoted union and selected channel use a fixed cutoff',()=>{
  assert.equal(queryFor(search).mentionFilter.text.must,'"Čakovec" OR "Novi Zagreb"')
  const post=queryFor(search,1,0,'INSTAGRAM')
  assert.equal(post.mentionFilter.text.must,'"Novi Zagreb"')
  assert.deepEqual(post.mentionFilter.mentionType,{any:['INSTAGRAM']})
  assert.equal(post.feedTime.to,search.asOf)
  assert.equal(post.publishedTime.to,search.days[0].to)
  assert.throws(()=>queryFor(search,2))
  assert.throws(()=>queryFor(search,0,-1))
})

test('rounding, missing records, suppressed positives and real zero stay distinct',()=>{
  assert.deepEqual([0,1,4,5,7,8].map(rounded),[0,null,null,5,5,10])
  assert.deepEqual(summary({count:9,typeToCount:{WEB:8,COMMENT:1}}),
    {count:10,sources:[['WEB',10],['COMMENT',null]]})
  assert.deepEqual(totals({count:0}),{count:0,sources:[]})
  assert.throws(()=>totals({count:1}))
  assert.throws(()=>totals({count:2,typeToCount:{WEB:1}}))
  assert.throws(()=>totals({}))
  const diary='2026-03-21,day,X,a,"test, here",tu,x,h,y,,yes\n2026-03-22,day,Y,a,x,y,x,h,y,,no'
  assert.equal(guidesIn(diary,search.days).length,1)
})

test('projection keeps only direct post links, day, tags, platform and host',()=>{
  const item=projectRow(example,search,'INSTAGRAM',blocked)
  assert.deepEqual(item,{type:'INSTAGRAM',domain:'instagram.com',url:'https://www.instagram.com/p/TEST/',day:'2026-03-30',matches:[0,1]})
  for(const url of ['javascript:alert(1)','https://example.org:pass@example.org','https://instagram.com/user/',
    'https://instagram.com.fake.net/p/abc','https://instagram.com/p/abc/?token=x','https://instagram.com/p/sourcename/']) {
    assert.equal(projectRow({...example,url},search,'INSTAGRAM',blocked),null)
  }
  assert.equal(projectRow(example,search,'TWITTER',blocked),null)
  assert.equal(projectRow({...example,insertTime:1},search,'INSTAGRAM',blocked),null)
})

test('server protects search and paging state and refuses mixed or small link scopes',async()=>{
  const origin='https://app.example'
  const headers={'content-type':'application/json','x-mediascope':'1',origin}
  let calls=0
  const post=async (_,method,body)=>{
    calls++
    if (method==='count') return {count:10,typeToCount:{INSTAGRAM:9,FACEBOOK:1}}
    assert.equal(body.query.mentionFilter.text.must,'"Čakovec"')
    return {mentions:[{...example,insertTime:Date.now()/1000-60}],scrollToken:'upstream-cursor'}
  }
  const api=async(path,input,options={})=>apiRequest(new Request(origin+'/api/'+path,{method:'POST',
    headers:{...headers,...options},body:JSON.stringify(input)}),env,'',post)
  const form={terms:search.terms,period:'10'}
  assert.equal((await api('search',form,{origin:'https://other.example'})).status,403)
  assert.equal((await api('search',{...form,terms:['SourceName']})).status,400)
  assert.equal(calls,0)
  const start=await api('search',form)
  assert.match(start.headers.get('set-cookie'),/HttpOnly; SameSite=Strict; Path=.*Secure/)
  headers.cookie=start.headers.get('set-cookie').split(';')[0]
  const {id}=await start.json()
  assert.equal((await api('count',{id,index:0},{cookie:''})).status,410)
  const single=await (await api('count',{id,index:0})).json()
  const scope={index:0,order:'DESC',id,platform:'INSTAGRAM',access:single.access}
  assert.equal((await api('articles',{...scope,index:-1,access:null})).status,400)
  assert.equal((await api('articles',{...scope,index:1})).status,400)
  assert.equal((await api('articles',{...scope,platform:'FACEBOOK'})).status,400)
  const page=await (await api('articles',scope)).json()
  assert.deepEqual(page.rows[0].matches,[0])
  assert.doesNotMatch(JSON.stringify(page),/upstream-cursor|test-only-secret|hidden|Novi Zagreb|fixture/i)
  assert.ok(page.after)
  assert.equal((await api('articles',{...scope,after:page.after,order:'ASC'})).status,410)
  assert.equal((await api('count',{id:'corrupt',index:0})).status,410)
})

test('global request limit is shared and recovers with time',async()=>{
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('./drizzle/0000_sweet_colonel_america.sql',import.meta.url),'utf8'))
  const binding={prepare(sql){return {bind(now){return {first:()=>db.prepare(sql).get({'?1':now})}}}}}
  for(let i=0;i<16;i++) await throttle(binding,1000)
  await assert.rejects(throttle(binding,1000),/busy/)
  await throttle(binding,2000)
  db.close()
})
