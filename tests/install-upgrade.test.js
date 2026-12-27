'use strict';
// Exercise upgrade installer in a temporary fake TV filesystem; no real root/boot changes.
var fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),assert=require('assert'),src=path.join(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'xray-upgrade-')),B=tmp+'/base',A=tmp+'/app',D=B+'/ui',hooks=tmp+'/init.d';
function write(p,s,m){fs.writeFileSync(p,s,{mode:m||384});}
function read(p){return fs.readFileSync(p,'utf8');}
try{
 ['bin','config','state','log','ui/profiles','ui/www'].forEach(function(n){fs.mkdirSync(B+'/'+n,{recursive:true});});fs.mkdirSync(hooks);
 fs.cpSync(src+'/app',A,{recursive:true});fs.mkdirSync(A+'/backend');
 ['controller.js','model.js','panel.js','runtime.js','status.js','storage.js','http-common.js','control','QR-LICENSE.txt','local-api.js'].forEach(function(n){fs.copyFileSync(src+'/backend/'+n,A+'/backend/'+n);});
 fs.cpSync(src+'/backend/QRCode',A+'/backend/QRCode',{recursive:true});fs.mkdirSync(A+'/backend/payload');
 // Stub service is identical in payload and installed. Any start/stop would write a marker.
 var vpn='#!/bin/sh\necho "$1" >> '+tmp+'/vpn-calls\n';
 write(A+'/backend/payload/xray-vpn',vpn,448);write(B+'/bin/xray-vpn',vpn,448);
 write(B+'/bin/xray','#!/bin/sh\nif [ "$1" = version ]; then echo "Xray 26.10.21 mock"; fi\nexit 0\n',448);
 write(A+'/backend/local-service','#!/bin/sh\necho "$1" >> '+tmp+'/api-calls\n',448);
 write(D+'/control','#!/bin/sh\nexit 0\n',448);
 write(D+'/release','1.1.3\n');write(D+'/local-token',new Array(65).join('b')+'\n');write(D+'/active','original');write(D+'/profiles/original.json','synthetic profile');write(D+'/profiles/aaaaaaaaaaaaaaaaaaaaaaaa.json','synthetic other profile');write(B+'/config/client.json','{"test":"mock"}');write(B+'/state/enabled','');write(B+'/state/notifications','1');write(hooks+'/95-xray-vpn','preserve existing hook',448);
 var mockBin=tmp+'/mockbin';fs.mkdirSync(mockBin);
 write(mockBin+'/id','#!/bin/sh\necho 0\n',448);
 process.env.PATH=mockBin+':'+process.env.PATH;
 process.env.XRAY_VPN_BASE=B;process.env.XRAY_VPN_APP=A;process.env.XRAY_VPN_HOOK_DIR=hooks;
 process.env.XRAY_VPN_NODE=process.execPath;process.env.XRAY_VPN_TUN_DEVICE='/dev/null';
 write(tmp+'/install.sh',read(src+'/backend/install.sh'),448);
 function install(){var r=cp.spawnSync('/bin/sh',[tmp+'/install.sh'],{encoding:'utf8',timeout:15000});assert.equal(r.status,0,r.stderr+' '+r.stdout);assert.ok(r.stdout.indexOf('UI_READY')>=0);}
 install();
 assert.equal(read(D+'/release').trim(),require('../app/appinfo.json').version);assert.equal(read(D+'/active'),'original');assert.equal(read(D+'/profiles/original.json'),'synthetic profile');assert.equal(read(D+'/profiles/aaaaaaaaaaaaaaaaaaaaaaaa.json'),'synthetic other profile');assert.equal(read(B+'/config/client.json'),'{"test":"mock"}');assert.ok(fs.existsSync(B+'/state/enabled'));assert.ok(fs.existsSync(B+'/state/notifications'));assert.equal(read(hooks+'/95-xray-vpn'),'preserve existing hook');assert.ok(!fs.existsSync(tmp+'/vpn-calls'));
 var token=read(D+'/local-token');assert.ok(/^[a-f0-9]{64}$/.test(token.trim()));assert.equal(fs.statSync(D+'/local-token').mode&511,384);assert.ok(read(hooks+'/96-xray-vpn-api').indexOf(D+'/local-service start')>=0);assert.equal(read(tmp+'/api-calls'),'start\n');assert.equal(token,new Array(65).join('b')+'\n');
 install();assert.equal(read(D+'/local-token'),token);assert.equal(read(tmp+'/api-calls'),'start\nstart\n');assert.ok(!fs.existsSync(tmp+'/vpn-calls'));
 // Fail after stopping the old VPN, swapping code and starting the new service.
 write(D+'/release','1.1.3\n');
 write(A+'/backend/payload/xray-vpn',vpn+'# changed\n',448);
 write(A+'/backend/local-service','#!/bin/sh\n[ "$1" != start ]\n',448);
 var failure=cp.spawnSync('/bin/sh',[tmp+'/install.sh'],{encoding:'utf8',timeout:15000});
 assert.notEqual(failure.status,0);
 assert.equal(read(D+'/release').trim(),'1.1.3');
 assert.equal(read(B+'/bin/xray-vpn'),vpn);
 assert.equal(read(D+'/local-token'),token);
 assert.equal(read(D+'/profiles/original.json'),'synthetic profile');
 assert.equal(read(B+'/config/client.json'),'{"test":"mock"}');
 assert.ok(read(tmp+'/vpn-calls').endsWith('start\n'));
 assert.equal(read(hooks+'/95-xray-vpn'),'preserve existing hook');
 assert.ok(read(D+'/local-service').indexOf('/api-calls')>=0);
 assert.ok(!fs.readdirSync(B).some(function(n){return n.indexOf('.upgrade.')===0;}));
 // Successful changed-service update with VPN manually off: don't start it.
 fs.unlinkSync(B+'/state/enabled');fs.unlinkSync(tmp+'/vpn-calls');
 write(A+'/backend/local-service','#!/bin/sh\nexit 0\n',448);
 install();
 assert.equal(read(tmp+'/vpn-calls'),'stop\n');
 assert.ok(!fs.existsSync(B+'/state/enabled'));
 assert.equal(read(hooks+'/95-xray-vpn'),'#!/bin/sh\n'+B+'/bin/xray-vpn boot\n');
 assert.equal(read(D+'/local-token'),token);
 console.log('PASS: upgrade preserves profiles, active config, notification/autostart/desired state, token and running VPN; repeat install idempotent (mock TV)');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
