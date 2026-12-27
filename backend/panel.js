'use strict';
var fs=require('fs'), https=require('https'), cp=require('child_process'), common=require('./http-common');
var D=process.env.XRAY_VPN_UI||'/media/developer/xray-vpn/ui';
var cfg=JSON.parse(fs.readFileSync(D+'/panel-auth.json','utf8'));
var version=fs.readFileSync(D+'/release','utf8').trim();
var origin='https://'+cfg.ip+':8766', failed=0, windowStart=Date.now();
var handle=common.api(D,version,false);
var server=https.createServer({key:fs.readFileSync(D+'/tls.key'),cert:fs.readFileSync(D+'/tls.crt'),secureProtocol:'TLSv1_2_method'},function(req,res){
    common.headers(res);
    if(Date.now()>cfg.expires||req.headers.host!==cfg.ip+':8766'||
        (req.headers.origin!==undefined&&req.headers.origin!==origin)){
        common.send(res,403,{error:'Доступ запрещён'});return;
    }
    if(common.asset(D,req,res,false))return;
    if(req.method!=='POST'||req.url!=='/api'||req.headers['content-type']!=='application/json'){
        common.send(res,404,{error:'Не найдено'});return;
    }
    if(Date.now()-windowStart>60000){windowStart=Date.now();failed=0;}
    if(failed>=15){common.send(res,429,{error:'Повторите через минуту'});return;}
    if(!common.equal(req.headers['x-xray-token'],cfg.token)){
        failed++;common.send(res,401,{error:'Неверный код'});return;
    }
    handle(req,res);
});
server.maxConnections=16;
server.setTimeout(180000);
server.listen(8766,cfg.ip);
setInterval(function(){
    var r=cp.spawnSync(cfg.ipcmd||'/sbin/ip',['-4','addr','show','dev',cfg.wan],{encoding:'utf8',timeout:2000});
    if(r.status!==0||!r.stdout||r.stdout.indexOf('inet '+cfg.ip+'/')<0)process.exit(0);
},3000);
setTimeout(function(){server.close();process.exit(0);},Math.max(1,cfg.expires-Date.now()));
