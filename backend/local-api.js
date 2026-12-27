'use strict';
var http=require('http'), fs=require('fs'), cp=require('child_process'), common=require('./http-common');
var D=process.env.XRAY_VPN_UI||'/media/developer/xray-vpn/ui';
var HOST='127.0.0.1', PORT=8767, ORIGIN='http://127.0.0.1:8767';
var version=fs.readFileSync(D+'/release','utf8').trim();
if(!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version))throw Error('Invalid version');
var token=fs.readFileSync(D+'/local-token','utf8').trim();
if(!/^[a-f0-9]{64}$/.test(token))throw Error('Local token missing or invalid');
var handle=common.api(D,version,true);
var server=http.createServer(function(req,res){
    common.headers(res);
    if(req.connection.remoteAddress!==HOST||req.headers.host!==HOST+':'+PORT){
        common.send(res,403,{error:'Доступ запрещён'});return;
    }
    // Public, inert version probe: no data, no token, no CORS required.
    if(req.method==='GET'&&req.url==='/ready-'+version+'.png'){common.asset(D,req,res,true);return;}
    if(req.headers.origin!==undefined&&req.headers.origin!==ORIGIN){
        common.send(res,403,{error:'Доступ запрещён'});return;
    }
    if(common.asset(D,req,res,false))return;
    if(req.method!=='POST'||req.url!=='/api'||req.headers['content-type']!=='application/json'){
        common.send(res,404,{error:'Не найдено'});return;
    }
    if(!common.equal(req.headers['x-xray-token'],token)){
        common.send(res,401,{error:'Неверный локальный ключ'});return;
    }
    handle(req,res);
});
server.maxConnections=16;
server.setTimeout(180000);
// Independent, low-frequency recovery of the VPN supervisor. The same lock
// used by the controller serializes this with stop, activation and installation.
// No HTTP action exposes this internal command.
var pending=false;
function recoverVPN(){
    if(pending)return;
    var service=require('path').dirname(D)+'/bin/xray-vpn', child;
    if(!fs.existsSync(service))return;
    pending=true;
    try{
        child=cp.spawn('/usr/bin/flock',['-n','-o',D+'/control.lock',service,'ensure'],{stdio:'ignore'});
        child.on('error',function(){pending=false;});
        child.on('close',function(){pending=false;});
    }catch(e){pending=false;}
}
server.listen(PORT,HOST,function(){
    recoverVPN();
    setInterval(recoverVPN,10000);
});
