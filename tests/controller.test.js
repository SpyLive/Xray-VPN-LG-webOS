'use strict';
var fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),assert=require('assert'),src=path.join(__dirname,'../backend'),tmp=path.join(os.tmpdir(),'xray-manager-'+require('crypto').randomBytes(8).toString('hex'));fs.mkdirSync(tmp,448);
function write(p,s){fs.writeFileSync(p,s);}
try{
 ['ui','ui/profiles','config','state','bin'].forEach(function(n){fs.mkdirSync(tmp+'/'+n);});
 fs.mkdirSync(tmp+'/ui/QRCode');fs.readdirSync(src+'/QRCode').forEach(function(n){fs.writeFileSync(tmp+'/ui/QRCode/'+n,fs.readFileSync(src+'/QRCode/'+n));});fs.writeFileSync(tmp+'/ui/model.js',fs.readFileSync(src+'/model.js'));
 write(tmp+'/ui/controller.js',fs.readFileSync(src+'/controller.js','utf8').replace("B='/media/developer/xray-vpn'","B="+JSON.stringify(tmp)).replace("/var/lib/webosbrew/init.d/95-xray-vpn",tmp+"/state/autostart"));
 write(tmp+'/bin/xray','#!/bin/sh\nexit 0\n');fs.chmodSync(tmp+'/bin/xray',448);
 write(tmp+'/bin/xray-vpn','#!/bin/sh\ncase "$1" in enable) touch "'+tmp+'/state/autostart"; chmod 755 "'+tmp+'/state/autostart";; disable) rm -f "'+tmp+'/state/autostart";; esac\nexit 0\n');fs.chmodSync(tmp+'/bin/xray-vpn',448);
 var call=function(a,d,hex){var args=[tmp+'/ui/controller.js',a];if(hex)args.push(hex);var r=cp.spawnSync(process.execPath,args,{input:d===undefined?'':JSON.stringify(d),encoding:'utf8'});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
 var s='vless://01234567-89ab-cdef-0123-456789abcdef@example.org:443?security=tls&type=xhttp&mode=packet-up';
 assert.ok(call('import',{value:s,name:'Test'}).message);
 var id=fs.readdirSync(tmp+'/ui/profiles')[0].slice(0,-5);
 assert.ok(call('request-hex',undefined,new Buffer(JSON.stringify({action:'rename',data:{id:id,name:'Тест'}})).toString('hex')).message);
 var e=call('export',{id:id});assert.equal(e.name,'Тест');assert.equal(JSON.parse(e.value).settings.vnext[0].address,'example.org');
 assert.ok(call('edit',{id:id,name:'Edited',value:s}).message);
 assert.ok(call('activate',undefined,id).message);
 assert.equal(fs.readFileSync(tmp+'/ui/active','utf8'),id);
 assert.ok(call('delete',{id:id}).error);
 assert.ok(call('import',undefined).error);
 assert.strictEqual(call('enable').autostart,true);assert.strictEqual(call('disable').autostart,false);
 assert.strictEqual(call('notifications').notifications,true);assert.strictEqual(call('notifications').notifications,false);
 assert.ok(call('import',{value:s+'bad',name:'invalid'}).error);
 var broken='aaaaaaaaaaaaaaaaaaaaaaaa',bad=tmp+'/ui/profiles/'+broken+'.json';
 write(bad,'');var status=call('status');assert.ok(!status.error,status.error);assert.ok(status.profiles.some(function(p){return p.id===broken&&p.corrupt;}));
 assert.ok(status.profiles.some(function(p){return p.id===id&&!p.corrupt;}));
 assert.equal(fs.readFileSync(bad,'utf8'),'');assert.ok(call('activate',undefined,broken).error);
 assert.ok(call('delete',{id:broken}).message);assert.ok(!fs.existsSync(bad));
 write(tmp+'/ui/profiles/original.json','{broken');assert.ok(call('import',{value:s,name:'Recovered'}).message);
 assert.equal(fs.readFileSync(tmp+'/ui/profiles/original.json','utf8'),'{broken');
 assert.equal(fs.statSync(tmp+'/ui/profiles/'+id+'.json').mode&511,384);
 assert.ok(!fs.readdirSync(tmp+'/ui/profiles').some(function(n){return n.indexOf('.new-')>=0;}));
 // Accelerate the controller's clock to simulate readiness after 60 seconds
 // and a full failed attempt, without waiting 90 real seconds.
 var script=fs.readFileSync(tmp+'/ui/controller.js','utf8');
 var sleepCall="cmd('/bin/sleep',['1'],3000)";
 assert.ok(script.indexOf(sleepCall)>=0);
 write(tmp+'/ui/controller.js',script.replace(sleepCall,"cmd("+JSON.stringify(tmp+'/bin/fake-sleep')+",['1'],3000)")+"\n");
 // Override Date.now before the action dispatch, leaving all other APIs intact.
 script=fs.readFileSync(tmp+'/ui/controller.js','utf8');
 write(tmp+'/ui/controller.js',script.replace("var action=process.argv[2]","var ticks=0;Date.now=function(){return (ticks++)*1000;};var action=process.argv[2]"));
 write(tmp+'/bin/fake-sleep','#!/bin/sh\nN=$(cat "'+tmp+'/state/ticks" 2>/dev/null || echo 0)\nN=$((N+1))\necho "$N" > "'+tmp+'/state/ticks"\nif [ "$N" = 60 ] && [ ! -f "'+tmp+'/state/fail" ]; then echo CONNECTED > "'+tmp+'/state/status"; fi\n');
 fs.chmodSync(tmp+'/bin/fake-sleep',448);
 write(tmp+'/bin/xray-vpn','#!/bin/sh\ncase "$1" in stop) rm -f "'+tmp+'/state/enabled"; echo DIRECT > "'+tmp+'/state/status";; start) touch "'+tmp+'/state/enabled"; echo CONNECTING > "'+tmp+'/state/status"; echo 0 > "'+tmp+'/state/ticks";; esac\n');
 fs.chmodSync(tmp+'/bin/xray-vpn',448);
 var other=fs.readdirSync(tmp+'/ui/profiles').filter(function(n){return n!==id+'.json'&&n!=='original.json';})[0].slice(0,-5);
 write(tmp+'/state/enabled','');
 assert.equal(call('activate',undefined,other).active,other);
 assert.equal(fs.readFileSync(tmp+'/state/ticks','utf8').trim(),'60');
 var previous=fs.readFileSync(tmp+'/config/client.json','utf8');
 write(tmp+'/state/fail','');
 assert.ok(call('activate',undefined,id).error);
 assert.equal(fs.readFileSync(tmp+'/ui/active','utf8'),other);
 assert.equal(fs.readFileSync(tmp+'/config/client.json','utf8'),previous);
 assert.ok(fs.existsSync(tmp+'/state/enabled'));
 console.log('PASS: controller stdin, hex request, CRUD, activation while disabled, active deletion blocked (mock Xray/service)');
}finally{cp.spawnSync('/bin/rm',['-rf',tmp]);}
