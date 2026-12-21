import { mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const read = f=>readFileSync(f,'utf8')
const assets={}
for (const name of ['index.html','app.mjs','chart.mjs','style.css','ui.mjs','terms.mjs','logo.svg']) {
  const mime={'html':'text/html','css':'text/css','mjs':'text/javascript','svg':'image/svg+xml'}[name.split('.').at(-1)]
  assets[name==='index.html'?'/':'/'+name]=[mime+'; charset=utf-8',read('public/'+name)]
}
// Bundle only these standalone ES modules and public assets. No system
// configuration, environment variables, runtime data or third-party code.
const modules=['public/terms.mjs','feed.mjs','api.mjs'].map(file=>
  read(file).replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')
const worker=modules+'\nconst assets='+JSON.stringify(assets)+'\n'+read('worker.mjs')
mkdirSync('dist/server',{recursive:true})
writeFileSync('dist/server/index.js', worker)
if (existsSync('.openai/hosting.json')) {
  mkdirSync('dist/.openai',{recursive:true})
  copyFileSync('.openai/hosting.json','dist/.openai/hosting.json')
}
console.log('Worker built with '+Object.keys(assets).length+' public assets.')
