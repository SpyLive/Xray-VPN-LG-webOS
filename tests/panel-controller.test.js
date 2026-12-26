'use strict';
// Exercise real TLS listener and controller startup with simulated TV network paths.
var fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),assert=require('assert'),src=path.join(__dirname,'../backend'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'xray-panel-'));
function write(p,s){fs.writeFileSync(p,s);}
function exec(bin,args){return cp.spawnSync(bin,args,{encoding:'utf8',timeout:45000});}
function call(a){var r=exec(process.execPath,[tmp+'/ui/controller.js',a]);assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);}
try{
 fs.mkdirSync(tmp+'/ui');fs.mkdirSync(tmp+'/ui/www');fs.mkdirSync(tmp+'/state');fs.mkdirSync(tmp+'/bin');
 fs.cpSync(src+'/QRCode',tmp+'/ui/QRCode',{recursive:true});fs.copyFileSync(src+'/model.js',tmp+'/ui/model.js');fs.copyFileSync(path.join(__dirname,'../app/index.html'),tmp+'/ui/www/index.html');
 write(tmp+'/bin/ip','#!/bin/sh\ncase "$2" in route) echo "default via 127.0.0.1 dev wlan0";; addr) echo "inet 127.0.0.1/8";; esac\n');fs.chmodSync(tmp+'/bin/ip',448);
 write(tmp+'/ui/controller.js',fs.readFileSync(src+'/controller.js','utf8').replace("B='/media/developer/xray-vpn'","B="+JSON.stringify(tmp)).replace("NODE='/usr/bin/node'","NODE="+JSON.stringify(process.execPath)).replace("function executable(name){","function executable(name){if(name==='ip')return "+JSON.stringify(tmp+'/bin/ip')+";"));
 write(tmp+'/ui/panel.js',fs.readFileSync(src+'/panel.js','utf8').replace("D='/media/developer/xray-vpn/ui'","D="+JSON.stringify(tmp+'/ui')));
 var r=call('panel-start');assert.ok(!r.error,r.error);assert.equal(r.url,'https://127.0.0.1:8766/');assert.ok(/^[a-f0-9]{32}$/.test(r.token));assert.equal(r.qr.length,37);
 var c=exec('curl',['-fsS','--noproxy','*','--cacert',tmp+'/ui/tls.crt',r.url]);assert.equal(c.status,0,c.stderr);assert.ok(c.stdout.indexOf('Xray VPN')>=0);
 assert.ok(call('panel-stop').message);assert.ok(!fs.existsSync(tmp+'/ui/panel-auth.json'));assert.ok(!fs.existsSync(tmp+'/ui/panel.pid'));
 console.log('PASS: controller generates certificate, launches real HTTPS panel, QR, and stops panel (mock TV network)');
}finally{var pid=tmp+'/ui/panel.pid';if(fs.existsSync(pid))try{process.kill(Number(fs.readFileSync(pid,'utf8')),'SIGTERM');}catch(e){}fs.rmSync(tmp,{recursive:true,force:true});}
