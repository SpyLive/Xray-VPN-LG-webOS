'use strict';
var fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
var dir=path.join(__dirname,'../app'),html=fs.readFileSync(dir+'/index.html','utf8'),nodes={},commands=[],focus;
function element(id){return {id:id,tagName:'BUTTON',children:[],textContent:'',offsetWidth:100,hidden:false,focus:function(){focus=this;},appendChild:function(n){this.children.push(n);this.firstChild=this.children[0];},removeChild:function(){this.children.shift();this.firstChild=this.children[0];},getBoundingClientRect:function(){return {left:0,right:100,top:0,bottom:100};}};}
html.replace(/id="([^"]+)"/g,function(_,id){nodes[id]=element(id);});
var mockStatus={apiVersion:'1.1.0',state:'CONNECTED',desired:true,domain:'example.org',endpoint:'192.0.2.1:443',publicIP:'203.0.113.1',autostart:true,rx:51200,tx:1024,ramKB:17600,profiles:[{id:'original',name:'Текущий профиль'}],active:'original'};
var document={getElementById:function(id){return nodes[id];},createElement:function(){return element('profile');},addEventListener:function(){},querySelectorAll:function(){return [];}};
var m=require('./local-xhr-mock'),stored='',ipcCalls=0,win={localStorage:{getItem:function(){return stored;},setItem:function(k,v){stored=v;}},PalmServiceBridge:function(){this.call=function(uri,data){ipcCalls++;assert.ok(JSON.parse(data).command.indexOf('/backend/install.sh && cat /media/developer/xray-vpn/ui/local-token')>=0);this.onservicecallback(JSON.stringify({returnValue:true,stdoutString:'UI_READY\n'+m.KEY+'\n'}));};}},context={location:{protocol:'file:'},document:document,window:win,XMLHttpRequest:m.make(commands,[],mockStatus),setTimeout:function(){return 1;},clearTimeout:function(){},setInterval:function(){},confirm:function(){return true;}};
vm.runInNewContext(fs.readFileSync(dir+'/ui.js','utf8'),context);
assert.equal(nodes.state.textContent,'VPN подключён');
assert.equal(nodes.profiles.children[0].textContent,'Текущий профиль ✓');
assert.equal(nodes.toggle.textContent,'Отключить VPN');
assert.equal(nodes.rx.textContent,'50.0 КиБ');
nodes.toggle.onclick();
assert.deepEqual(commands,['status','stop']);
assert.equal(focus.id,'refresh');
assert.equal(ipcCalls,1);assert.equal(stored,m.KEY);vm.runInNewContext(fs.readFileSync(dir+'/ui.js','utf8'),context);assert.equal(ipcCalls,1);console.log('PASS: one-time fixed IPC provisioning, key persistence, no IPC after relaunch');
