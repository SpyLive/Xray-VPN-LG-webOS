'use strict';
var fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
var dir=path.join(__dirname,'../app'),html=fs.readFileSync(dir+'/index.html','utf8'),nodes={},commands=[],answers=[],intervals=[],timers={},serial=0,events={},cancelled=0,doc;
function node(id,tag,hidden){return {id:id,tagName:tag.toUpperCase(),children:[],textContent:'',value:'',offsetWidth:100,hidden:hidden,focus:function(){doc.activeElement=this;if(this.onfocus)this.onfocus();},blur:function(){if(doc.activeElement===this)doc.activeElement=null;},click:function(){if(!this.disabled&&this.onclick)this.onclick();},setAttribute:function(){},appendChild:function(n){this.children.push(n);this.firstChild=this.children[0];},removeChild:function(){this.children.shift();this.firstChild=this.children[0];},getBoundingClientRect:function(){return {left:0,right:100,top:0,bottom:100};}};}
html.replace(/<([a-z]+)[^>]*\bid="([^"]+)"[^>]*>/g,function(s,tag,id){nodes[id]=node(id,tag,/\bhidden\b/.test(s));});
doc={getElementById:function(id){return nodes[id];},createElement:function(tag){return node('profile',tag,false);},addEventListener:function(n,cb){events[n]=cb;},querySelectorAll:function(){return [];},activeElement:null};
var id='aaaaaaaaaaaaaaaaaaaaaaaa',status={state:'CONNECTED',desired:true,autostart:true,profiles:[{id:'original',name:'Current'},{id:id,name:'Test'}],active:'original'};
var ctx={location:{protocol:'file:'},document:doc,window:{PalmServiceBridge:function(){this.call=function(uri,data){var self=this;commands.push(JSON.parse(data).command);answers.push(function(v){self.onservicecallback(JSON.stringify({returnValue:true,stdoutString:typeof v==='string'?v:JSON.stringify(v)}));});};this.cancel=function(){cancelled++;};}},setTimeout:function(fn,ms){timers[++serial]={fn:fn,ms:ms};return serial;},clearTimeout:function(i){delete timers[i];},setInterval:function(fn){intervals.push(fn);}};
function answer(v){answers.shift()(v);}
function expire(ms){var key=Object.keys(timers).filter(function(n){return timers[n].ms===ms;})[0];assert.ok(key);var t=timers[key];delete timers[key];t.fn();}
function key(k){events.keydown({keyCode:k,preventDefault:function(){},stopPropagation:function(){}});}
vm.runInNewContext(fs.readFileSync(dir+'/ui.js','utf8'),ctx);
assert.ok(commands[0].indexOf('UI_INSTALL_REQUIRED')>=0);
expire(8000);assert.equal(cancelled,1);assert.equal(nodes.state.textContent,'Нет связи с Homebrew');
var stale=answers.shift();nodes.refresh.click();assert.equal(commands.length,2);
stale(status);assert.equal(nodes.state.textContent,'Нет связи с Homebrew');answer(status);
assert.equal(nodes.state.textContent,'VPN подключён');assert.equal(commands.some(function(c){return c.indexOf('install.sh')>=0;}),false);
nodes.add.click();assert.equal(doc.activeElement.id,'profileNameNav');key(40);assert.equal(doc.activeElement.id,'profileDataNav');key(13);assert.equal(doc.activeElement.id,'profileData');
nodes.profileData.value='test';events.keyboardStateChange({detail:{visibility:true}});key(40);assert.equal(doc.activeElement.id,'profileData');events.keyboardStateChange({detail:{visibility:false}});assert.equal(doc.activeElement.id,'profileDataNav');key(40);assert.equal(doc.activeElement.id,'import');key(39);assert.equal(doc.activeElement.id,'cancel');key(13);assert.equal(nodes.importBox.hidden,true);
var b=nodes.profiles.children[1];b.focus();assert.equal(commands.length,2);key(13);assert.ok(commands[2].indexOf('activate '+id)>=0);answer({active:id,message:'OK'});assert.equal(b.textContent,'Test ✓');
status.active=id;expire(100);answer(status);assert.strictEqual(nodes.profiles.children[1],b);assert.strictEqual(doc.activeElement,b);
nodes.manageMode.click();nodes.profiles.children[0].click();assert.equal(commands.length,4);assert.equal(nodes.activate.disabled,false);
events.visibilitychange();assert.equal(commands.length,5);answer(status);assert.strictEqual(nodes.profiles.children[1],b);
console.log('PASS: startup timeout, late callback, existing release, remote edit/navigation, profile activation and selection, focus stability, resume');
