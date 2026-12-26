'use strict';
var fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
var dir=path.join(__dirname,'../app'),html=fs.readFileSync(dir+'/index.html','utf8'),nodes={},commands=[],focus;
function element(id){return {id:id,tagName:'BUTTON',children:[],textContent:'',offsetWidth:100,hidden:false,focus:function(){focus=this;},appendChild:function(n){this.children.push(n);this.firstChild=this.children[0];},removeChild:function(){this.children.shift();this.firstChild=this.children[0];},getBoundingClientRect:function(){return {left:0,right:100,top:0,bottom:100};}};}
html.replace(/id="([^"]+)"/g,function(_,id){nodes[id]=element(id);});
var mockStatus={state:'CONNECTED',desired:true,domain:'example.org',endpoint:'192.0.2.1:443',publicIP:'203.0.113.1',autostart:true,rx:51200,tx:1024,ramKB:17600,profiles:[{id:'original',name:'Текущий профиль'}],active:'original'};
var document={getElementById:function(id){return nodes[id];},createElement:function(){return element('profile');},addEventListener:function(){},querySelectorAll:function(){return [];}};
var context={location:{protocol:'file:'},document:document,window:{PalmServiceBridge:function(){this.call=function(uri,data){assert.equal(uri,'luna://org.webosbrew.hbchannel.service/exec');var c=JSON.parse(data).command;commands.push(c);this.onservicecallback(JSON.stringify({returnValue:true,stdoutString:c.indexOf('/backend/install.sh')>=0?'UI_READY':JSON.stringify(mockStatus)}));};}},setTimeout:function(){return 1;},clearTimeout:function(){},setInterval:function(){},confirm:function(){return true;}};
vm.runInNewContext(fs.readFileSync(dir+'/ui.js','utf8'),context);
assert.equal(nodes.state.textContent,'VPN подключён');
assert.equal(nodes.profiles.children[0].textContent,'Текущий профиль ✓');
assert.equal(nodes.toggle.textContent,'Отключить VPN');
assert.equal(nodes.rx.textContent,'50.0 КиБ');
nodes.toggle.onclick();
assert.deepEqual(commands,['/bin/sh /media/developer/apps/usr/palm/applications/org.xrayvpn.lg/backend/install.sh','/media/developer/xray-vpn/ui/control status','/media/developer/xray-vpn/ui/control stop']);
assert.equal(focus.id,'refresh');
console.log('PASS: ES5 UI logic with mocked Homebrew IPC and fixed command dispatch');
