'use strict';
// Mock old-WebKit XHR/localStorage and make unwanted IPC calls fail.
var assert=require('assert'),KEY=new Array(65).join('a');
exports.KEY=KEY;
exports.make=function(commands,answers,immediate){
 function XHR(){this.headers={};}
 XHR.prototype.open=function(method,url){assert.equal(method,'POST');assert.equal(url,'http://127.0.0.1:8767/api');};
 XHR.prototype.setRequestHeader=function(k,v){this.headers[k]=v;};
 XHR.prototype.send=function(data){
  assert.equal(this.headers['X-Xray-Token'],KEY);
  var self=this,j=JSON.parse(data);
  commands.push(j.action+(j.action==='activate'?' '+j.data.id:''));
  var reply=function(v){self.status=v&&v.error?400:200;self.responseText=JSON.stringify(v);self.readyState=4;self.onreadystatechange();};
  reply.timeout=function(){assert.equal(self.timeout,8000);self.ontimeout();};
  if(immediate)reply(immediate);else answers.push(reply);
 };
 return XHR;
};
exports.window=function(){return {localStorage:{getItem:function(){return KEY;},setItem:function(){}},PalmServiceBridge:function(){throw Error('Unexpected Homebrew IPC');}};};
