const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');const SEC='x'.repeat(40);
const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url');const jwt=s=>{const h=b({alg:'HS256',typ:'JWT'})+'.'+b({sub:s,role:'authenticated',exp:4e9});return h+'.'+crypto.createHmac('sha256',SEC).update(h).digest('base64url')};
const U={'admin@t':1,'ana@t':2,'fora@t':3},arq=new Set();
http.createServer((q,r)=>{let c=[];q.on('data',d=>c.push(d));q.on('end',()=>{const body=Buffer.concat(c),u=new URL(q.url,'http://x');
 const J=(s,o)=>{r.writeHead(s,{'content-type':'application/json'});r.end(JSON.stringify(o))};
 if(u.pathname.startsWith('/auth/v1/token')){const e=JSON.parse(body).email;if(!U[e]||JSON.parse(body).password!=='12345678')return J(400,{error:'invalid_grant',error_description:'Invalid login credentials',msg:'Invalid login credentials'});const id='00000000-0000-0000-0000-00000000000'+U[e];return J(200,{access_token:jwt(id),token_type:'bearer',expires_in:36000,refresh_token:'r',user:{id,email:e,aud:'authenticated'}})}
 if(u.pathname==='/auth/v1/signup')return J(200,{id:'9',email:JSON.parse(body).email,aud:'authenticated',identities:[{}]});if(u.pathname.startsWith('/auth/v1/'))return J(200,{});
 if(u.pathname.startsWith('/storage/v1/')){if(arq.has(u.pathname))return J(400,{statusCode:'409',error:'Duplicate',message:'The resource already exists'});arq.add(u.pathname);return J(200,{Key:u.pathname,Id:'1'})}
 if(u.pathname.startsWith('/rest/v1/')){const h={...q.headers};delete h.host;const p=http.request({port:3999,path:q.url.slice(8),method:q.method,headers:h},x=>{r.writeHead(x.statusCode,x.headers);x.pipe(r)});p.end(body);return}
 let f=path.join('/home/claude/repo_analista',u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname);if(!fs.existsSync(f)){r.writeHead(404);return r.end()}
 r.writeHead(200,{'content-type':{'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'}[path.extname(f)]||'application/octet-stream'});r.end(fs.readFileSync(f))})}).listen(8088);
