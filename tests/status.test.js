'use strict';
var fs=require('fs'), os=require('os'), cp=require('child_process'), assert=require('assert'), status=require('../backend/status');
var b=os.tmpdir()+'/xray-status-'+require('crypto').randomBytes(8).toString('hex');
fs.mkdirSync(b,448);
function put(p,s){fs.writeFileSync(b+'/'+p,s);}
try{
 ['state','ui','ui/profiles','config','proc','proc/42','proc/43','proc/net','sys','sys/class','sys/class/net','sys/class/net/xray0','sys/class/net/xray0/statistics','bin'].forEach(function(n){fs.mkdirSync(b+'/'+n);});
 put('state/status','CONNECTED');put('state/enabled','');put('state/xray.pid','42');put('state/supervisor.pid','43');put('proc/43/cmdline','/bin/sh\u0000'+b+'/bin/xray-vpn\u0000supervisor\u0000');
 put('state/public.ip','203.0.113.8');put('state/server.ip','192.0.2.1');put('state/connected.since','123');
 fs.symlinkSync(b+'/bin/xray',b+'/proc/42/exe');put('proc/42/status','VmRSS: 12345 kB');
 put('proc/net/route','Iface Destination Gateway Flags RefCnt Use Metric Mask\nxray0 00000000 00000000 0001 0 0 0 00000080\nxray0 00000080 00000000 0001 0 0 0 00000080\n');
 put('sys/class/net/xray0/statistics/rx_bytes','456');put('sys/class/net/xray0/statistics/tx_bytes','789');
 var cfg={outbounds:[{protocol:'vless',settings:{vnext:[{address:'example.org',port:443,users:[{id:'synthetic'}]}]}}]};
 put('config/client.json',JSON.stringify(cfg));put('ui/profiles/original.json',JSON.stringify({name:'Test',config:cfg}));
 put('ui/profiles/aaaaaaaaaaaaaaaaaaaaaaaa.json','');
 var opts={proc:b+'/proc',sys:b+'/sys',hook:b+'/hook'},r=status.collect(b,opts);
 assert.equal(r.state,'CONNECTED');assert.equal(r.endpoint,'192.0.2.1:443');assert.equal(r.ramKB,12345);assert.equal(r.rx,456);
 assert.equal(r.profiles.length,2);assert.ok(r.profiles.some(function(p){return p.corrupt;}));assert.ok(JSON.stringify(r).indexOf('synthetic')<0);
 assert.ok(r.supervisorRunning);put('proc/43/cmdline','unrelated');assert.equal(status.collect(b,opts).state,'DEGRADED');
 put('proc/net/route','');assert.equal(status.collect(b,opts).state,'DEGRADED');
 fs.unlinkSync(b+'/proc/42/exe');assert.equal(status.collect(b,opts).state,'DEGRADED');
 put('state/status','DIRECT');assert.equal(status.collect(b,opts).publicIP,'');
 console.log('PASS: read-only status, live PID/route validation, counters, corrupt profile, no secret');
}finally{cp.spawnSync('/bin/rm',['-rf',b]);}
