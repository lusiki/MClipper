// Offline fixtures only. No account or network is needed for these checks.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { cleanTerms } from './public/terms.mjs'
import { copy, names, channel } from './public/ui.mjs'
import { windowFor, queryFor, totals, summary, projectRow, guidesIn, rounded, forbidden } from './feed.mjs'
import { apiRequest, throttle } from './api.mjs'

const now=Date.parse('2026-03-30T12:20:30.750Z')
const search={...windowFor('10',now),terms:['Čakovec']}
const env={MEDIA_TOKEN:'test-only-secret',MEDIA_ENDPOINT:'https://example.org/api/',
  MEDIA_EXCLUDE:'sourcename,secondname',SESSION_KEY:randomBytes(32).toString('base64')}
const example={id:'fixture',type:'instagram',url:'https://www.instagram.com/p/TEST/?utm_source=abc',
  title:'ČAKOVEC',fullText:'Novi Zagreb', insertTime:now/1000 - 20,author:'hidden'}
const blocked=forbidden(env)

test('Croatian search and help need no language selector or branding',()=>{
  const html=readFileSync(new URL('./public/index.html',import.meta.url),'utf8')
  assert.match(html,/<html\b[^>]*\blang=["']hr["']/i)
  assert.doesNotMatch(html,/logo\.svg|wordmark|mediascope|languages|\bid=["'](?:hr|en)["']/i)
  assert.equal(copy.search,'Pretraži')
  assert.equal(names.WEB,'Portali')
  assert.equal(channel('Web'),'Portali')
  assert.equal(channel('Web (example.hr)'),'Portal (example.hr)')
  assert.equal(channel('Comment'),'Komentari')
  assert.equal(channel('ALL'),'Sve vrste medija')
  assert.notEqual(channel('UNLISTED'),channel('SECOND_UNLISTED'))
  const [title,body]=copy.usage
  assert.match(title,/pojm/i)
  assert.match(body,/riječ/i)
})

test('terms normalize accented text and spaces, deduplicate, and enforce limits',()=>{
  assert.deepEqual(cleanTerms([' čakovec ','ČAKOVEC',' Novi  Zagreb ']),['čakovec','Novi Zagreb'])
  const ten=Array.from({length:10},(_,i)=>'term '+i)
  assert.equal(cleanTerms(ten).length,10)
  assert.throws(()=>cleanTerms([...ten,'extra']),/limit/)
  for(const terms of [[],['a b c'],[''],['a" OR'],['test*'],['#'],['a'.repeat(101)]]) assert.throws(()=>cleanTerms(terms))
})

test('single letters and filler-only terms are rejected without rewriting specific searches',()=>{
  for (const term of ['a','E',' i ','O','u','X','č','c\u030c','I\u0307','#a','o.','a i','I-O',
    'Je','na','ŠTO','i za','DA SE','the','AND','of the','in-the','@THE','ＴＨＥ']) {
    assert.throws(()=>cleanTerms([term]),{message:'generic'},term)
  }
  assert.throws(()=>cleanTerms(['Zagreb','i','Split']),{message:'generic'})
  for (const term of ['EU','AI','TV','HRT','HR','HDZ','SAD','US','UK','UN','IT','ai','A1','1','2026',
    'u Zagrebu','Formula 1','A liga','The Beatles','Čakovec','#Zagreb','Theatre','Istra']) {
    assert.deepEqual(cleanTerms([term]),[term])
  }
})

test('Zagreb days are adjacent including DST and leap February',()=>{
  assert.equal(search.days.length,10)
  assert.equal(search.from,'2026-03-20T23:00:00Z')
  assert.equal(search.to,'2026-03-30T12:20:30Z')
  const autumn=windowFor('30',Date.parse('2026-10-28T15:00Z'))
  assert.equal(autumn.days.length,30)
  for(const [range,label,hours] of [[search,'2026-03-29',23],[autumn,'2026-10-25',25],
    [windowFor('5',now),'2026-03-29',23],[windowFor('3m',Date.parse('2026-12-22T11:00Z')),'2026-10-25',25]]) {
    const d=range.days.find(d=>d.date===label)
    assert.equal(Date.parse(d.to)-Date.parse(d.from)+1000,hours*3600000)
    range.days.slice(1).forEach((day,i)=>assert.equal(Date.parse(day.from),Date.parse(range.days[i].to)+1000))
  }
  assert.equal(windowFor('previous',Date.parse('2024-02-29T23:15Z')).days.length,29)
  for (const period of ['365','90','3','3M','01','5 ',1,5,10,30,['1'],null,undefined]) {
    assert.throws(()=>windowFor(period),{message:'period'})
  }
})

test('one and five days begin at Zagreb midnight and include today through the cutoff',()=>{
  const at=Date.parse('2026-12-31T23:15:00.900Z')
  const one=windowFor('1',at)
  assert.deepEqual(one.days,[{date:'2027-01-01',from:'2026-12-31T23:00:00Z',to:'2026-12-31T23:15:00Z'}])
  const five=windowFor('5',at)
  assert.equal(five.days.length,5)
  assert.equal(five.from,'2026-12-27T23:00:00Z')
  assert.deepEqual(five.days.at(-1),one.days[0])
  const midnight=windowFor('1',Date.parse('2026-06-30T22:00:00Z'))
  assert.equal(midnight.days[0].date,'2026-07-01')
  assert.equal(midnight.from,midnight.to)
})

test('three calendar months exclude the clamped anniversary and include the current date',()=>{
  for (const [last,first] of [
    ['2026-12-22','2026-09-23'], ['2026-01-01','2025-10-02'], ['2024-02-29','2023-11-30'],
    ['2024-05-28','2024-02-29'], ['2024-05-31','2024-03-01'], ['2025-05-29','2025-03-01'],
    ['2026-07-31','2026-05-01']
  ]) {
    const range=windowFor('3m',Date.parse(last+'T12:00Z'))
    assert.equal(range.days[0].date,first)
    assert.equal(range.days.at(-1).date,last)
    assert.equal(range.days.length,(Date.parse(last)-Date.parse(first))/86400000+1)
  }
})

test('one quoted term per query, with a fixed cutoff and optional channel',()=>{
  assert.equal(queryFor(search).mentionFilter.text.must,'"Čakovec"')
  const post=queryFor({...search,terms:['Novi Zagreb']},0,'INSTAGRAM')
  assert.equal(post.mentionFilter.text.must,'"Novi Zagreb"')
  assert.deepEqual(post.mentionFilter.mentionType,{any:['INSTAGRAM']})
  assert.equal(post.feedTime.to,search.asOf)
  assert.equal(post.publishedTime.to,search.days[0].to)
  assert.throws(()=>queryFor({...search,terms:['Zagreb','Novi Zagreb']}))
  assert.throws(()=>queryFor(search,-1))
  assert.throws(()=>queryFor(search,10))
})

test('rounding, missing records, suppressed positives and real zero stay distinct',()=>{
  assert.deepEqual([0,1,4,5,7,8].map(rounded),[0,null,null,5,5,10])
  assert.deepEqual(summary({count:9,typeToCount:{WEB:8,COMMENT:1}}),
    {count:10,sources:[['WEB',10],['COMMENT',null]]})
  assert.deepEqual(totals({count:0}),{count:0,sources:[]})
  assert.throws(()=>totals({count:1}))
  assert.throws(()=>totals({count:2,typeToCount:{WEB:1}}))
  assert.throws(()=>totals({}))
})

test('chart notes keep only the Croatian text of visible entries',()=>{
  const diary='2026-03-21,day,X,a,"test, here","bilješka, ovdje",x,h,y,,yes\n2026-03-22,day,Y,a,x,y,x,h,y,,no'
  assert.deepEqual(guidesIn(diary,search.days),[{date:'2026-03-21',platform:'X',hr:'bilješka, ovdje'}])
})

test('projection keeps only direct post links, day, tags, platform and host',()=>{
  const item=projectRow(example,search,'INSTAGRAM',blocked)
  assert.deepEqual(item,{type:'INSTAGRAM',domain:'instagram.com',url:'https://www.instagram.com/p/TEST/',day:'2026-03-30',matches:[0]})
  assert.deepEqual(projectRow(example,{...search,terms:['Novi Zagreb']},'INSTAGRAM',blocked).matches,[0])
  assert.deepEqual(projectRow(example,{...search,terms:['Zadar']},'INSTAGRAM',blocked).matches,[])
  for(const url of ['javascript:alert(1)','https://example.org:pass@example.org','https://instagram.com/user/',
    'https://instagram.com.fake.net/p/abc','https://instagram.com/p/abc/?token=x','https://instagram.com/p/sourcename/']) {
    assert.equal(projectRow({...example,url},search,'INSTAGRAM',blocked),null)
  }
  assert.equal(projectRow(example,search,'TWITTER',blocked),null)
  assert.equal(projectRow({...example,insertTime:1},search,'INSTAGRAM',blocked),null)
})

function browser(post) {
  const origin='https://app.example'
  const headers={'content-type':'application/json','x-mediascope':'1',origin}
  return async(path,input,options={})=>{
    const request=new Request(origin+'/api/'+path,{method:'POST',
      headers:{...headers,...options},body:JSON.stringify(input)})
    const response=await apiRequest(request,env,'',post)
    if (response.headers.has('set-cookie')) headers.cookie=response.headers.get('set-cookie').split(';')[0]
    return response
  }
}

test('new API periods keep the search cutoff and restrict daily requests to their date range',async t=>{
  let time=now
  t.mock.method(Date,'now',()=>time)
  const calls=[]
  const api=browser(async (_,method,body)=>{
    calls.push(body.query)
    return {count:5,typeToCount:{WEB:5}}
  })
  const cutoff='2026-03-30T12:20:30Z',today='2026-03-29T22:00:00Z'
  for (const [period,from] of [['1',today],['5','2026-03-25T23:00:00Z'],['3m','2025-12-30T23:00:00Z']]) {
    time=now
    const {id,days}=await (await api('search',{terms:search.terms,period})).json()
    assert.deepEqual(calls.at(-1).publishedTime,{from,to:cutoff})
    time+=60000
    assert.equal((await api('count',{id,day:days.length-1})).status,200)
    assert.deepEqual(calls.at(-1).publishedTime,{from:today,to:cutoff})
    assert.equal((await api('count',{id,day:days.length})).status,400)
  }
  assert.equal((await api('search',{terms:search.terms,period:'90'})).status,400)
  assert.equal(calls.length,6)
  assert.ok(calls.every(q=>q.feedTime.to===cutoff))
})

test('API rejects generic terms before any feed request, including added terms',async()=>{
  const calls=[]
  const api=browser(async (_,method,body)=>{
    calls.push(body.query.mentionFilter.text.must)
    return {count:0}
  })
  const run=(term,anchor)=>api('search',{terms:[term],period:'10',anchor})
  const first=await (await run('u Zagrebu')).json()
  assert.ok(first.id)
  for (const term of ['a','I','o.','u i','je','The','of the']) {
    for (const anchor of [undefined,first.id]) {
      const response=await run(term,anchor)
      assert.equal(response.status,400)
      assert.deepEqual(await response.json(),{error:'generic'})
    }
  }
  assert.deepEqual(calls,['"u Zagrebu"'])
})

test('overlapping terms have separate scopes and share only their date window',async t=>{
  let time=now
  t.mock.method(Date,'now',()=>time)
  const calls=[]
  const api=browser(async (_,method,body)=>{
    calls.push(body.query)
    const term=body.query.mentionFilter.text.must
    if (method==='count') {
      if (term==='"Zagreb"') return {count:40,typeToCount:{WEB:20,INSTAGRAM:20}}
      if (term==='"Novi Zagreb"') return {count:11,typeToCount:{WEB:10,INSTAGRAM:1}}
      throw Error('invalid')
    }
    return {mentions:[{...example,type:'WEB',url:'https://example.net/article'}],scrollToken:'upstream-cursor'}
  })
  const first=await (await api('search',{terms:['Zagreb'],period:'10'})).json()
  time+=120000
  const second=await (await api('search',{terms:['Novi  Zagreb'],period:'10',anchor:first.id})).json()
  assert.deepEqual(first.terms,['Zagreb'])
  assert.deepEqual(second.terms,['Novi Zagreb'])
  assert.deepEqual(first.summary,{count:40,sources:[['INSTAGRAM',20],['WEB',20]]})
  assert.deepEqual(second.summary,{count:10,sources:[['WEB',10],['INSTAGRAM',null]]})
  assert.equal('all' in first,false)
  assert.equal('all' in second,false)
  assert.notEqual(first.id,second.id)
  assert.equal(first.asOf,second.asOf)
  assert.deepEqual(first.days,second.days)
  const day=async id=>(await api('count',{id,day:0})).json()
  assert.deepEqual(await day(first.id),{count:40})
  assert.deepEqual(await day(second.id),{count:10})
  assert.deepEqual(calls.map(q=>q.mentionFilter.text.must),['"Zagreb"','"Novi Zagreb"','"Zagreb"','"Novi Zagreb"'])
  assert.ok(calls.every(q=>q.feedTime.to===first.asOf))
  const page={platform:'WEB',order:'DESC'}
  const a=await (await api('articles',{...page,id:first.id})).json()
  const b=await (await api('articles',{...page,id:second.id})).json()
  assert.deepEqual(a.rows,b.rows)
  assert.deepEqual(b.rows[0].matches,[0])
  assert.equal((await api('articles',{...page,id:second.id,platform:'INSTAGRAM'})).status,400)
  assert.equal((await api('articles',{...page,id:second.id,after:a.after})).status,410)
  assert.equal(calls.length,6)
  assert.deepEqual(calls.slice(-2).map(q=>q.mentionFilter.text.must),['"Zagreb"','"Novi Zagreb"'])
  const other=await (await api('search',{period:'10',terms:['Zagreb']})).json()
  assert.notEqual(other.asOf,first.asOf)
  time+=30*60*1000
  assert.equal((await api('count',{id:second.id,day:0})).status,410)
  assert.equal((await api('search',{terms:['Zagreb'],period:'10',anchor:first.id})).status,410)
})

test('server protects browser and paging state and refuses mixed or small link scopes',async()=>{
  let calls=0
  const post=async (_,method,body)=>{
    calls++
    if (method==='count') return {count:10,typeToCount:{INSTAGRAM:9,FACEBOOK:1}}
    assert.equal(body.query.mentionFilter.text.must,'"Čakovec"')
    return {mentions:[{...example,insertTime:Date.now()/1000-60}],scrollToken:'upstream-cursor'}
  }
  const api=browser(post)
  const form={terms:search.terms,period:'10'}
  assert.equal((await api('search',form,{origin:'https://other.example'})).status,403)
  for(const terms of [[],['Zagreb','Split'],['Zagreb','Zagreb'],['SourceName'],'unexpected']) {
    assert.equal((await api('search',{...form,terms})).status,400)
  }
  assert.equal(calls,0)
  const start=await api('search',form)
  assert.match(start.headers.get('set-cookie'),/HttpOnly; SameSite=Strict; Path=.*Secure/)
  const {id}=await start.json()
  assert.equal((await api('search',{...form,period:'30',anchor:id})).status,400)
  assert.equal((await api('search',{...form,anchor:id},{cookie:''})).status,410)
  assert.equal((await api('count',{id,day:0},{cookie:''})).status,410)
  for(const day of [undefined,null,'0',-1,10,0.5]) assert.equal((await api('count',{id,day})).status,400)
  assert.equal((await api('count',{id,day:1,index:-1})).status,400)
  const scope={order:'DESC',id,platform:'INSTAGRAM'}
  assert.equal((await api('articles',{...scope,index:-1,access:null})).status,400)
  assert.equal((await api('articles',{...scope,index:1})).status,400)
  assert.equal((await api('articles',{...scope,platform:'FACEBOOK'})).status,400)
  assert.equal(calls,1)
  const page=await (await api('articles',scope)).json()
  assert.deepEqual(page.rows[0].matches,[0])
  assert.doesNotMatch(JSON.stringify(page),/upstream-cursor|test-only-secret|hidden|Novi Zagreb|fixture/i)
  assert.ok(page.after)
  assert.equal((await api('articles',{...scope,after:page.after,order:'ASC'})).status,410)
  assert.equal((await api('count',{id:'corrupt',day:0})).status,410)
  let after=page.after
  for (let i=2;i<=5;i++) {
    const next=await (await api('articles',{...scope,after})).json()
    assert.equal(next.capped,i===5)
    after=next.after
  }
  assert.equal(after,null)
})

test('withheld periods do not reveal dates, even when another term qualifies',async()=>{
  let calls=0
  const api=browser(async (_,method,body)=>{
    calls++
    assert.equal(method,'count')
    return body.query.mentionFilter.text.must==='"Small"'
      ? {count:3,typeToCount:{WEB:3}}
      : {count:7,typeToCount:{WEB:3,INSTAGRAM:4}}
  })
  const first=await (await api('search',{terms:['Small'],period:'10'})).json()
  const second=await (await api('search',{terms:['Larger'],period:'10',anchor:first.id})).json()
  assert.equal(first.summary.count,null)
  assert.equal((await api('count',{id:first.id,day:0})).status,400)
  assert.equal(calls,2)
  assert.equal((await api('count',{id:second.id,day:0})).status,200)
  assert.equal(calls,3)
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
