import { cleanTerms } from './terms.mjs'
import { copy, names, icon, colors, channelColors, esc } from './ui.mjs'
import { timeline } from './chart.mjs'

const $ = id => document.getElementById(id)
const localized = pair => pair[lang === 'hr' ? 1 : 0]
const t = key => localized(copy[key] || copy.upstream)
const channel = key => names[key] ? localized(names[key]) : key
const num = n => n.toLocaleString(lang === 'hr' ? 'hr-HR' : 'en-GB')
const format = (stamp, options) => new Date(stamp).toLocaleString(lang === 'hr'?'hr-HR':'en-GB', {timeZone:'Europe/Zagreb',...options})
const date = (stamp, year = false) => format(stamp,{day:'numeric', month:'short', ...(year && {year:'numeric'})})
const time = stamp => format(stamp,{hour:'2-digit', minute:'2-digit', hourCycle:'h23'})
const termColor = index => colors[index<0 ? 0 : index]
const badge = (i, label) => `<span class="badge" style="--ink:${colors[i]}"><i></i>${esc(label)}</span>`
const retry = code => `<span>${t(code)}</span> <button class="link retry">${t('retry')}</button>`
const loading = key => `<span class="spinner"></span> ${t(key)}`
const dot = (i) => `<i style="--ink:${colors[i]}"></i>`

let lang = localStorage.getItem('mediascope.lang') === 'hr' ? 'hr' : 'en'
let draft = []
let platform='WEB', nextRequest=0, linked=0
const examples=[
  [['Croatian cities','Hrvatski gradovi'],['Zagreb','Split','Rijeka','Osijek'],'WEB','#6552ed'],
  [['Technology','Tehnologija'],['Umjetna inteligencija','Robotika','Tehnologija'],'RADIO','#078573'],
  [['Sports','Sport'],['Dinamo','Hajduk','HNL'],'TV','#d66e31']
]
function showExamples() {
  $('examples').innerHTML=examples.map(([label,terms,key,color],i)=>
    `<button type="button" class="sample" data-example="${i}" style="--ink:${color}"><span class="sampleIcon">${icon(key,21)}</span>
      <b>${localized(label)}</b><span>${terms.join(' · ')}</span></button>`).join('')
}
$('examples').onclick=e=>{
  const btn=e.target.closest('button')
  if(!btn) return
  draft=examples[Number(btn.dataset.example)][1].slice()
  inputError=null
  $('term').value=''
  renderInput()
  search()
}
let state, view, list, scan, currentError, inputError, working = false
const selected = () => view.index < 0 ? state.all : state.counts[view.index]
const termName = i => i < 0 ? t('all') : state.terms[i]
const stats = () => [state.all,...state.counts]
const linkIndex=()=>state.terms.length===1?-1:view.index===-1?linked:view.index
const linkData=()=>linkIndex()===-1?state.all:state.counts[linkIndex()]
const channelCount=()=>linkData()?valueFor(linkData(),platform):0
const dailyLabel=value=>value==='failed'?'—':value==='withheld'?'—':value===null?'<5':num(value)
const amount=n=>n===null?'<5':n===0?'0':'≈'+num(n)
const printAmount=n=>esc(amount(n))

async function api(route, input, signal) {
  let res, body
  try {
    const slot=Math.max(Date.now(),nextRequest)
    nextRequest=slot+850
    if(slot>Date.now()) await new Promise(resolve=>setTimeout(resolve,slot-Date.now()))
    signal.throwIfAborted()
    res = await fetch('/api/'+route, {
      method:'POST', headers:{'Content-Type':'application/json','X-MediaScope':'1'},
      body:JSON.stringify(input), signal
    })
    body = await res.json()
  } catch { throw Error('network') }
  if (!res.ok) throw Error(body.error || 'upstream')
  return body
}

function translate() {
  document.documentElement.lang = lang
  showExamples()
  for (const el of document.querySelectorAll('[data-copy]')) el.textContent=t(el.dataset.copy)
  for (const id of ['en','hr']) $(id).setAttribute('aria-pressed',String(id===lang))
  for (const id of ['clear','filter','order','close','period','dailyInfo','sourceInfo']) {
    $(id).title=t(id.endsWith('Info')?'captions':id)
    $(id).setAttribute('aria-label',$(id).title)
  }
  $('term').setAttribute('aria-label',t('add'))
  $('status').title = t('coverage')
  $('export').title = t('owner')
  $('export').setAttribute('aria-description',t('owner'))
  renderInput()
  renderStatus()
  if (state) renderResults()
}
function renderInput() {
  $('chips').innerHTML = draft.map((term,i)=>`<span class="chip" style="--ink:${colors[i]}">
    <button type="button" class="edit" data-edit="${i}">${dot(i)}<span>${esc(term)}</span></button>
    <button type="button" data-remove="${i}" aria-label="${t('remove')} ${esc(term)}">${icon('x',14)}</button></span>`).join('')
  $('term').placeholder = draft.length>=10 ? '' : '+  '+t('add')
  $('counter').textContent = draft.length+'/10'
  $('clear').disabled = !draft.length && !$('term').value
  hint()
}
function hint() {
  const changed = state && (state.period!==$('period').value || JSON.stringify(draft)!==JSON.stringify(state.terms) || $('term').value.trim())
  $('hint').className = inputError?'error':''
  $('hint').hidden = !inputError && !changed && document.activeElement!==$('term')
  $('hint').textContent = t(inputError || 'edit')
  $('term').setAttribute('aria-invalid',String(!!inputError))
  $('clear').disabled = !draft.length && !$('term').value
}
function commit(raw = $('term').value) {
  try {
    const pieces = raw.split(/[,;\r\n]/).map(s=>s.trim()).filter(Boolean)
    draft = cleanTerms([...draft,...pieces])
    $('term').value = ''
    inputError = null
    renderInput()
    return true
  } catch (error) {
    inputError=error.message
    $('term').focus()
    hint()
    return false
  }
}
$('term').onfocus = $('term').onblur = hint
$('term').oninput = () => { inputError=null; hint() }
$('term').onkeydown = event => {
  if (event.isComposing) return
  if (['Enter',',',';'].includes(event.key) && $('term').value.trim()) {
    event.preventDefault()
    commit()
  } else if (event.key === 'Backspace' && !$('term').value) {
    draft.pop()
    inputError=null
    renderInput()
  }
}
$('term').onpaste = event => {
  const raw = event.clipboardData.getData('text')
  if (/[,;\r\n]/.test(raw)) {
    event.preventDefault()
    const field = $('term')
    field.setRangeText(raw.replace(/[\r\n]+/g,', '),field.selectionStart,field.selectionEnd,'end')
    commit()
  }
}
$('chips').onclick = event => {
  const button = event.target.closest('button')
  if (!button) return
  const editing = button.dataset.edit!=null
  if (editing && $('term').value.trim() && !commit()) return
  const [term] = draft.splice(Number(button.dataset.edit ?? button.dataset.remove),1)
  if (editing) $('term').value=term
  inputError=null
  renderInput()
  $('term').focus()
  if (editing) $('term').select()
}
$('clear').onclick = () => {
  draft=[]
  $('term').value=''
  inputError=null
  renderInput()
  $('term').focus()
}
$('entry').onclick = e => {if (!e.target.closest('button')) $('term').focus()}
$('period').onchange = hint
$('search').onsubmit = event => {event.preventDefault(); if (commit()) search()}

function renderStatus() {
  $('go').disabled=working
  $('status').className='status '+(working?'waiting':currentError?'failed':state?'ready':'')
  $('notice').hidden=!working && !currentError
  $('notice').className=currentError?'error':''
  $('notice').innerHTML = currentError?retry(currentError):working?loading('loading'):''
  $('results').hidden=!state
  $('welcome').hidden=!!state || working || !!currentError
}
$('notice').onclick = e => {if (e.target.closest('.retry')) $('search').requestSubmit()}

async function search() {
  scan?.abort()
  platform='WEB'
  nextRequest=0
  linked=0
  view?.control.abort()
  list?.control.abort()
  scan = new AbortController()
  const {signal} = scan
  working=true
  currentError=null
  state=view=list=null
  renderStatus()
  hint()
  const request = {terms:draft.slice(), period:$('period').value}
  try {
    const result = await api('search',request,signal)
    if (signal.aborted) return
    const counts = Array(result.terms.length).fill(undefined)
    if (counts.length===1 || result.all.count===0) counts.fill(result.all)
    state={...result, counts, daily:new Map(), failures:new Map()}
    working=false
    renderStatus()
    hint()
    choose(-1)
    fetchTerms(signal)
  } catch (e) {
    if (signal.aborted) return
    working=false
    currentError=e.message
    state=null
    renderStatus()
  }
}

async function fetchTerms(signal) {
  const pending = state.counts.flatMap((v,i)=> v==null ? [i] : [])
  for (const index of pending) {
    if (signal.aborted) return
    try {
      const row = await api('count',{id:state.id,index},signal)
      if (signal.aborted) return
      state.counts[index]=row
      state.failures.delete(index)
    } catch (error) {
      if (signal.aborted) return
      state.counts[index]=null
      state.failures.set(index,error.message)
    }
    renderBreakdown()
    renderWarnings()
    if (view.index===index) choose(index)
    else if (view.index===-1 && index===linked) {updatePlatforms();restartArticles()}
  }
}

function choose(index) {
  view?.control.abort()
  list?.control.abort()
  if (state.terms.length===1) index=-1
  const key = index
  if (!state.daily.has(key)) state.daily.set(key, Array(state.days.length).fill(undefined))
  view = {index, values:state.daily.get(key), control:new AbortController()}
  if (selected()?.count===0) view.values.fill(0)
  if (selected()?.count===null) view.values.fill('withheld')
  list=null
  renderResults()
  if (selected()) {
    restartArticles()
    if (selected().count) fetchDays(view)
  }
}
async function fetchDays(active) {
  const {signal} = active.control
  const pending = active.values.flatMap((v,i)=>v===undefined||v==='failed'?[i]:[])
  const next = async () => {
    while (pending.length && !signal.aborted) {
      const day = pending.shift()
      try {
        const {count} = await api('count',{id:state.id,index:active.index,day},signal)
        if (signal.aborted) return
        active.values[day] = count
      } catch (e) {
        if (signal.aborted) return
        active.values[day]='failed'
        active.error=e.message
        if (['expired','credentials','busy','network'].includes(e.message)) {
          for (const rest of pending.splice(0)) active.values[rest]='failed'
        }
      }
      draw()
      renderWarnings()
    }
  }
  await Promise.all([next(),next()])
}

function renderResults() {
  const {days,asOf} = state
  $('dates').textContent = date(days[0].date)+' – '+date(days.at(-1).date,true)
  $('updated').textContent = t('updated')+' '+time(asOf)
  $('today').textContent = state.period==='previous'?'':t('until')+' '+time(asOf)
  $('overlap').hidden=state.terms.length===1
  $('filter').innerHTML = ['all',...state.terms].map((_,i)=>`<option value="${i-1}">${esc(termName(i-1))}</option>`).join('')
  $('filter').value=String(view.index)
  const result=selected()
  $('total').textContent=result ? amount(result.count) : '—'
  updatePlatforms()
  $('bars').innerHTML = !result ? '—' : !result.count ? '<p>'+t(result.count===null?'small':'noSources')+'</p>' :
    result.sources.slice(0,6).map(([key,n])=>{
      const pct = n===null?0:n*100/result.sources[0][1]
      const color = channelColors[key] || '#686080'
      return `<button class="bar" type="button" data-source="${esc(key)}" style="--source:${color}" title="${t('platform')}">
        <span class="symbol">${icon(key,20)}</span><span class="name">${esc(channel(key))}</span>
        <span class="track">${n===null?'':`<span style="width:${pct}%"></span>`}</span>
        <strong>${printAmount(n)}</strong>
      </button>`
    }).join('')
  renderBreakdown()
  renderWarnings()
  draw()
  renderArticles()
}

function renderBreakdown() {
  $('breakdown').innerHTML = state.terms.map((term,i)=>
    `<button data-index="${i}" aria-pressed="${view.index===i}" style="--ink:${colors[i]}" ${!state.counts[i]?'disabled':''}>
      ${dot(i)}<span>${esc(term)}</span><b>${state.counts[i]?printAmount(state.counts[i].count):state.counts[i]===null?'—':'…'}</b></button>`
  ).join('')
}
function renderWarnings() {
  const error = state.failures.values().next().value || view.error
  const pending = stats().includes(undefined) || view.values.includes(undefined)
  $('warning').hidden = !error
  $('warning').className=error?'error':''
  $('warning').innerHTML = error ? t('incomplete')+' '+retry(error):''
  $('allSources').disabled=$('sourceInfo').disabled=!selected() || state.counts.includes(undefined)
  $('dailyTable').disabled=$('dailyInfo').disabled=!selected() || view.values.includes(undefined)
  $('export').disabled = pending || !selected()
}
$('warning').onclick = e => {
  if (!e.target.closest('.retry')) return
  if (view.error==='expired' || [...state.failures.values()].includes('expired')) return $('search').requestSubmit()
  if (state.failures.size) fetchTerms(scan.signal)
  if (view.error) choose(view.index)
}
$('filter').onchange = e=> choose(Number(e.target.value))
$('breakdown').onclick = e=>{
  const button=e.target.closest('button')
  if (!button) return
  const idx=Number(button.dataset.index)
  choose(view.index===idx?-1:idx)
}
function draw() {
  if (!state || !view) return
  if (!selected()?.count) {
    $('plot').innerHTML='<p>'+(selected()?t(selected().count===null?'small':'noData'):'—')+'</p>'
    $('plot').onpointermove=$('plot').onpointerleave=null
    return
  }
  timeline($('plot'),state,view.values,termColor(view.index),{t,num,date,lang})
}
new ResizeObserver(draw).observe($('plot'))

const linkTypes=new Set(['WEB','FACEBOOK','INSTAGRAM','TWITTER','TIKTOK','YOUTUBE','REDDIT','BLUESKY','THREADS','COMMENT','FORUM'])
function updatePlatforms() {
  const sources=selected()?.sources || []
  const termIndex=linkIndex()
  $('linkTerm').parentElement.hidden=state.terms.length===1 || view.index!==-1
  $('linkTerm').setAttribute('aria-label',t('forTerm'))
  $('linkTerm').innerHTML=state.terms.map((term,i)=>`<option value="${i}">${esc(t('forTerm')+' '+term)}</option>`).join('')
  $('linkTerm').value=String(termIndex)
  const choices=sources.map(([k])=>k)
  if (!choices.includes(platform)) platform=choices.includes('WEB')?'WEB':choices.find(k=>linkTypes.has(k))||choices[0]||'WEB'
  $('platform').innerHTML=choices.map(k=>`<option value="${esc(k)}">${esc(channel(k))}</option>`).join('')
  $('platform').value=platform
  $('platform').disabled=!choices.length
  $('platform').setAttribute('aria-label',t('platform'))
  $('webCount').textContent=linkData()?amount(channelCount()):'—'
  $('order').disabled=!channelCount() || !linkTypes.has(platform)
  $('listNote').textContent=t(platform==='WEB'?'webNote':'linksOnly')
}
function browse(type,scroll) {
  platform=type
  if (view.index===-1 && state.terms.length>1 && !channelCount()) {
    const first=state.counts.findIndex(r=>r && valueFor(r,type))
    if (first!==-1) linked=first
  }
  updatePlatforms()
  restartArticles()
  if (scroll) $('mentions').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
}
$('platform').onchange=e=>browse(e.target.value,false)
$('linkTerm').onchange=e=>{linked=Number(e.target.value);updatePlatforms();restartArticles()}
$('bars').onclick=e=>{
  const button=e.target.closest('[data-source]')
  if (button) browse(button.dataset.source,true)
}
function restartArticles() {
  list?.control.abort()
  list={rows:[],seen:new Set(),more:!!channelCount() && linkTypes.has(platform),control:new AbortController()}
  if (list.more) loadArticles()
  else renderArticles()
}
async function loadArticles() {
  if (list.loading) return
  const {signal}=list.control
  list.loading=true
  list.error=null
  renderArticles()
  try {
    const {rows,after,capped}=await api('articles',{id:state.id,index:linkIndex(),
      order:$('order').value,platform,after:list.after,access:linkData().access},signal)
    if (signal.aborted) return
    for (const row of rows) {
      if (!list.seen.has(row.url)) list.rows.push(row)
      list.seen.add(row.url)
    }
    list.after=after
    list.more=!!after
    list.capped=capped
  } catch (e) {
    if (signal.aborted) return
    list.error=e.message
  }
  list.loading=false
  renderArticles()
}

function embed(row) {
  const url=new URL(row.url)
  if (row.type==='YOUTUBE') {
    const id=url.searchParams.get('v') || url.pathname.split('/').pop()
    if (/^[\w-]{11}$/.test(id)) return 'https://www.youtube-nocookie.com/embed/'+id
  }
  if (row.type==='TIKTOK') {
    const id=url.pathname.match(/\/video\/(\d+)/)?.[1]
    if (id) return 'https://www.tiktok.com/player/v1/'+id
  }
  if (row.type==='INSTAGRAM') {
    const code=url.pathname.match(/^\/(?:p|reel|tv)\/([\w-]+)/)?.[1]
    if(code) return 'https://www.instagram.com/p/'+code+'/embed/'
  }
  if (row.type==='FACEBOOK' && /\/posts\/|\/permalink\.php|\/story\.php/.test(url.pathname))
    return 'https://www.facebook.com/plugins/post.php?show_text=true&width=500&href='+encodeURIComponent(row.url)
  return null
}
$('articles').onclick=event=>{
  const button=event.target.closest('[data-preview]')
  if (!button) return
  const row=list.rows[Number(button.dataset.preview)]
  const url=embed(row)
  if(!url) return
  modal(channel(row.type)+' · '+date(row.day),`<p>${t('previewNote')}</p>
    <iframe title="${esc(channel(row.type))}" class="preview ${row.type==='YOUTUBE'?'wide':''}" src="${esc(url)}"
      sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" referrerpolicy="strict-origin" allowfullscreen></iframe>
    <a class="link" href="${esc(row.url)}" rel="noopener noreferrer" target="_blank">${t('link')}</a>`)
}
$('modal').onclose=()=>{$('content').innerHTML=''}

function linkLabel(a) {
  if (a.type!=='WEB') return t('post')+' · '+channel(a.type)+' · '+date(a.day)
  try {
    const parts=decodeURIComponent(new URL(a.url).pathname).split('/').filter(Boolean)
    const label=parts.sort((a,b)=>b.length-a.length)[0]?.replace(/\.[a-z]{2,5}$/i,'').replace(/[-_]+/g,' ').trim()
    if (label?.length>5 && /\p{L}/u.test(label)) return label[0].toLocaleUpperCase('hr')+label.slice(1,130)
  } catch {}
  return t('link')+' · '+a.domain
}
function renderArticles() {
  $('pager').innerHTML=''
  $('articles').innerHTML=''
  if (!list) return
  if (list.rows.length) {
    const headings=['headline','publisher','terms','published'].map(k=>'<th>'+t(k)+'</th>').join('')
    const rows=list.rows.map((a,i)=>{
      const title=esc(linkLabel(a))
      const preview=embed(a)?`<button class="link previewBtn" data-preview="${i}">${t('preview')}</button>`:''
      return `<tr>
        <td><a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer"><span>${title}</span>${icon('external',16)}</a>${preview}</td>
        <td>${esc(a.domain)}</td><td><div class="tags">${a.matches.map(i=>badge(i,state.terms[i])).join('') || '—'}</div></td>
        <td><time datetime="${a.day}">${date(a.day,true)}</time></td>
      </tr>`
    }).join('')
    $('articles').innerHTML=`<table><thead><tr>${headings}</tr></thead><tbody>${rows}</tbody></table>`
  }
  let message=''
  if (linkData()===undefined) message=loading('loadingArticles')
  else if (linkData()===null) message=t('incomplete')
  else if (list.error) message=retry(list.error)
  else if (list.loading) message=loading('loadingArticles')
  else if (list.more) message='<button class="outline" id="more">'+t('more')+'</button>'
  else if (list.capped) message=t('capped')
  else if (!linkTypes.has(platform)) message=t('noPlatform')
  else if (channelCount()===null) message=t('small')
  else if (!list.rows.length) message=t('noArticles')
  $('pager').innerHTML=message
}
$('pager').onclick=event=>{
  if (!event.target.closest('button')) return
  if (['expired','cursor'].includes(list.error)) $('search').requestSubmit()
  else loadArticles()
}
$('order').onchange=restartArticles

function modal(title, html) {
  $('modalHeading').textContent=title
  $('content').innerHTML=html
  $('modal').showModal()
}
$('help').onclick = $('footerHelp').onclick = () => {
  modal(t('help'),['usage','method','scope','privacy'].map(k=>{
    const [title, body]=t(k)
    return '<h3>'+title+'</h3><p>'+body+'</p>'
  }).join('')+'<p>'+esc(t('rounded'))+'</p><p><b>'+t('owner')+'</b></p>')
}
$('close').onclick = () => $('modal').close()
$('modal').onclick = e=>{if (e.target===$('modal')) $('modal').close()}

function caption(daily) {
  const {count, sources} = selected()
  if (count===null) return localized([
    'The selection contains fewer than five matches. Individual links are hidden.',
    'Za ovaj je odabir pronađeno manje od pet objava. Poveznice nisu prikazane.'
  ])
  if (!count) return localized([
    'No records matched the selected terms. The feed may omit some coverage.',
    'Za odabrane pojmove nema rezultata. Neke objave možda nisu obuhvaćene pretragom.'
  ])
  const records = count===1?'record':'records'
  if (daily) {
    return localized([
      'The line shows matching records by publication day in Zagreb. The feed returned about '+num(count)+' '+records+' for the selected period.',
      'Grafikon prikazuje broj pronađenih objava po danima prema zagrebačkom vremenu. U odabranom razdoblju ukupan broj objava iznosi oko '+num(count)+'.'
    ])
  }
  return localized([
    'The bars compare rounded counts for up to six leading channels. The feed returned about '+num(count)+' '+records+' across '+num(sources.length)+(sources.length===1?' channel.':' channels.'),
    'Stupci prikazuju zaokružene brojeve objava za do šest najzastupljenijih vrsta medija. Ukupan broj objava iznosi oko '+num(count)+', a broj zastupljenih vrsta medija iznosi '+num(sources.length)+'.'
  ])
}
function showTable(daily) {
  const head = arr=>'<tr>'+arr.map(s=>'<th>'+esc(s)+'</th>').join('')+'</tr>'
  const row = arr=>'<tr>'+arr.map(s=>'<td>'+esc(s)+'</td>').join('')+'</tr>'
  const headings = daily ? head([t('day'),termName(view.index)]) :
    head([t('channel'),...stats().map((_,i)=>termName(i-1))])
  const cells = daily ? state.days.map((d,i)=>row([
    d.date+(state.period!=='previous' && i===state.days.length-1?' · '+t('today'):''),
    dailyLabel(view.values[i])
  ])).join('') :
    sourceKeys().map(key=>row([channel(key),...stats().map(r=>r?amount(valueFor(r,key)):'—')])).join('')+
    row([t('mentions'),...stats().map(r=>r?amount(r.count):'—')])
  const notes = daily?state.guides.map(g=>'<p>'+esc(g.date+' · '+g.platform+' · '+g[lang])+'</p>').join(''):''
  modal(t(daily?'volume':'sources'),`
    <p><b>${esc(termName(view.index))}</b> · ${esc(caption(daily))}</p>
    <div class="scroll"><table><thead>${headings}</thead><tbody>${cells}</tbody></table></div>
    ${notes}
    <p class="meta">MediaScope · ${esc(t('rounded'))} · ${state.days[0].date} – ${state.days.at(-1).date} · Europe/Zagreb<br>${t('updated')} ${state.asOf}</p>`)
}
$('dailyInfo').onclick=$('dailyTable').onclick=()=>showTable(true)
$('sourceInfo').onclick=$('allSources').onclick=()=>showTable(false)
function sourceKeys() {
  return [...new Set(stats().flatMap(r=>r?.sources.map(([key])=>key) || []))]
}
function valueFor(result,key) {
  return result.sources.find(([k])=>k===key)?.[1] ?? (result.sources.some(([k])=>k===key)?null:0)
}

function csvCell(value) {
  const text=String(value)
  return '"'+(/^[=+@\-\t\r]/.test(text)?"'":'')+text.replaceAll('"','""')+'"'
}
$('export').onclick=()=>{
  const rows=[['source','as_of_utc','from_utc','to_utc','zone','terms','scope','term','measure','channel','date','count','guide_en','guide_hr']]
  const prefix=['MediaScope · rounded to 5',state.asOf,state.from,state.to,'Europe/Zagreb',state.terms.join(' | ')]
  const scope=i=>i<0?['union','']:['term',state.terms[i]]
  stats().forEach((result,j)=>{
    rows.push([...prefix,...scope(j-1),'total','','',result?(result.count??'<5'):'PENDING-DATA','',''])
    for(const key of sourceKeys()) rows.push([...prefix,...scope(j-1),'channel',key,'',result?(valueFor(result,key)??'<5'):'PENDING-DATA','',''])
  })
  state.days.forEach(({date},i)=>{
    const guides=state.guides.filter(g=>g.date===date)
    rows.push([...prefix,...scope(view.index),'daily','',date,view.values[i]==='failed'?'PENDING-DATA':view.values[i]==='withheld'?'WITHHELD':view.values[i]??'<5',
      ...['en','hr'].map(l=>guides.map(g=>g.platform+' '+g[l]).join(' | '))])
  })
  const blob=new Blob(['\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download='MediaScope-'+state.days[0].date+'-'+state.days.at(-1).date+'.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML=icon(el.dataset.icon)
for (const id of ['en','hr']) $(id).onclick=()=>{
  lang=id
  localStorage.setItem('mediascope.lang',lang)
  translate()
}
$('wave').innerHTML = '<svg width="100%" height="100%" viewBox="0 0 760 145" preserveAspectRatio="none"><defs><linearGradient id="fade"><stop stop-color="#795bff" stop-opacity="0"/><stop offset=".45" stop-color="#795bff" stop-opacity=".16"/><stop offset=".8" stop-color="#7f75fc" stop-opacity=".24"/><stop offset="1" stop-color="#b1a7ff" stop-opacity="0"/></linearGradient></defs>'+Array.from({length:24},(_,i)=>
  `<path d="M0 ${106+i*2} C140 ${150-i*3},180 ${-6+i*5},330 ${71+i*1.25} S535 ${-30+i*3},635 ${23+i*3} S730 ${70+i*2},760 ${34+i*2}" stroke="url(#fade)" fill="none" stroke-width="1"/>`).join('')+'</svg>'
translate()
