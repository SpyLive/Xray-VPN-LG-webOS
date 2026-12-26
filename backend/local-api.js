'use strict';
// Local privileged API, separate from the temporary LAN HTTPS panel.
var http=require('http'),fs=require('fs'),cp=require('child_process');
var D='/media/developer/xray-vpn/ui',HOST='127.0.0.1',PORT=8767,ORIGIN='http://127.0.0.1:8767',VERSION='1.1.0';
var token=fs.readFileSync(D+'/local-token','utf8').trim();
if(!/^[a-f0-9]{64}$/.test(token))throw Error('Local token missing or invalid');
var busy=false,actions=['status','start','stop','restart','enable','disable','notifications','logs','activate','import','edit','rename','delete','export','panel-start','panel-stop'];
function equal(a,b){if(typeof a!=='string'||a.length!==b.length)return false;var s=0;for(var i=0;i<b.length;i++)s|=a.charCodeAt(i)^b.charCodeAt(i);return s===0;}
function send(res,code,body){if(res.finished||res.destroyed)return;res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body));}
function validate(j){
 if(!j||typeof j!=='object'||Array.isArray(j)||actions.indexOf(j.action)<0)throw Error('Недопустимое действие');
 var d=j.data||{},a=j.action;
 if(typeof d!=='object'||Array.isArray(d))throw Error('Неверные данные');
 if(['activate','edit','rename','delete','export'].indexOf(a)>=0&&(typeof d.id!=='string'||! /^(original|[a-f0-9]{24})$/.test(d.id)))throw Error('Неверный профиль');
 if(['import','edit','rename'].indexOf(a)>=0&&d.name!==undefined&&(typeof d.name!=='string'||d.name.length>80))throw Error('Неверное имя');
 if(['import','edit'].indexOf(a)>=0&&(typeof d.value!=='string'||d.value.length>65536))throw Error('Неверный профиль');
 return {action:a,data:{id:d.id,name:d.name,value:d.value}};
}
function execute(j,res){
 var a=j.action,d=j.data,args=[a];if(a==='activate')args.push(d.id);
 busy=true;var ch,done=false,out='',overflow=false,timer;
 function complete(code,obj){if(done)return;done=true;clearTimeout(timer);busy=false;send(res,code,obj);}
 try{ch=cp.spawn(D+'/control',args,{stdio:['pipe','pipe','pipe']});}catch(e){complete(500,{error:'Служба недоступна'});return;}
 // Do not kill a controller transaction on client disconnect or timeout;
 // the existing flock and controller rollback must be allowed to finish.
 timer=setTimeout(function(){send(res,504,{error:'Команда ещё выполняется; проверьте статус позже'});},170000);
 ch.stderr.on('data',function(){});
 ch.stdout.on('data',function(c){if(overflow)return;out+=c;if(out.length>262144){overflow=true;out='';}});
 ch.on('error',function(){complete(500,{error:'Ошибка запуска службы'});});
 ch.on('close',function(code){if(overflow||code!==0){complete(500,{error:'Ошибка службы'});return;}try{var r=JSON.parse(out);if(!r||typeof r!=='object')throw Error('response');if(a==='status')r.apiVersion=VERSION;complete(r.error?400:200,r);}catch(e){complete(500,{error:'Ошибка ответа службы'});}});
 ch.stdin.on('error',function(){});
 ch.stdin.end(['import','edit','rename','delete','export'].indexOf(a)>=0?JSON.stringify(d):'');
}
var server=http.createServer(function(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'");
 var origin=req.headers.origin;
 if(req.connection.remoteAddress!==HOST||req.headers.host!==HOST+':'+PORT||(origin!==undefined&&origin!=='null'&&origin!==ORIGIN)){send(res,403,{error:'Доступ запрещён'});return;}
 // Packaged file:// apps typically send Origin: null; a random token is still
 // mandatory. Do not allow arbitrary origins, credentials, or wildcard CORS.
 if(origin!==undefined){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
 if(req.method==='OPTIONS'&&req.url==='/api'){
  if(req.headers['access-control-request-method']!=='POST'){send(res,403,{error:'Доступ запрещён'});return;}
  var h=(req.headers['access-control-request-headers']||'').toLowerCase().split(',');
  for(var i=0;i<h.length;i++)if(h[i].trim()&&['content-type','x-xray-token'].indexOf(h[i].trim())<0){send(res,403,{error:'Доступ запрещён'});return;}
  res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type, X-Xray-Token','Access-Control-Max-Age':'300'});res.end();return;
 }
 var assets={'/':'index.html','/style.css':'style.css','/ui.js':'ui.js','/icon.png':'icon.png'};
 if(req.method==='GET'&&Object.prototype.hasOwnProperty.call(assets,req.url)){
  var f=assets[req.url],types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'application/javascript; charset=utf-8',png:'image/png'};
  var file=fs.createReadStream(D+'/www/'+f);file.on('error',function(){if(!res.headersSent)send(res,404,{error:'Не найдено'});else res.end();});file.on('open',function(){res.writeHead(200,{'Content-Type':types[f.split('.').pop()]});file.pipe(res);});return;
 }
 if(req.method!=='POST'||req.url!=='/api'||req.headers['content-type']!=='application/json'){send(res,404,{error:'Не найдено'});return;}
 if(!equal(req.headers['x-xray-token'],token)){send(res,401,{error:'Неверный локальный ключ'});return;}
 if(busy){send(res,409,{error:'Команда уже выполняется'});return;}
 var body='',len=0,ended=false,readTimer=setTimeout(function(){ended=true;send(res,408,{error:'Тайм-аут запроса'});req.destroy();},10000);
 req.setEncoding('utf8');req.on('error',function(){ended=true;clearTimeout(readTimer);});
 req.on('close',function(){clearTimeout(readTimer);});
 req.on('data',function(c){if(ended)return;len+=Buffer.byteLength(c);if(len>131072){ended=true;clearTimeout(readTimer);send(res,413,{error:'Слишком большой запрос'});req.destroy();}else body+=c;});
 req.on('end',function(){clearTimeout(readTimer);if(ended)return;if(busy){send(res,409,{error:'Команда уже выполняется'});return;}var j;try{j=validate(JSON.parse(body));}catch(e){send(res,400,{error:'Неверный запрос'});return;}execute(j,res);});
});
server.maxConnections=16;server.setTimeout(180000);server.listen(PORT,HOST);
