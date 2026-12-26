'use strict';
// Emulate delayed Luna responses (not the modern DOM or a physical LG).
var fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
var dir=path.join(__dirname,'../app'),html=fs.readFileSync(dir+'/index.html','utf8'),nodes={},commands=[],answers=[],intervals=[],focus,events={},doc;
function node(id,hidden){return {id:id,tagName:'BUTTON',children:[],textContent:'',offsetWidth:100,hidden:!!hidden,scrollTop:0,width:270,focus:function(){focus=this;doc.activeElement=this;if(this.onfocus)this.onfocus();},appendChild:function(n){this.children.push(n);this.firstChild=this.children[0];},removeChild:function(){this.children.shift();this.firstChild=this.children[0];},querySelectorAll:function(){return this.children;},getContext:function(){return {fillRect:function(){}};},getBoundingClientRect:function(){return {left:0,right:100,top:0,bottom:100};}};}
html.replace(/<[^>]+\bid="([^"]+)"[^>]*>/g,function(tag,id){nodes[id]=node(id,/\bhidden\b/.test(tag));});
doc={getElementById:function(id){return nodes[id];},createElement:function(){return node('profile');},addEventListener:function(n,cb){events[n]=cb;},querySelectorAll:function(){return [];},activeElement:null};
var state={state:'CONNECTED',desired:true,domain:'example.org',endpoint:'192.0.2.1:443',publicIP:'203.0.113.1',autostart:true,notifications:false,rx:51200,tx:1024,ramKB:17600,profiles:[{id:'original',name:'Current'}],active:'original'};
var ctx={location:{protocol:'file:'},document:doc,window:{PalmServiceBridge:function(){this.call=function(uri,data){var self=this,c=JSON.parse(data).command;commands.push(c);answers.push(function(v){self.onservicecallback(JSON.stringify({returnValue:true,stdoutString:typeof v==='string'?v:JSON.stringify(v)}));});};}},setTimeout:function(){return 1;},clearTimeout:function(){},setInterval:function(fn){intervals.push(fn);},confirm:function(){return true;}};
function answer(v){assert.ok(answers.length);answers.shift()(v);}
function last(s){assert.ok(commands[commands.length-1].endsWith(s),commands[commands.length-1]);}
function back(){events.keydown({keyCode:461,preventDefault:function(){}});}
vm.runInNewContext(fs.readFileSync(dir+'/ui.js','utf8'),ctx);
answer('UI_INSTALL_REQUIRED');last('install.sh');answer('UI_READY');assert.ok(commands[commands.length-1].indexOf('UI_INSTALL_REQUIRED')>=0);
nodes.auto.onclick();assert.equal(answers.length,1);assert.ok(nodes.message.textContent.indexOf('очереди')>=0);
answer(state);last('disable');answer({autostart:false,message:'OK'});assert.equal(nodes.auto.textContent,'Автозапуск: выкл.');
state.autostart=false;
intervals[0]();last('status');nodes.notify.onclick();answer(state);last('notifications');answer({notifications:true});assert.equal(nodes.notify.textContent,'Уведомления: вкл.');
state.notifications=true;
intervals[0]();nodes.logs.onclick();answer(state);last('logs');assert.equal(nodes.logBox.hidden,false);answer({logs:'test log'});assert.equal(nodes.diagnostic.textContent,'test log');assert.equal(focus.id,'diagnostic');events.keydown({keyCode:40,preventDefault:function(){}});assert.equal(nodes.diagnostic.scrollTop,90);back();assert.equal(nodes.logBox.hidden,true);assert.equal(focus.id,'logs');
intervals[0]();nodes.panel.onclick();answer(state);last('panel-start');assert.equal(nodes.panelInfo.hidden,false);assert.ok(nodes.panelError.textContent.indexOf('Запуск')>=0);
answer({url:'https://192.0.2.1:8766/',token:'test-token',fingerprint:'test-fingerprint',expires:Date.now()+900000,qr:['101','010','101']});
assert.equal(nodes.qr.hidden,false);assert.ok(nodes.panelAddress.textContent.indexOf('https://')===0);
nodes.panelStop.onclick();last('panel-stop');answer({message:'closed'});assert.equal(nodes.panelInfo.hidden,true);assert.equal(focus.id,'panel');
nodes.panel.onclick();answer({error:'test error'});assert.equal(nodes.panelInfo.hidden,false);assert.equal(nodes.panelError.textContent,'test error');
console.log('PASS: delayed IPC preserves click, toggles confirm, modal logs scroll/back, panel success/error/close');
