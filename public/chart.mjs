import { esc } from './ui.mjs'

// A continuous path passes through the measured points, without overshoot.
function connect(points) {
  const slope = points.map((p,i) => {
    if (!i || i === points.length-1) return 0
    const a = p[1] - points[i-1][1], b = points[i+1][1] - p[1]
    return a*b > 0 ? 2*a*b/(a+b) : 0
  })
  let path = 'M' + points[0].join(' ')
  for (let i=1; i<points.length; i++) {
    const [x,y] = points[i], [u,v] = points[i-1], dx = (x-u)/3
    path += ` C${u+dx} ${v+slope[i-1]/3}, ${x-dx} ${y-slope[i]/3}, ${x} ${y}`
  }
  return path
}

export function timeline(el, result, values, color, {t, num, date, channel}) {
  const days = result.days
  const w = el.clientWidth, h = el.clientHeight
  const n = days.length
  if (w < 50 || !h) return
  const max = Math.max(1,...values.map(x=> Number.isFinite(x)?x:0))
  const unit = 10 ** Math.floor(Math.log10(max/4))
  const tick = Math.max(1, [1,1.25,1.5,2,2.5,3,4,5,6,8,10].map(v=>Math.ceil(v*unit)).find(v=>v*4>=max))
  const steps = max < 4 ? max : 4
  const loaded = values.filter(v=>v!==undefined).length
  const top = loaded<n ? 42 : 12, bottom = h-30, left = 13+num(tick*steps).length*6.7, right = w-25
  const x = i=>n===1 ? (left+right)/2 : left+(right-left)*i/(n-1)
  const y = v=>bottom-(bottom-top)*v/(steps*tick)
  let svg = `<defs><linearGradient id="wash" x1="0%" y1="0%" x2="0%" y2="100%"><stop stop-color="${color}" stop-opacity=".10"/><stop offset="100%" stop-color="${color}" stop-opacity=".012"/></linearGradient></defs>`
  for (let j=0; j<=steps; j++) {
    const at = y(j*tick)
    svg += `<path d="M${left} ${at}H${right}" stroke="#e5e6eb" ${j?'stroke-dasharray="3 4"':''}/><text x="${left-12}" y="${at+4}" text-anchor="end">${num(j*tick)}</text>`
  }
  const stride = Math.max(1,Math.ceil(54*(n-1)/(right-left)))
  const available = Math.max(2,Math.floor((n-1)/stride)+1)
  const labels = n===1 ? [0] : Array.from({length:available}, (_,i)=>Math.round(i*(n-1)/(available-1)))
  for (const i of labels) {
    const partial = i===n-1 && result.period!=='previous'
    svg += `<text x="${x(i)}" y="${h-5}" text-anchor="middle" ${partial?'style="font-weight:600;fill:'+color+'"':''}>${date(days[i].date)}</text>`
  }
  // A single calendar day has one measured value, with no trend to interpolate.
  if (n===1 && Number.isFinite(values[0])) {
    const width=Math.min(60,(right-left)/4)
    svg += `<rect x="${x(0)-width/2}" y="${y(values[0])}" width="${width}" height="${bottom-y(values[0])}" fill="${color}" rx="4"/>`
  }
  let run = []
  for (let i=0; n>1 && i<=n; i++) {
    if (Number.isFinite(values[i])) run.push([x(i),y(values[i])])
    else if (run.length) {
      const path = connect(run)
      svg += `<path d="${path} L${run.at(-1)[0]} ${bottom} H${run[0][0]}Z" fill="url(#wash)"/>
        <path d="${path}" fill="none" stroke="${color}" stroke-width="2.3" stroke-linecap="round"/>`
      run = []
    }
  }
  const spacing = (right-left)/Math.max(1,n-1)
  const radius = n>31 ? Math.min(1.6,spacing*.36) : n>10 ? 2.4 : 3
  const guides = []
  days.forEach((day,i)=>{
    const guide = result.guides.filter(g=>g.date===day.date).map(g=>channel(g.platform)+' · '+g.hr).join(' ')
    guides.push(guide)
    if (guide) svg += `<line x1="${x(i)}" y1="${top}" x2="${x(i)}" y2="${bottom}" stroke="#74758c" stroke-dasharray="4 3"><title>${esc(guide)}</title></line>`
    if (n>1 && Number.isFinite(values[i])) {
      svg += `<circle cx="${x(i)}" cy="${y(values[i])}" r="${radius}" fill="${color}" stroke="white" stroke-width="${n>31 ? .5 : 1}"/>`
    }
  })
  const info = i => date(days[i].date) + (i===n-1 && result.period!=='previous' ? ' · '+t('today') : '')
  el.innerHTML = `<svg width="${w}" height="${h}" role="img" aria-label="${esc(t('volume'))}">${svg}<line id="cross" stroke="${color}" stroke-dasharray="3 3" y1="${top}" y2="${bottom}" opacity="0"/></svg>
    <div class="tip" hidden></div>` +
    (loaded!==n ? `<span class="progress">${t('daily')} · ${loaded}/${n}</span>` : '')
  const tip = el.querySelector('.tip'), cross = el.querySelector('line#cross')
  el.onpointermove = event => {
    const i = Math.max(0, Math.min(n-1, Math.round((event.clientX - el.getBoundingClientRect().left-left)/(right-left)*(n-1))))
    cross.setAttribute('x1',x(i))
    cross.setAttribute('x2',x(i))
    cross.setAttribute('opacity',.65)
    tip.hidden = false
    tip.innerHTML = esc(info(i))+'<b>'+ (values[i]===null?'&lt;5':Number.isFinite(values[i])?num(values[i]):'—')+'</b>'+esc(guides[i])
    tip.style.left = Math.max(0,Math.min(w-tip.offsetWidth,x(i)-tip.offsetWidth/2))+'px'
    tip.style.top = Math.max(-35, y(Number.isFinite(values[i])?values[i]:0)-tip.offsetHeight-13)+'px'
  }
  el.onpointerleave = () => {tip.hidden=true; cross.setAttribute('opacity',0)}
}
