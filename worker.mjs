// Combined with api.mjs and an explicit asset map by build.mjs.
export default {
  async fetch(request,env) {
    const {pathname}=new URL(request.url)
    if (pathname.startsWith('/api/')) return apiRequest(request,env,env.MEDIA_GUIDES||'')
    if (!['GET','HEAD'].includes(request.method) || !Object.hasOwn(assets,pathname))
      return new Response('Stranica nije pronađena.',{status:404,headers})
    const [mime,body]=assets[pathname]
    return new Response(request.method==='HEAD'?null:body,{headers:{...headers,'Content-Type':mime}})
  }
}
