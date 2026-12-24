const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../sw.js','utf8'), handlers={};
const self={registration:{scope:'https://example.test/pos/'},location:{origin:'https://example.test'},addEventListener:(name,fn)=>handlers[name]=fn};
const ctx=vm.createContext({self,URL,caches:{match:async url=>({cached:url})},fetch:async req=>({network:req.url}),console});
vm.runInContext(source,ctx);
async function navigate(url){let result;handlers.fetch({request:{method:'GET',mode:'navigate',url},respondWith:p=>result=p});return await result;}
(async()=>{
 for(const page of ['quote.html','demos.html','storefront.html','showcase.html']){
  assert.equal((await navigate('https://example.test/pos/'+page+'?test=1#token')).cached,'https://example.test/pos/'+page);
 }
 assert.equal((await navigate('https://example.test/pos/')).cached,'https://example.test/pos/index.html');
 assert.equal((await navigate('https://example.test/pos/showroom/index.html?industry=computer')).cached,'https://example.test/pos/showroom/index.html');
 assert.equal((await navigate('https://example.test/pos/index.html#/pos')).cached,'https://example.test/pos/index.html');
 console.log('Standalone navigation and POS shell routing passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});

