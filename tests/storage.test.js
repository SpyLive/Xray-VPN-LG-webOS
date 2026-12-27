'use strict';
var fs=require('fs'),os=require('os'),cp=require('child_process'),assert=require('assert'),s=require('../backend/storage');
var b=os.tmpdir()+'/xray-journal-'+require('crypto').randomBytes(8).toString('hex');fs.mkdirSync(b,448);
try{
 ['state','ui','config','proc','proc/sys','proc/sys/kernel','proc/sys/kernel/random','proc/42'].forEach(function(n){fs.mkdirSync(b+'/'+n);});
 var j=b+'/state/activation.json',old='{"old":true}';
 s.write(b+'/proc/sys/kernel/random/boot_id','boot-a');
 s.write(b+'/proc/42/cmdline','node\u0000'+b+'/ui/controller.js\u0000activate\u0000');
 s.write(b+'/config/client.json','{"new":true}');s.write(b+'/ui/active','new');
 s.write(j,JSON.stringify({pid:42,boot:'boot-a',old:old,active:'original'}));
 assert.equal(s.recover(b,b+'/proc'),false);assert.ok(fs.existsSync(j));
 s.write(b+'/proc/sys/kernel/random/boot_id','boot-b');
 assert.equal(s.recover(b,b+'/proc'),true);assert.equal(fs.readFileSync(b+'/config/client.json','utf8'),old);
 assert.equal(fs.readFileSync(b+'/ui/active','utf8'),'original');assert.ok(!fs.existsSync(j));
 assert.equal(fs.statSync(b+'/config/client.json').mode&511,384);
 console.log('PASS: durable activation journal, live owner, interrupted boot recovery');
}finally{cp.spawnSync('/bin/rm',['-rf',b]);}
