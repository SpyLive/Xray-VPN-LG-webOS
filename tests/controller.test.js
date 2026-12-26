'use strict';
var fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),assert=require('assert'),src=path.join(__dirname,'../backend'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'xray-manager-'));
function write(p,s){fs.writeFileSync(p,s);}
try{
 ['ui','ui/profiles','config','state','bin'].forEach(function(n){fs.mkdirSync(tmp+'/'+n);});
 fs.cpSync(src+'/QRCode',tmp+'/ui/QRCode',{recursive:true});fs.copyFileSync(src+'/model.js',tmp+'/ui/model.js');
 write(tmp+'/ui/controller.js',fs.readFileSync(src+'/controller.js','utf8').replace("B='/media/developer/xray-vpn'","B="+JSON.stringify(tmp)).replace("/var/lib/webosbrew/init.d/95-xray-vpn",tmp+"/state/autostart"));
 write(tmp+'/bin/xray','#!/bin/sh\nexit 0\n');fs.chmodSync(tmp+'/bin/xray',448);
 write(tmp+'/bin/xray-vpn','#!/bin/sh\ncase "$1" in enable) touch "'+tmp+'/state/autostart"; chmod 755 "'+tmp+'/state/autostart";; disable) rm -f "'+tmp+'/state/autostart";; esac\nexit 0\n');fs.chmodSync(tmp+'/bin/xray-vpn',448);
 function call(a,d,hex){var args=[tmp+'/ui/controller.js',a];if(hex)args.push(hex);var r=cp.spawnSync(process.execPath,args,{input:d===undefined?'':JSON.stringify(d),encoding:'utf8'});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);}
 var s='vless://01234567-89ab-cdef-0123-456789abcdef@example.org:443?security=tls&type=xhttp&mode=packet-up';
 assert.ok(call('import',{value:s,name:'Test'}).message);
 var id=fs.readdirSync(tmp+'/ui/profiles')[0].slice(0,-5);
 assert.ok(call('request-hex',undefined,Buffer.from(JSON.stringify({action:'rename',data:{id:id,name:'Тест'}})).toString('hex')).message);
 var e=call('export',{id:id});assert.equal(e.name,'Тест');assert.equal(JSON.parse(e.value).settings.vnext[0].address,'example.org');
 assert.ok(call('edit',{id:id,name:'Edited',value:s}).message);
 assert.ok(call('activate',undefined,id).message);
 assert.equal(fs.readFileSync(tmp+'/ui/active','utf8'),id);
 assert.ok(call('delete',{id:id}).error);
 assert.ok(call('import',undefined).error);
 assert.strictEqual(call('enable').autostart,true);assert.strictEqual(call('disable').autostart,false);
 assert.strictEqual(call('notifications').notifications,true);assert.strictEqual(call('notifications').notifications,false);
 assert.ok(call('import',{value:s+'bad',name:'invalid'}).error);
 console.log('PASS: controller stdin, hex request, CRUD, activation while disabled, active deletion blocked (mock Xray/service)');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
