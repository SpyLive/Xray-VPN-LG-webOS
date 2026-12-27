'use strict';
var fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),assert=require('assert'),m=require('../backend/model'),base=path.join(__dirname,'../backend'),tmp=path.join(os.tmpdir(),'xray-check-'+require('crypto').randomBytes(8).toString('hex'));fs.mkdirSync(tmp,448);
var input=tmp+'/client.json',output=tmp+'/runtime.json',id='01234567-89ab-cdef-0123-456789abcdef';
try{
 var cfg=m.canonical('vless://'+id+'@example.org:443?security=tls&type=xhttp&mode=packet-up&sni=example.org&extra='+encodeURIComponent(JSON.stringify({xmux:{maxConnections:1}}))).config;
 cfg.inbounds.push({tag:'socks-test',protocol:'socks',settings:{auth:'noauth'}});
 fs.writeFileSync(input,JSON.stringify(cfg));
 var r=cp.spawnSync(process.execPath,[base+'/runtime.js','runtime',input,'192.168.50.10','eth0',output]);assert.equal(r.status,0);
 var c=JSON.parse(fs.readFileSync(output,'utf8')),o=c.outbounds[0];
 assert.equal(c.inbounds.length,1);assert.equal(c.inbounds[0].protocol,'tun');assert.equal(JSON.parse(fs.readFileSync(input)).inbounds.length,2);
 assert.equal(o.settings.vnext[0].address,'192.168.50.10');assert.equal(o.settings.vnext[0].users[0].id,id);assert.equal(o.streamSettings.tlsSettings.serverName,'example.org');assert.equal(o.streamSettings.xhttpSettings.host,'example.org');assert.equal(o.streamSettings.xhttpSettings.extra.xmux.maxConnections,1);assert.equal(o.streamSettings.sockopt.interface,'eth0');assert.equal(JSON.parse(fs.readFileSync(input)).outbounds[0].settings.vnext[0].address,'example.org');assert.equal(fs.statSync(output).mode&511,384);
 console.log('PASS: runtime domain/IP separation, SNI, XHTTP host, XMUX, UUID and WAN preserve');
}finally{[input,output].forEach(function(f){if(fs.existsSync(f))fs.unlinkSync(f);});fs.rmdirSync(tmp);}
