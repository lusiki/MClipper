import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { apiRequest, headers } from './api.mjs'
import { setTimeout as sleep } from 'node:timers/promises'

const port=Number(process.env.MEDIA_PORT||4783)
const home='http://127.0.0.1:'+port
const localPath=new URL('./.env',import.meta.url)
const local=existsSync(localPath)?parseEnv(readFileSync(localPath,'utf8')):{}
const adapter=new URL('./settings.local.mjs',import.meta.url)
const conf=existsSync(adapter)?(await import(adapter)).default:{}
let next=0
const env={...conf,...local,...process.env,SESSION_KEY:randomBytes(32).toString('base64'),
  async localBudget(){
    const available=Math.max(next,Date.now())
    if (available-Date.now()>12000) throw Error('busy')
    next=available+670
    await sleep(Math.max(0,available-Date.now()))
  }}
const files=new Map([['/','index.html'],...['style.css','app.mjs','chart.mjs','ui.mjs','terms.mjs'].map(n=>['/'+n,n])])
const server=createServer(async(req,res)=>{
  try {
    if ('http://'+req.headers.host!==home || (req.headers.origin && req.headers.origin!==home))
      return res.writeHead(403,headers).end()
    if (req.method==='GET' && files.has(req.url)) {
      const file=files.get(req.url)
      const mime={'html':'text/html','css':'text/css','mjs':'text/javascript'}[file.split('.').at(-1)]
      const data=readFileSync(new URL('./public/'+file,import.meta.url))
      return res.writeHead(200,{...headers,'Content-Type':mime+'; charset=utf-8'}).end(data)
    }
    if (!req.url.startsWith('/api/') || req.method!=='POST') return res.writeHead(404,headers).end()
    const request=new Request(home+req.url,{method:'POST',headers:req.headers,body:req,duplex:'half'})
    const response=await apiRequest(request,env,env.MEDIA_GUIDES||'')
    res.writeHead(response.status,Object.fromEntries(response.headers)).end(await response.text())
  } catch {res.writeHead(400,headers).end()}
})
const open=()=>{
  if (process.argv.includes('--open') && process.platform==='win32')
    spawn('explorer.exe',[home+'/'],{env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH},windowsHide:true,stdio:'ignore',detached:true}).unref()
}
server.on('error',async error=>{
  if(error.code==='EADDRINUSE') {
    const page=await fetch(home,{redirect:'error',signal:AbortSignal.timeout(2000)}).catch(()=>null)
    if(page?.ok && (await page.text()).includes('<title>Pretraga hrvatskih medija</title>')){
      console.log('Pretraga je već otvorena na adresi '+home)
      open()
      return
    }
  }
  console.error('Ne mogu otvoriti adresu '+home+'. Postavite MEDIA_PORT na neki drugi slobodan priključak.')
  process.exitCode=1
})
server.listen(port,'127.0.0.1',()=>{
  console.log('Pretraga hrvatskih medija  '+home+'\nOstavite ovaj prozor otvoren tijekom pretrage. Za prekid pritisnite Ctrl+C.')
  open()
})
