'use strict';
var fs=require('fs'),https=require('https'),cp=require('child_process'),path=require('path');
var D='/media/developer/xray-vpn/ui',cfg=JSON.parse(fs.readFileSync(D+'/panel-auth.json','utf8')),origin='https://'+cfg.ip+':8766',busy=false,failed=0,windowStart=Date.now();
function send(res,code,obj){if(res.finished||res.destroyed)return;res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj));}
function equal(a,b){if(typeof a!=='string'||a.length!==b.length)return false;var s=0;for(var i=0;i<b.length;i++)s|=a.charCodeAt(i)^b.charCodeAt(i);return s===0;}
var server=https.createServer({key:fs.readFileSync(D+'/tls.key'),cert:fs.readFileSync(D+'/tls.crt'),secureProtocol:'TLSv1_2_method'},function(req,res){
res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'");res.setHeader('Cache-Control','no-store');
if(Date.now()>cfg.expires||req.headers.host!==cfg.ip+':8766'||(req.headers.origin&&req.headers.origin!==origin)){send(res,403,{error:'Доступ запрещён'});return;}
var assets={'/':'index.html','/style.css':'style.css','/ui.js':'ui.js','/icon.png':'icon.png'};
if(req.method==='GET'&&Object.prototype.hasOwnProperty.call(assets,req.url)){var f=assets[req.url],types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'application/javascript; charset=utf-8',png:'image/png'};var file=fs.createReadStream(D+'/www/'+f);file.on('error',function(){if(!res.headersSent)send(res,404,{error:'Не найдено'});else res.end();});file.on('open',function(){res.writeHead(200,{'Content-Type':types[f.split('.').pop()]});file.pipe(res);});return;}
if(req.method!=='POST'||req.url!=='/api'||req.headers['content-type']!=='application/json'){send(res,404,{error:'Не найдено'});return;}
if(Date.now()-windowStart>60000){windowStart=Date.now();failed=0;}if(failed>=15){send(res,429,{error:'Повторите через минуту'});return;}
if(!equal(req.headers['x-xray-token'],cfg.token)){failed++;send(res,401,{error:'Неверный код'});return;}
if(busy){send(res,409,{error:'Команда уже выполняется'});return;}
var body='',len=0,ended=false;req.setEncoding('utf8');req.on('error',function(){ended=true;});req.on('data',function(c){len+=Buffer.byteLength(c);if(len>65536*2){ended=true;send(res,413,{error:'Слишком большой запрос'});req.destroy();}else body+=c;});req.on('end',function(){if(ended)return;if(busy){send(res,409,{error:'Команда уже выполняется'});return;}var j;try{j=JSON.parse(body);}catch(e){send(res,400,{error:'Неверный JSON'});return;}if(!j||typeof j!=='object'||Array.isArray(j)){send(res,400,{error:'Неверный запрос'});return;}var a=j.action,d=j.data||{},args=[a];if(['status','start','stop','restart','enable','disable','logs','activate','import','edit','rename','delete','export','notifications'].indexOf(a)<0){send(res,400,{error:'Недопустимое действие'});return;}if(a==='activate'){if(typeof d.id!=='string'||! /^(original|[a-f0-9]{24})$/.test(d.id)){send(res,400,{error:'Неверный профиль'});return;}args.push(d.id);}busy=true;var ch,out='',done=false,overflow=false,timer;
function finish(code,obj){if(done)return;done=true;clearTimeout(timer);busy=false;send(res,code,obj);}
try{ch=cp.spawn(D+'/control',args);}catch(e){finish(500,{error:'Ошибка запуска'});return;}
timer=setTimeout(function(){send(res,504,{error:'Команда ещё выполняется; проверьте статус позже'});},170000);
ch.stderr.on('data',function(){});
ch.stdout.on('data',function(c){if(overflow)return;out+=c;if(out.length>262144){overflow=true;out='';}});
ch.on('error',function(){finish(500,{error:'Ошибка запуска'});});
ch.on('close',function(code){if(overflow||code!==0){finish(500,{error:'Ошибка службы'});return;}try{var r=JSON.parse(out);finish(r.error?400:200,r);}catch(e){finish(500,{error:'Ошибка службы'});}});
ch.stdin.on('error',function(){});ch.stdin.end(['import','edit','rename','delete','export'].indexOf(a)>=0?JSON.stringify(d):'');});
});
server.setTimeout(180000);server.listen(8766,cfg.ip);
setInterval(function(){var r=cp.spawnSync(cfg.ipcmd||'/sbin/ip',['-4','addr','show','dev',cfg.wan],{encoding:'utf8'});if(r.status!==0||!r.stdout||r.stdout.indexOf('inet '+cfg.ip+'/')<0)process.exit(0);},3000);setTimeout(function(){server.close();process.exit(0);},Math.max(1,cfg.expires-Date.now()));
