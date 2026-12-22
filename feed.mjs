import { cleanTerms } from './public/terms.mjs'

const ZONE = 'Europe/Zagreb'
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE })
const localTime = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, timeZoneName: 'longOffset' })
const DAY = 86400000
const stamp = ms => new Date(ms).toISOString().replace('.000Z', 'Z')

// Calendar arithmetic on UTC date labels, then resolve each midnight separately.
// A Zagreb day can span 23 or 25 hours.
function midnight(label) {
  const utc = Date.parse(label)
  const offset = localTime.formatToParts(utc).find(p => p.type === 'timeZoneName').value
  return Date.parse(label + 'T00:00:00' + offset.slice(3))
}
export function windowFor(period, now = Date.now()) {
  const cutoff = Math.floor(now / 1000) * 1000
  let end = Date.parse(localDate.format(cutoff))
  let start
  if (period === 'previous') {
    end = Date.parse(stamp(end).slice(0, 7) + '-01') - DAY
    start = Date.parse(stamp(end).slice(0, 7) + '-01')
  } else if (period === '3m') {
    // Exclude the same date three months ago, clamped to that month's last day.
    const today = new Date(end)
    const year = today.getUTCFullYear(), month = today.getUTCMonth() - 3
    const sameDate = Date.UTC(year, month, today.getUTCDate())
    const monthEnd = Date.UTC(year, month + 1, 0)
    start = Math.min(sameDate, monthEnd) + DAY
  } else if (['1','5','10','30'].includes(period)) {
    start = end - (Number(period) - 1) * DAY
  } else throw Error('period')
  const days = []
  let from = midnight(stamp(start).slice(0, 10))
  for (let d = start; d <= end; d += DAY) {
    const date = stamp(d).slice(0, 10)
    const next = midnight(stamp(d + DAY).slice(0, 10))
    days.push({date, from: stamp(from), to: stamp(Math.min(next - 1000, cutoff))})
    from = next
  }
  return {days, from: days[0].from, to: days.at(-1).to, asOf: stamp(cutoff), period}
}

export function guidesIn(csv, days) {
  const guides = []
  for (const line of csv.split(/\r?\n/)) {
    if (!days.some(d => d.date === line.slice(0, 10))) continue
    const row = line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(s =>
      s.replace(/^"|"$/g, '').replaceAll('""', '"'))
    if (row.at(-1) === 'yes') guides.push({date: row[0], platform: row[2], hr: row[5]})
  }
  return guides
}

export function queryFor(search, day = null, platform = '') {
  if (!Array.isArray(search.terms) || search.terms.length !== 1) throw Error('invalid')
  if (day !== null && (!Number.isInteger(day) || !search.days[day])) throw Error('invalid')
  const {from, to} = day === null ? search : search.days[day]
  return {
    publishedTime: {from, to},
    feedTime: {from: '2000-01-01T00:00:00Z', to: search.asOf},
    mentionFilter: {
      text: {must: '"' + search.terms[0] + '"'},
      ...(platform && {mentionType: {any: [platform]}})
    }
  }
}

const validCount = n => Number.isSafeInteger(n) && n >= 0
export function totals({count, typeToCount}) {
  if (!validCount(count)) throw Error('format')
  const sources = Object.entries(typeToCount ?? {}).filter(([key, n]) => {
    if (!/^[A-Z0-9_ -]+$/.test(key) || !validCount(n)) throw Error('format')
    return n > 0
  }).sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  if (sources.reduce((sum, [,n]) => sum + n, 0) !== count) throw Error('format')
  return {count, sources}
}


// Public counts are independent rounded aggregates. A positive cell under
// five has no numeric value. Never derive an exact count from the page length.
export function rounded(n) {
  return n === 0 ? 0 : n < 5 ? null : Math.round(n / 5) * 5
}
export function summary(data) {
  const {count,sources}=totals(data)
  return {count:rounded(count),sources:sources.map(([k,n])=>[k,rounded(n)]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))}
}

const platforms = {
  WEB:[], COMMENT:[], FORUM:[], TWITTER:['x.com','twitter.com'], FACEBOOK:['facebook.com','fb.watch'],
  YOUTUBE:['youtube.com','youtu.be'], INSTAGRAM:['instagram.com'], TIKTOK:['tiktok.com'],
  REDDIT:['reddit.com','redd.it'], THREADS:['threads.net','threads.com'], BLUESKY:['bsky.app']
}

function safeUrl(raw, type, blocked) {
  try {
    if (typeof raw!=='string' || raw.length>1600 || blocked(raw) || blocked(decodeURIComponent(raw))) return null
    const u = new URL(raw)
    const h = u.hostname
    if (!['https:','http:'].includes(u.protocol) || u.username || u.password || u.port ||
        !h.includes('.') || !/[a-z]{2,}$/i.test(h) || /\.(local|internal|localhost)$/i.test(h) ||
        u.pathname==='/' && !u.search) return null
    if (platforms[type].length && !platforms[type].some(domain=>h===domain||h.endsWith('.'+domain))) return null
    for (const key of u.searchParams.keys()) {
      if (/token|secret|signature|authorization|^key$|api.?key|password|session/i.test(key)) return null
    }
    if (/^\/(?:l\.php|redirect|share|login)(\/|$)/i.test(u.pathname)) return null
    if (type!=='WEB') {
      if (u.protocol!=='https:') return null
      const kind=type==='COMMENT'||type==='FORUM' ?
        Object.keys(platforms).find(key=>platforms[key].some(d=>h===d||h.endsWith('.'+d))) || type : type
      const path=u.pathname
      const id=k=>/^[\w.-]+$/.test(u.searchParams.get(k)||'')
      const valid={
        FACEBOOK:/^\/(?:reel|[\w.-]+\/(?:posts|videos)|groups\/[\w.-]+\/(?:posts|permalink))\/[\w.-]+\/?$/.test(path) ||
          (/^\/(?:story|permalink)\.php$/.test(path) && id('story_fbid') && id('id')),
        INSTAGRAM:/^\/(?:p|reel|tv)\/[\w-]+\/?$/.test(path),
        TWITTER:/^\/[\w-]+\/status\/\d+\/?$/.test(path),
        YOUTUBE:(path==='/watch' && id('v')) || /^\/shorts\/[\w-]+\/?$/.test(path) ||
          (h==='youtu.be' && /^\/[\w-]+\/?$/.test(path)),
        TIKTOK:/^\/@[\w.-]+\/video\/\d+\/?$/.test(path),
        REDDIT:/^\/r\/[\w-]+\/comments\/[\w-]+(?:\/[^/?]*){0,3}\/?$/.test(path),
        THREADS:/^\/@?[\w.-]+\/post\/[\w-]+\/?$/.test(path),
        BLUESKY:/^\/profile\/[\w.:-]+\/post\/[\w-]+\/?$/.test(path),
        FORUM:!/(?:member|profile|users?|login|account)/i.test(path) && (path.split('/').filter(Boolean).length>2 || id('t') || id('p')),
        COMMENT:/\/(?:comments|clanak|vijesti|article|news)\//.test(path)
      }
      if (!valid[kind]) return null
      u.hash=''
      const allowed={FACEBOOK:['story_fbid','id','comment_id','reply_comment_id'],YOUTUBE:['v','lc'],FORUM:['p','t']}
      for (const k of [...u.searchParams.keys()]) if (!allowed[kind]?.includes(k) || !id(k)) u.searchParams.delete(k)
    } else {
      for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$)/i.test(k)) u.searchParams.delete(k)
    }
    return u
  } catch { return null }
}
function clean(s) {
  return typeof s === 'string' ? s.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').normalize('NFC').trim():''
}
export function projectRow(row,search,type,blocked) {
  if (search.terms.length!==1) throw Error('invalid')
  if (!Object.hasOwn(platforms,type) || String(row.type).trim().toUpperCase() !== type || row.id==null) return null
  const time=Number(row.insertTime)
  const ms=time>=1e12 ? time : time*1000
  if (!Number.isFinite(ms) || ms < Date.parse(search.from) || ms >= Date.parse(search.to)+1000) return null
  const url=safeUrl(row.url,type,blocked) || safeUrl(row.mentionUrl,type,blocked)
  if (!url) return null
  const title=clean(row.title)
  const text=[title,clean(row.fullText || row.fullMention || row.mention)].join('\n').toLocaleLowerCase('hr')
  const needle=search.terms[0].toLocaleLowerCase('hr').replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&')
  const literal=new RegExp('(?<![\\p{L}\\p{M}\\p{N}])'+needle+'(?![\\p{L}\\p{M}\\p{N}])','u')
  const matches=literal.test(text)?[0]:[]
  // Original links only for social content. Never copy a caption, username,
  // account metrics, raw ID, exact posting time or source body to the client.
  return {type,domain:url.hostname.replace(/^www\./i,''),url:url.href,
    day:localDate.format(ms),matches}
}

export const PAGE=15
export const PAGES=5
export async function pageOfLinks(search,post,{order,platform},after,blocked) {
  if (!['ASC','DESC'].includes(order) || !Object.hasOwn(platforms,platform)) throw Error('invalid')
  const query=queryFor(search,null,platform)
  const body={query,paged:{count:PAGE,sorted:{property:'PUBLISHED_TIME',direction:order}},
    includeFullText:true,...(after && {scrollToken:after})}
  const {mentions,scrollToken}=await post('scroll',body)
  if (!Array.isArray(mentions) || mentions.length>PAGE) throw Error('format')
  const rows=[], seen=new Set()
  for (const row of mentions) {
    const record=projectRow(row,search,platform,blocked)
    if (!record || seen.has(record.url)) continue
    seen.add(record.url)
    rows.push(record)
  }
  return {rows, cursor:mentions.length>0 && typeof scrollToken==='string' ? scrollToken:null}
}

export function forbidden(env) {
  const words=env.MEDIA_EXCLUDE.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean)
  const host=new URL(env.MEDIA_ENDPOINT).hostname.split('.').slice(-2).join('.')
  return value=>{
    const normalized=String(value).normalize('NFKC').toLowerCase()
    return normalized.includes(host) || words.some(w=>normalized.includes(w))
  }
}

export function makeSearch(terms,period,now,blocked) {
  // Check before normalization so duplicate inputs cannot create a mixed request.
  if (!Array.isArray(terms) || terms.length!==1) throw Error('invalid')
  const normalized=cleanTerms(terms)
  if (normalized.some(blocked)) throw Error('invalid')
  return {terms:normalized,...windowFor(period,now)}
}
