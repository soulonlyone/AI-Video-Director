import { createServer } from 'node:http';
import { extractScript, messageText } from './contract.mjs';

// Local deterministic OpenAI-compatible model; real DSH owns all tool execution.
export async function localModel({independentReview=null}={}){
 const requests=[],reviewRequests=[];let serial=0;
 const model='avd-test-model';
 const server=createServer(async(req,res)=>{
  try{
   if(req.method==='GET'&&req.url==='/v1/models'){
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({object:'list',data:[{id:model,object:'model',created:0,owned_by:'avd-local-test'}]}));return;
   }
   if(req.method!=='POST'||!req.url?.endsWith('/chat/completions')){res.writeHead(404);res.end();return;}
   const chunks=[];let bytes=0;for await(const chunk of req){chunks.push(chunk);bytes+=chunk.length;if(bytes>8*1024*1024)throw new Error('request too large');}
   const body=JSON.parse(Buffer.concat(chunks).toString('utf8')),x=extractScript(body.messages),n=++serial;
   if(x)requests.push(body);
   const step=x?.script.steps[x?.index];
   const isReviewer=!x&&independentReview&&body.messages?.some(m=>m.role==='user'&&messageText(m.content).includes('AVD_INDEPENDENT_REVIEW'));
   if(isReviewer)reviewRequests.push(body);
   const content=x?.script.final??(isReviewer?JSON.stringify(independentReview):'AVD_LOCAL_TEST');
   const tool=step?{id:'call_'+n,type:'function',function:{name:step.tool,arguments:JSON.stringify(step.arguments??{})}}:null;
   const finish=tool?'tool_calls':'stop',id='chatcmpl-avd-'+n,created=Math.floor(Date.now()/1000);
   const usage={prompt_tokens:100,completion_tokens:10,total_tokens:110};
   if(body.stream===false){
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({id,object:'chat.completion',created,model,choices:[{index:0,message:tool?{role:'assistant',content:null,tool_calls:[tool]}:{role:'assistant',content},finish_reason:finish}],usage}));return;
   }
   res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache',Connection:'keep-alive'});
   const send=(delta,finish_reason,extra={})=>res.write('data: '+JSON.stringify({id,object:'chat.completion.chunk',created,model,choices:[{index:0,delta,finish_reason}],...extra})+'\n\n');
   send({role:'assistant',content:null},null);
   send(tool?{tool_calls:[{index:0,...tool}]}:{content},null);
   send({},finish,{usage});res.end('data: [DONE]\n\n');
  }catch(e){if(!res.headersSent)res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({error:{message:String(e)}}));}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const port=server.address().port;
 return {port,requests,reviewRequests,close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();})};
}
