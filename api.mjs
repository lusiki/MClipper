import { makeSearch, forbidden, pageOfLinks, queryFor, summary, PAGES, guidesIn } from './feed.mjs'

const MAX_AGE = 30*60*1000
const encoder = new TextEncoder()
const from64 = str => Uint8Array.from(atob(str),ch=>ch.charCodeAt(0))
const as64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
const known = new Set(['empty','length','invalid','limit','period','format','busy','credentials',
  'upstream','network','expired','cursor','small'])

export const headers = {
  'Cache-Control':'private, no-store',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-src https://www.youtube-nocookie.com https://www.tiktok.com https://www.instagram.com https://www.facebook.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
  'Cross-Origin-Resource-Policy':'same-origin'
}

// Seal continuations instead of retaining a database of queries or articles.
// A ticket belongs to the issuing browser and purpose and expires with the search.
async function tickets(secret, visitor) {
  const key=await crypto.subtle.importKey('raw',from64(secret),'AES-GCM',false,['encrypt','decrypt'])
  const config=(iv,purpose)=>({name:'AES-GCM',iv,additionalData:encoder.encode(visitor+'|'+purpose)})
  return {
    async seal(value,purpose) {
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const sealed=await crypto.subtle.encrypt(config(iv,purpose),key,encoder.encode(JSON.stringify(value)))
      return as64(iv)+'.'+as64(sealed)
    },
    async read(ticket,purpose) {
      try {
        const [prefix,body]=ticket.split('.')
        const raw=await crypto.subtle.decrypt(config(from64(prefix),purpose),key,from64(body))
        const data=JSON.parse(new TextDecoder().decode(raw))
        if (Date.now()-data.at > MAX_AGE) throw Error()
        return data
      } catch {throw Error('expired')}
    }
  }
}

// One atomic shared request budget across worker instances. The table contains
// only the next available millisecond per bucket. No visitor IDs or searches.
export async function throttle(db,now=Date.now()) {
  const row=await db.prepare(`INSERT INTO budget (bucket,available) VALUES ('global',?1+800)
    ON CONFLICT(bucket) DO UPDATE SET available=max(?1,available)+800
    WHERE available<=?1+12000 RETURNING available`).bind(now).first()
  if (!row) throw Error('busy')
}

async function upstream(env,method,body) {
  if (!env.MEDIA_TOKEN || !env.MEDIA_ENDPOINT?.startsWith('https://')) throw Error('credentials')
  if (env.DB) await throttle(env.DB)
  else if (env.localBudget) await env.localBudget()
  else throw Error('busy')
  let res
  try {
    res = await fetch(env.MEDIA_ENDPOINT+method,{
      method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+env.MEDIA_TOKEN,
        'Content-Type':'application/json',Accept:'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(24000)
    })
    // Never follow an upstream redirect with the server's credentials.
    if (res.ok) return await res.json()
  } catch {throw Error('network')}
  if (res.status===429) throw Error('busy')
  if ([401,403].includes(res.status)) throw Error('credentials')
  throw Error(body.scrollToken?'cursor':'upstream')
}

const eligible = data=>data.sources.filter(([,n])=>n!=null).map(([k])=>k)

async function execute(route,input,session,blocked,post,diary) {
  if (route==='/api/search') {
    const at=Date.now()
    const search=makeSearch(input.terms,input.period,at,blocked)
    const all=summary(await post('count',{query:queryFor(search)}))
    const guides=guidesIn(diary,search.days).filter(g=>!blocked(JSON.stringify(g)))
    const key={at,terms:search.terms,period:search.period,channels:eligible(all)}
    const id=await session.seal(key,'search')
    return {id,...search,all,guides}
  }
  const key=await session.read(input.id,'search')
  const search=makeSearch(key.terms,key.period,key.at,blocked)
  const {index,order,platform}=input
  if (!Number.isInteger(index)) throw Error('invalid')
  if (route==='/api/count') {
    const query=queryFor(search,index,input.day)
    const data=summary(await post('count',{query}))
    if (input.day!=null) return {count:data.count}
    data.access=await session.seal({at:key.at,index,channels:eligible(data)},input.id)
    return data
  }
  if (key.terms.length>1 && index===-1) throw Error('small')
  const scope=input.access ? await session.read(input.access,input.id) : key
  if (index!== (scope.index??-1) || !scope.channels.includes(platform)) throw Error('small')
  const purpose=JSON.stringify([input.id,index,order,platform])
  const prior=input.after ? await session.read(input.after,purpose) : {page:0}
  const {rows,cursor}=await pageOfLinks(search,post,{index,order,platform},prior.cursor,blocked)
  const page=prior.page+1
  const after=cursor && page<PAGES ? await session.seal({at:key.at,page,cursor},purpose):null
  return {rows,after,capped:Boolean(cursor && page===PAGES)}
}

async function payload(req) {
  if (!req.body || Number(req.headers.get('Content-Length'))>32768) throw Error('invalid')
  let size=0,raw=''
  const decoder=new TextDecoder()
  for await (const chunk of req.body) {
    size+=chunk.length
    if (size>32768) throw Error('invalid')
    raw+=decoder.decode(chunk,{stream:true})
  }
  try {return JSON.parse(raw+decoder.decode())} catch {throw Error('invalid')}
}

export async function apiRequest(req,env,diary='',transport=upstream) {
  const url=new URL(req.url)
  const fail=(status,error)=>Response.json({error},{status,headers})
  if (!['/api/search','/api/articles','/api/count'].includes(url.pathname) || req.method!=='POST' || url.search)
    return fail(404,'invalid')
  if (req.headers.get('Origin')!==url.origin || req.headers.get('Content-Type')!=='application/json' ||
      req.headers.get('X-MediaScope')!=='1') return fail(403,'invalid')
  try {
    const input=await payload(req)
    const secure=url.protocol==='https:'
    const name=secure?'__Host-mclip':'mclip'
    const current=(req.headers.get('Cookie')||'').split(';').map(s=>s.trim())
      .find(s=>s.startsWith(name+'='))?.slice(name.length+1)
    const visitor=/^[a-f0-9-]{36}$/.test(current)?current:crypto.randomUUID()
    if (!env.SESSION_KEY || !env.MEDIA_EXCLUDE || !env.MEDIA_ENDPOINT) throw Error('credentials')
    const session=await tickets(env.SESSION_KEY,visitor)
    const blocked=forbidden(env)
    const result=await execute(url.pathname,input,session,blocked,(m,b)=>transport(env,m,b),diary)
    const raw=JSON.stringify(result)
    if (blocked(raw) || (env.MEDIA_TOKEN && raw.includes(env.MEDIA_TOKEN))) throw Error('format')
    const response=Response.json(result,{headers})
    if (url.pathname==='/api/search') {
      response.headers.set('Set-Cookie',name+'='+visitor+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600'+(secure?'; Secure':''))
    }
    return response
  } catch (e) {
    const code=known.has(e.message)?e.message:'upstream'
    return fail(code==='busy'?429:code==='expired'?410:['upstream','credentials','format','network'].includes(code)?502:400,code)
  }
}
