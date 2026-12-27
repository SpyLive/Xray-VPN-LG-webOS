'use strict';
// Basic rendering and synchronous dispatch regression.
(function(){
var fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
var dir=path.join(__dirname,'../app'),html=fs.readFileSync(dir+'/index.html','utf8'),nodes={},commands=[],focus;
function element(id){return {id:id,tagName:'BUTTON',children:[],textContent:'',offsetWidth:100,hidden:false,focus:function(){focus=this;},appendChild:function(n){this.children.push(n);this.firstChild=this.children[0];},removeChild:function(){this.children.shift();this.firstChild=this.children[0];},getBoundingClientRect:function(){return {left:0,right:100,top:0,bottom:100};}};}
html.replace(/id="([^"]+)"/g,function(_,id){nodes[id]=element(id);});
var mockStatus={apiVersion:'__APP_VERSION__',state:'CONNECTED',desired:true,domain:'example.org',endpoint:'192.0.2.1:443',publicIP:'203.0.113.1',autostart:true,rx:51200,tx:1024,ramKB:17600,profiles:[{id:'original',name:'Текущий профиль'}],active:'original'};
var document={getElementById:function(id){return nodes[id];},createElement:function(){return element('profile');},addEventListener:function(){},querySelectorAll:function(){return [];}};
var m=require('./local-xhr-mock'),context={location:{protocol:'http:',hostname:'127.0.0.1',port:'8767'},document:document,window:m.window(),XMLHttpRequest:m.make(commands,[],mockStatus),setTimeout:function(){return 1;},clearTimeout:function(){},setInterval:function(){},confirm:function(){return true;}};
vm.runInNewContext(fs.readFileSync(dir+'/ui.js','utf8'),context);
assert.equal(nodes.state.textContent,'VPN подключён');
assert.equal(nodes.profiles.children[0].textContent,'Текущий профиль ✓');
assert.equal(nodes.toggle.textContent,'Отключить VPN');
assert.equal(nodes.rx.textContent,'50.0 КиБ');
nodes.toggle.onclick();
assert.deepEqual(commands,['status','stop']);
assert.equal(focus.id,'refresh');
console.log('PASS: ES5 UI logic with mocked local API (no IPC) and fixed command dispatch');

}());
// Recovery, remote navigation and focus regressions.
(function(){
var fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
var dir=path.join(__dirname,'../app'),html=fs.readFileSync(dir+'/index.html','utf8'),nodes={},commands=[],answers=[],intervals=[],timers={},serial=0,events={},cancelled=0,doc;
function node(id,tag,hidden){return {id:id,tagName:tag.toUpperCase(),children:[],textContent:'',value:'',offsetWidth:100,hidden:hidden,focus:function(){doc.activeElement=this;if(this.onfocus)this.onfocus();},blur:function(){if(doc.activeElement===this)doc.activeElement=null;},click:function(){if(!this.disabled&&this.onclick)this.onclick();},setAttribute:function(){},appendChild:function(n){this.children.push(n);this.firstChild=this.children[0];},removeChild:function(){this.children.shift();this.firstChild=this.children[0];},getBoundingClientRect:function(){return {left:0,right:100,top:0,bottom:100};}};}
html.replace(/<([a-z]+)[^>]*\bid="([^"]+)"[^>]*>/g,function(s,tag,id){nodes[id]=node(id,tag,/\bhidden\b/.test(s));});
doc={getElementById:function(id){return nodes[id];},createElement:function(tag){return node('profile',tag,false);},addEventListener:function(n,cb){events[n]=cb;},querySelectorAll:function(){return [];},activeElement:null};
var id='aaaaaaaaaaaaaaaaaaaaaaaa',status={apiVersion:'__APP_VERSION__',state:'CONNECTED',desired:true,autostart:true,profiles:[{id:'original',name:'Current'},{id:id,name:'Test'}],active:'original'};
var m=require('./local-xhr-mock'),ctx={location:{protocol:'http:',hostname:'127.0.0.1',port:'8767'},document:doc,window:m.window(),XMLHttpRequest:m.make(commands,answers),setTimeout:function(fn,ms){timers[++serial]={fn:fn,ms:ms};return serial;},clearTimeout:function(i){delete timers[i];},setInterval:function(fn){intervals.push(fn);}};
function answer(v){answers.shift()(v);}
function expire(ms){var key=Object.keys(timers).filter(function(n){return timers[n].ms===ms;})[0];assert.ok(key);var t=timers[key];delete timers[key];t.fn();}
function key(k){events.keydown({keyCode:k,preventDefault:function(){},stopPropagation:function(){}});}
vm.runInNewContext(fs.readFileSync(dir+'/ui.js','utf8'),ctx);
assert.equal(commands[0],'status');
answers[0].timeout();assert.equal(nodes.state.textContent,'Нет связи с локальным API');
var stale=answers.shift();nodes.refresh.click();assert.equal(commands.length,2);
stale(status);assert.equal(nodes.state.textContent,'Нет связи с локальным API');answer(status);
assert.equal(nodes.state.textContent,'VPN подключён');assert.equal(commands.some(function(c){return c.indexOf('install.sh')>=0;}),false);
nodes.add.click();assert.equal(doc.activeElement.id,'profileNameNav');key(40);assert.equal(doc.activeElement.id,'profileDataNav');key(13);assert.equal(doc.activeElement.id,'profileData');
nodes.profileData.value='test';events.keyboardStateChange({detail:{visibility:true}});key(40);assert.equal(doc.activeElement.id,'profileData');events.keyboardStateChange({detail:{visibility:false}});assert.equal(doc.activeElement.id,'profileDataNav');key(40);assert.equal(doc.activeElement.id,'import');key(39);assert.equal(doc.activeElement.id,'cancel');key(13);assert.equal(nodes.importBox.hidden,true);
var b=nodes.profiles.children[1];b.focus();assert.equal(commands.length,2);key(13);assert.ok(commands[2].indexOf('activate '+id)>=0);answer({active:id,message:'OK'});assert.equal(b.textContent,'Test ✓');
status.active=id;expire(100);answer(status);assert.strictEqual(nodes.profiles.children[1],b);assert.strictEqual(doc.activeElement,b);
nodes.manageMode.click();nodes.profiles.children[0].click();assert.equal(commands.length,4);assert.equal(nodes.activate.disabled,false);
events.visibilitychange();assert.equal(commands.length,5);answer(status);assert.strictEqual(nodes.profiles.children[1],b);
console.log('PASS: startup timeout, late callback, existing release, remote edit/navigation, profile activation and selection, focus stability, resume');

}());
