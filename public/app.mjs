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
const badge = (i, label) => `<span class="badge" style="--ink:${colors[i]}"><i></i>${esc(label)}</span>`
const retry = code => `<span>${t(code)}</span> <button class="link retry">${t('retry')}</button>`
const loading = key => `<span class="spinner"></span> ${t(key)}`
const dot = (i) => `<i style="--ink:${colors[i]}"></i>`

let lang = localStorage.getItem('mediascope.lang') === 'hr' ? 'hr' : 'en'
let draft = []
let nextRequest=0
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
let reports=[], active, scan, searchPeriod, inputError, working=false
const selected=()=>active.data.summary
const channelCount=()=>valueFor(selected(),active.platform)
const sameSearch=()=>searchPeriod===$('period').value && !reports.some(r=>r.error) &&
  draft.length===reports.length && draft.every((term,i)=>reports[i].term===term)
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
  for (const id of ['clear','order','close','period','dailyInfo','sourceInfo']) {
    $(id).title=t(id.endsWith('Info')?'captions':id)
    $(id).setAttribute('aria-label',$(id).title)
  }
  $('term').setAttribute('aria-label',t('add'))
  $('status').title = t('coverage')
  $('export').title = t('owner')
  $('export').setAttribute('aria-description',t('owner'))
  renderInput()
  renderCards()
  renderResults()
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
  const unchanged=sameSearch() && !$('term').value.trim()
  const changed=reports.length && !unchanged
  $('go').querySelector('[data-copy]').textContent=t(unchanged?'refresh':'search')
  $('go').disabled=unchanged && working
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
  $('status').className='status '+(working?'waiting':reports.some(r=>r.error)?'failed':reports.length?'ready':'')
  $('notice').hidden=!active?.error
  $('notice').className='error'
  $('notice').innerHTML=active?.error ? esc(active.term)+' · '+retry(active.error) : ''
  $('results').hidden=!reports.length
  $('welcome').hidden=!!reports.length
  $('report').hidden=!active?.data
  $('compare').hidden=reports.length<2
  $('compare').disabled=working || !reports.some(r=>r.data)
  $('independent').hidden=reports.length<2
}
function renderCards() {
  const focus=document.activeElement?.closest('#reports button')?.dataset.index
  $('reports').innerHTML=reports.map((r,i)=>{
    const row=r.data?.summary
    const [first,second]=row?.sources||[]
    const leading=first && first[1]!==null && first[1]!==second?.[1]?first:null
    const score=row?printAmount(row.count):r.error?'—':'…'
    const hint=r.error?t('retry'):!row?t('refreshing'):leading?
      esc(channel(leading[0]))+' · '+printAmount(leading[1]):!row.count?t(row.count===null?'smallCard':'noSources'):t('mentions')
    return `<button class="termCard" data-index="${i}" aria-pressed="${r===active}" aria-controls="report"
      style="--ink:${colors[i]}" title="${esc(r.term)}">
        <span class="termLabel">${dot(i)}<b>${esc(r.term)}</b>${r===active?'<span class="selectedTick" aria-hidden="true">✓</span>':''}</span>
        <strong>${score}</strong>
        <span class="termMeta" title="${leading?t('top'):''}">${hint}</span>
        ${row?.count?`<span class="cardChannels">${row.sources.slice(0,3).map(([k,n])=>
          `<span><span class="sourceIcon" style="color:${channelColors[k]||'#686080'}">${icon(k,16)}</span>${esc(channel(k))}<b>${printAmount(n)}</b></span>`).join('')}</span>
          <span class="cardCaption">${t('mentions')}</span>`:''}
      </button>`
  }).join('')
  if (focus!==undefined) $('reports').children[Number(focus)]?.focus({preventScroll:true})
  renderStatus()
}

function newReport(term) {
  return {term,platform:'WEB',order:'DESC',values:[],list:null}
}
function pause() {
  active?.control?.abort()
  active?.list?.control.abort()
  if (active?.list?.loading) {
    active.list.loading=false
    active.list.interrupted=true
  }
}
function choose(report) {
  if (!report) return
  if (report!==active) pause()
  active=report
  renderCards()
  if (!report.data) return
  report.control?.abort()
  report.control=new AbortController()
  $('order').value=report.order
  renderResults()
  if (!report.list) restartArticles()
  else if (report.list.interrupted) loadArticles()
  if (selected().count && report.values.includes(undefined)) fetchDays(report)
}
$('reports').onclick=e=>{
  const button=e.target.closest('button[data-index]')
  if (!button) return
  const report=reports[Number(button.dataset.index)]
  if (report!==active) choose(report)
  if (report.error && !working) retryReport()
  else if (report.data && window.innerWidth<781) {
    $('report').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  }
}

// Only fresh submissions shift the cutoff. Changing the term list preserves
// the reports, their loaded links and the original cutoff.
function search(force=false) {
  const period=$('period').value
  const refresh=force || sameSearch() || period!==searchPeriod
  const keep=refresh?[]:reports
  const next=draft.map(term=>keep.find(r=>r.term===term && r.data) || newReport(term))
  scan?.abort()
  const retained=next.includes(active)
  reports=next
  searchPeriod=period
  if (retained) {
    renderCards()
    renderResults()
  } else choose(reports[0])
  hint()
  loadSummaries()
}
async function loadSummaries(canRestart=true) {
  scan?.abort()
  scan=new AbortController()
  const {signal}=scan
  let anchor=reports.find(r=>r.data)?.data.id
  working=true
  renderCards()
  hint()
  for (const r of reports) {
    if (r.data || r.error) continue
    try {
      const data=await api('search',{terms:[r.term],period:searchPeriod,anchor},signal)
      if (signal.aborted) return
      anchor??=data.id
      r.data=data
      r.values=Array(data.days.length).fill(data.summary.count===0?0:data.summary.count===null?'withheld':undefined)
      if (r===active) choose(r)
    } catch (e) {
      if (signal.aborted) return
      if (canRestart && anchor && e.message==='expired') {
        // Re-run all cards together instead of mixing two cutoffs.
        const terms=reports.map(item=>item.term)
        const index=reports.indexOf(active)
        pause()
        reports=terms.map(newReport)
        active=reports[index]
        return loadSummaries(false)
      }
      r.error=e.message
    }
    renderCards()
  }
  working=false
  renderCards()
  hint()
}
function retryReport() {
  if (!active?.error || working) return
  active.error=null
  loadSummaries()
}
$('notice').onclick=e=>{if(e.target.closest('.retry'))retryReport()}

async function fetchDays(report) {
  const {signal}=report.control
  const pending=report.values.flatMap((v,i)=>v===undefined?[i]:[])
  const next=async()=>{
    while (pending.length && !signal.aborted) {
      const day=pending.shift()
      try {
        const {count}=await api('count',{id:report.data.id,day},signal)
        if (signal.aborted) return
        report.values[day]=count
      } catch (e) {
        if (signal.aborted) return
        report.values[day]='failed'
        report.dailyError=e.message
        if (['expired','credentials','busy','network'].includes(e.message)) {
          for (const rest of pending.splice(0)) report.values[rest]='failed'
        }
      }
      draw()
      renderWarnings()
    }
  }
  await Promise.all([next(),next()])
}

function renderResults() {
  if (!active?.data) return
  const {days,asOf}=active.data
  const i=reports.indexOf(active)
  $('report').style.setProperty('--term-color',colors[i])
  $('activeTerm').innerHTML=dot(i)+esc(active.term)
  $('mentionsHeading').textContent=t('articles')+' · '+active.term
  $('dates').textContent=date(days[0].date)+' – '+date(days.at(-1).date,true)
  $('updated').textContent=t('updated')+' '+time(asOf)
  $('today').textContent=searchPeriod==='previous'?'':t('until')+' '+time(asOf)
  const result=selected()
  $('total').textContent=amount(result.count)
  updatePlatforms()
  $('bars').innerHTML=!result.count?'<p>'+t(result.count===null?'small':'noSources')+'</p>':
    result.sources.slice(0,6).map(([key,n])=>{
      const pct=n===null?0:n*100/result.sources[0][1]
      const color=channelColors[key] || '#686080'
      return `<button class="bar" type="button" data-source="${esc(key)}" style="--source:${color}" title="${t('platform')}">
        <span class="symbol">${icon(key,20)}</span><span class="name">${esc(channel(key))}</span>
        <span class="track">${n===null?'':`<span style="width:${pct}%"></span>`}</span>
        <strong>${printAmount(n)}</strong>
      </button>`
    }).join('')
  renderWarnings()
  draw()
  renderArticles()
}

function renderWarnings() {
  const error=active.dailyError
  $('warning').hidden=!error
  $('warning').className=error?'error':''
  $('warning').innerHTML=error?t('incomplete')+' '+retry(error):''
  $('dailyTable').disabled=$('dailyInfo').disabled=$('export').disabled=active.values.includes(undefined)
}
$('warning').onclick=e=>{
  if (!e.target.closest('.retry')) return
  if (active.dailyError==='expired') return search(true)
  active.dailyError=null
  active.values=active.values.map(v=>v==='failed'?undefined:v)
  choose(active)
}
function draw() {
  if (!active?.data) return
  const unavailable=!active.values.includes(undefined) && !active.values.some(value=>Number.isFinite(value) && value>0)
  if (!selected().count || unavailable) {
    const message=selected().count===null?'small':selected().count===0?'noData':'noDaily'
    $('plot').innerHTML='<p>'+esc(t(message))+'</p>'
    $('plot').onpointermove=$('plot').onpointerleave=null
    return
  }
  timeline($('plot'),active.data,active.values,colors[reports.indexOf(active)],{t,num,date,lang})
}
new ResizeObserver(draw).observe($('plot'))

const linkTypes=new Set(['WEB','FACEBOOK','INSTAGRAM','TWITTER','TIKTOK','YOUTUBE','REDDIT','BLUESKY','THREADS','COMMENT','FORUM'])
function updatePlatforms() {
  const choices=selected().sources.map(([k])=>k)
  if(!choices.includes(active.platform)) active.platform=choices.includes('WEB')?'WEB':choices.find(k=>linkTypes.has(k))||choices[0]||'WEB'
  $('platform').innerHTML=choices.map(k=>`<option value="${esc(k)}">${esc(channel(k))}</option>`).join('')
  $('platform').value=active.platform
  $('platform').disabled=!choices.length
  $('platform').setAttribute('aria-label',t('platform'))
  $('webCount').textContent=amount(channelCount())
  $('order').disabled=!channelCount() || !linkTypes.has(active.platform)
  $('listNote').textContent=t(active.platform==='WEB'?'webNote':'linksOnly')
}
function browse(type,scroll) {
  active.platform=type
  updatePlatforms()
  restartArticles()
  if (scroll) $('mentions').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
}
$('platform').onchange=e=>browse(e.target.value,false)
$('bars').onclick=e=>{
  const button=e.target.closest('[data-source]')
  if (button) browse(button.dataset.source,true)
}
function restartArticles() {
  active.list?.control.abort()
  active.list={rows:[],seen:new Set(),more:!!channelCount() && linkTypes.has(active.platform),control:new AbortController()}
  if (active.list.more) loadArticles()
  else renderArticles()
}
async function loadArticles() {
  const {list,data,order,platform}=active
  if (list.loading) return
  list.control=new AbortController()
  const {signal}=list.control
  list.interrupted=false
  list.loading=true
  list.error=null
  renderArticles()
  try {
    const {rows,after,capped}=await api('articles',{id:data.id,order,platform,after:list.after},signal)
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
  const row=active.list.rows[Number(button.dataset.preview)]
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
  const {list,term,platform}=active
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
        <td>${esc(a.domain)}</td><td><div class="tags">${a.matches.length?badge(reports.indexOf(active),term):'—'}</div></td>
        <td><time datetime="${a.day}">${date(a.day,true)}</time></td>
      </tr>`
    }).join('')
    $('articles').innerHTML=`<table><thead><tr>${headings}</tr></thead><tbody>${rows}</tbody></table>`
  }
  let message=''
  if (list.error) message=retry(list.error)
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
  if (['expired','cursor'].includes(active.list.error)) search(true)
  else loadArticles()
}
$('order').onchange=()=>{active.order=$('order').value;restartArticles()}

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
    'No records matched this term. The feed may omit some coverage.',
    'Za ovaj pojam nema rezultata. Neke objave možda nisu obuhvaćene pretragom.'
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
const head=arr=>'<tr>'+arr.map(s=>'<th>'+esc(s)+'</th>').join('')+'</tr>'
const row=arr=>'<tr>'+arr.map(s=>'<td>'+esc(s)+'</td>').join('')+'</tr>'
function tableMarkup(headings,cells) {
  return `<div class="scroll"><table><thead>${headings}</thead><tbody>${cells}</tbody></table></div>`
}
function showTable(daily) {
  const {term,data,values}=active
  const headings=head([t(daily?'day':'channel'),term])
  const cells=daily ? data.days.map((d,i)=>row([
    d.date+(data.period!=='previous' && i===data.days.length-1?' · '+t('today'):''),
    dailyLabel(values[i])
  ])).join('') : selected().sources.map(([key,n])=>row([channel(key),amount(n)])).join('')+
    row([t('mentions'),amount(selected().count)])
  const notes=daily?data.guides.map(g=>'<p>'+esc(g.date+' · '+g.platform+' · '+g[lang])+'</p>').join(''):''
  modal(t(daily?'volume':'sources'),`
    <p><b>${esc(term)}</b> · ${esc(caption(daily))}</p>
    ${tableMarkup(headings,cells)}
    ${notes}
    <p class="meta">MediaScope · ${esc(t('rounded'))} · ${data.days[0].date} – ${data.days.at(-1).date} · Europe/Zagreb<br>${t('updated')} ${data.asOf}</p>`)
}
$('dailyInfo').onclick=$('dailyTable').onclick=()=>showTable(true)
$('sourceInfo').onclick=$('allSources').onclick=()=>showTable(false)
function valueFor(result,key) {
  const source=result.sources.find(([k])=>k===key)
  return source?source[1]:0
}
$('compare').onclick=()=>{
  const keys=new Set(reports.flatMap(r=>r.data?.summary.sources.map(([key])=>key) || []))
  const headings=head([t('channel'),...reports.map(r=>r.term)])
  const cells=[...keys].map(key=>row([channel(key),...reports.map(r=>r.data?amount(valueFor(r.data.summary,key)):'—')])).join('')+
    row([t('mentions'),...reports.map(r=>r.data?amount(r.data.summary.count):'—')])
  const missing=reports.some(r=>r.error)?'<p>'+t('incomplete')+'</p>':''
  const {days,asOf}=reports.find(r=>r.data).data
  const windowLabel=date(days[0].date,true)+' – '+date(days.at(-1).date,true)+' · '+t('updated')+' '+date(asOf,true)+' '+time(asOf)+' · Europe/Zagreb'
  modal(t('summary'),'<p>'+t('compareNote')+'</p><p class="meta">'+esc(windowLabel)+'</p>'+missing+tableMarkup(headings,cells)+'<p class="meta">'+esc(t('rounded'))+'</p>')
}

function csvCell(value) {
  const text=String(value)
  return '"'+(/^[=+@\-\t\r]/.test(text)?"'":'')+text.replaceAll('"','""')+'"'
}
$('export').onclick=()=>{
  const {term,data,values}=active
  const rows=[['source','as_of_utc','from_utc','to_utc','zone','term','measure','channel','date','count','guide_en','guide_hr']]
  const prefix=['MediaScope · rounded to 5',data.asOf,data.from,data.to,'Europe/Zagreb',term]
  for(const [key,n] of selected().sources)
    rows.push([...prefix,'channel',key,'',n??'<5','',''])
  rows.push([...prefix,'total','','',selected().count??'<5','',''])
  data.days.forEach(({date},i)=>{
    const guides=data.guides.filter(g=>g.date===date)
    rows.push([...prefix,'daily','',date,values[i]==='failed'?'PENDING-DATA':values[i]==='withheld'?'WITHHELD':values[i]??'<5',
      ...['en','hr'].map(l=>guides.map(g=>g.platform+' '+g[l]).join(' | '))])
  })
  const blob=new Blob(['\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download='MediaScope-'+term.replace(/[^\p{L}\p{N}-]/gu,'_')+'-'+data.days[0].date+'-'+data.days.at(-1).date+'.csv'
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
