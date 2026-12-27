'use strict';
// Shared HTTP policy. The two listeners retain their distinct bind/Host/token rules.
var fs = require('fs'), cp = require('child_process'), status = require('./status');
var actions = ['status','start','stop','restart','enable','disable','notifications','logs',
    'activate','import','edit','rename','delete','export'];
var assets = {'/':'index.html','/style.css':'style.css','/ui.js':'ui.js','/icon.png':'icon.png'};
var types = {html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',
    js:'application/javascript; charset=utf-8',png:'image/png'};
function equal(a,b) {
    if (typeof a !== 'string' || a.length !== b.length) return false;
    var n=0;
    for (var i=0;i<b.length;i++) n |= a.charCodeAt(i)^b.charCodeAt(i);
    return n===0;
}
function send(res,code,body) {
    if (res.finished || res.destroyed) return;
    res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify(body));
}
function headers(res) {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'");
}
function asset(dir,req,res,probe) {
    var name=probe?'icon.png':assets[req.url];
    if (req.method!=='GET'||(!probe&&!Object.prototype.hasOwnProperty.call(assets,req.url))) return false;
    var file=fs.createReadStream(dir+'/www/'+name);
    file.on('error',function(){if(!res.headersSent)send(res,404,{error:'Не найдено'});else res.end();});
    file.on('open',function(){res.writeHead(200,{'Content-Type':types[name.split('.').pop()]});file.pipe(res);});
    return true;
}
function validate(j,allowed) {
    if(!j||typeof j!=='object'||Array.isArray(j)||allowed.indexOf(j.action)<0)throw Error('Недопустимое действие');
    var a=j.action,d=j.data||{};
    if(typeof d!=='object'||Array.isArray(d))throw Error('Неверные данные');
    if(['activate','edit','rename','delete','export'].indexOf(a)>=0 &&
        (typeof d.id!=='string'||!/^(original|[a-f0-9]{24})$/.test(d.id)))throw Error('Неверный профиль');
    if(['import','edit','rename'].indexOf(a)>=0&&d.name!==undefined&&
        (typeof d.name!=='string'||d.name.length>80))throw Error('Неверное имя');
    if(['import','edit'].indexOf(a)>=0&&(typeof d.value!=='string'||d.value.length>65536))throw Error('Неверный профиль');
    return {action:a,data:{id:d.id,name:d.name,value:d.value}};
}
function api(dir,version,allowPanel) {
    var busy=false, allowed=actions.concat(allowPanel?['panel-start','panel-stop']:[]);
    return function(req,res) {
        var body='',len=0,ended=false;
        var readTimer=setTimeout(function(){ended=true;send(res,408,{error:'Тайм-аут запроса'});req.destroy();},10000);
        req.setEncoding('utf8');
        req.on('error',function(){ended=true;clearTimeout(readTimer);});
        req.on('close',function(){clearTimeout(readTimer);});
        req.on('data',function(c){
            if(ended)return;
            len+=Buffer.byteLength(c);
            if(len>131072){ended=true;clearTimeout(readTimer);send(res,413,{error:'Слишком большой запрос'});req.destroy();}
            else body+=c;
        });
        req.on('end',function(){
            clearTimeout(readTimer);
            if(ended)return;
            var j;
            try{j=validate(JSON.parse(body),allowed);}catch(e){send(res,400,{error:'Неверный запрос'});return;}
            var a=j.action,d=j.data,args=[a];
            // Status is read-only, no controller process or mutation lock.
            if(a==='status'){
                try {var r=status.collect(require('path').dirname(dir));r.apiVersion=version;r.busy=busy;send(res,200,r);}
                catch(e){send(res,500,{error:'Статус недоступен'});}
                return;
            }
            if(busy){send(res,409,{error:'Команда уже выполняется'});return;}
            if(a==='activate')args.push(d.id);
            busy=true;
            var ch,done=false,out='',overflow=false,timer;
            function complete(code,obj){if(done)return;done=true;clearTimeout(timer);busy=false;send(res,code,obj);}
            try{ch=cp.spawn(dir+'/control',args,{stdio:['pipe','pipe','pipe']});}
            catch(e){complete(500,{error:'Ошибка запуска службы'});return;}
            // Timeout/disconnect never terminates the transaction or releases its flock.
            timer=setTimeout(function(){send(res,504,{error:'Команда ещё выполняется; проверьте статус позже'});},
                Number(process.env.XRAY_VPN_REQUEST_TIMEOUT)||170000);
            ch.stderr.on('data',function(){});
            ch.stdout.on('data',function(c){if(overflow)return;out+=c;if(out.length>262144){overflow=true;out='';}});
            ch.on('error',function(){complete(500,{error:'Ошибка запуска службы'});});
            ch.on('close',function(code){
                if(overflow||code!==0){complete(500,{error:'Ошибка службы'});return;}
                try{var r=JSON.parse(out);if(!r||typeof r!=='object')throw Error('response');complete(r.error?400:200,r);}
                catch(e){complete(500,{error:'Ошибка ответа службы'});}
            });
            ch.stdin.on('error',function(){});
            ch.stdin.end(['import','edit','rename','delete','export'].indexOf(a)>=0?JSON.stringify(d):'');
        });
    };
}
exports.equal=equal;
exports.send=send;
exports.headers=headers;
exports.asset=asset;
exports.api=api;
