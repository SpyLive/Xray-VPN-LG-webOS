'use strict';
// Mock launcher only: no dashboard, no XHR or IPC on healthy restarts.
var fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path'),KEY=require('./local-xhr-mock').KEY;
var dir=path.join(__dirname,'../app'),html=fs.readFileSync(dir+'/launcher.html','utf8'),code=fs.readFileSync(dir+'/launcher.js','utf8');
function launch(saved,healthy,ipcOK,responses){
 var nodes={},calls=0,redirect='',images=[],timers=[],storage=saved,focus;
 html.replace(/id="([^"]+)"/g,function(_,id){nodes[id]={id:id,hidden:id==='recovery',value:'',focus:function(){focus=id;}};});
 var ctx={document:{getElementById:function(id){return nodes[id];},addEventListener:function(){}},window:{localStorage:{getItem:function(){return storage;},setItem:function(k,v){storage=v;}},PalmServiceBridge:function(){this.call=function(uri,data){calls++;assert.ok(JSON.parse(data).command.indexOf('/backend/install.sh && cat /media/developer/xray-vpn/ui/local-token')>=0);assert.ok(JSON.parse(data).command.indexOf('export PATH=/usr/sbin:/usr/bin:/sbin:/bin;')===0);this.onservicecallback(JSON.stringify(responses?responses.shift():{returnValue:ipcOK,stdoutString:ipcOK?'UI_READY\n'+KEY+'\n':''}));};}},location:{replace:function(url){redirect=url;}},Image:function(){var self=this;Object.defineProperty(this,'src',{set:function(url){assert.equal(url,'http://127.0.0.1:8767/ready-__APP_VERSION__.png');images.push(self);}});},setTimeout:function(fn,ms){timers.push({fn:fn,ms:ms});return timers.length;},clearTimeout:function(){}};
 vm.runInNewContext(code,ctx);
 function probe(ok){var i=images.shift();assert.ok(i);(ok?i.onload:i.onerror)();}
 probe(healthy);
 return {nodes:nodes,probe:probe,timers:timers,calls:function(){return calls;},redirect:function(){return redirect;},stored:function(){return storage;},focus:function(){return focus;}};
}
var a=launch(KEY,true,false);assert.equal(a.calls(),0);assert.equal(a.redirect(),'http://127.0.0.1:8767/#local='+KEY);
var b=launch(KEY,false,true);assert.equal(b.calls(),1);b.probe(true);assert.equal(b.redirect(),a.redirect());assert.equal(b.stored(),KEY);
var c=launch('',true,true);assert.equal(c.calls(),1);c.probe(true);assert.equal(c.redirect(),a.redirect());
var d=launch(KEY,false,false);assert.equal(d.calls(),1);assert.equal(d.nodes.recovery.hidden,false);assert.equal(d.redirect(),'');assert.equal(d.focus(),'retry');d.nodes.retry.onclick();d.probe(false);assert.equal(d.calls(),1);d.nodes.retry.onclick();d.probe(true);assert.equal(d.redirect(),a.redirect());
var e=launch('',true,false);assert.equal(e.nodes.recovery.hidden,false);e.nodes.key.value=KEY;e.nodes.connect.onclick();e.probe(true);assert.equal(e.redirect(),a.redirect());
// IPC messages and raw output may carry secrets: only safe phase/code appear.
var f=launch('',false,false,[{returnValue:false,stdoutString:'XRAY_SETUP_ERROR:root\n'+KEY,errorCode:-1,errorText:'secret '+KEY}]);
assert.ok(f.nodes.detail.textContent.indexOf('root')>=0);
assert.ok(f.nodes.detail.textContent.indexOf(KEY)<0);
assert.equal(f.calls(),1);
var g=launch('',false,false,[{returnValue:false,errorText:'service not found'},{returnValue:true,stdoutString:'UI_READY\n'+KEY+'\n'}]);
assert.equal(g.calls(),1);
g.timers.filter(function(t){return t.ms===2000;})[0].fn();
assert.equal(g.calls(),2);g.probe(true);assert.equal(g.redirect(),a.redirect());
var h=launch('',false,false,[{returnValue:false,errorText:'permission denied: service not found',errorCode:-1}]);
assert.equal(h.calls(),1);assert.ok(h.nodes.detail.textContent.indexOf('отклонил')>=0);
assert.ok(!h.timers.some(function(t){return t.ms===2000;}));
assert.ok(html.indexOf('id="dash"')<0);assert.ok(fs.readFileSync(dir+'/ui.js','utf8').indexOf('PalmServiceBridge')<0);
console.log('PASS: healthy launch without IPC, first setup, old version upgrade, recovery, SSH key, single dashboard');
