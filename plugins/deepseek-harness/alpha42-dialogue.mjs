// A generic DSH single-select question allows a real user's free-text "Other" answer.
// The DSH approval intent deliberately forbids that input; keep it for protected scope changes.
export const isRoutine=type=>type==='previs'||type==='final';
const chars=s=>Array.from(String(s??''));
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
export function dialogueQuestion(type,req,reportId){
 if(!isRoutine(type))throw Error('Not a conversational review');
 const d=req.detail,id=reportId.slice(0,8),files=type==='previs'?d.artifacts:d.files;
 let clipped=false;
 const cut=(s,n)=>{const a=chars(clean(s));if(a.length<=n)return a.join('');clipped=true;return a.slice(0,n-1).join('')+'…';};
 const name=files?.length===1?'「'+cut(String(files[0].path).replace(/\\/g,'/').split('/').at(-1),20)+'」':'这'+(files?.length??0)+'个文件';
 if(files?.length!==1)clipped=true;
 const header=type==='previs'?'预演':'成片';
 const question=type==='previs'?name+'可以按这个方向继续吗？':'看完、听完'+name+'后，可以验收吗？';
 const limitations=type==='previs'?d.review.unverified:d.unverified;
 const parts=['未验：'+cut(limitations,18)];
 if(type==='previs'&&d.review.origin==='self')parts.push('未独立审阅');
 if(type==='final')parts.push('已知问题：'+cut(d.knownIssues,16));
 const suffix=()=> (clipped?'先看详情#':'详情#')+id;
 let detail=parts.join('；')+'；'+suffix();
 if(chars(header+question+detail).length>100){clipped=true;detail=(type==='final'?'未验及已知问题':'未验范围'+(d.review.origin==='self'?'、未独立审阅':''))+'须核对；'+suffix();}
 if(chars(header+question+detail).length>100)throw Error('Conversational question exceeds limit');
 return {header,question,detail};
}
export function dialogueChoices(type){
 if(!isRoutine(type))throw Error('Not a conversational review');
 return {approve:type==='final'?'确认验收':'可以继续',revise:'想调整',pause:'先暂停'};
}
// No model-produced verdict, fuzzy sentiment classification, or substring-based approval.
function normalized(s){return s.trim().replace(/[。.!！]+$/u,'').trim();}
export function interpretDialogue(type,answer,questionId){
 const opts=dialogueChoices(type);
 if(!answer||!Array.isArray(answer.answers)||answer.answers.length!==1||answer.answers[0]?.id!==questionId)throw Error('No explicit native human decision; no approval recorded');
 const a=answer.answers[0];
 if(!Array.isArray(a.selected)||a.selected.length>1||a.selected.some(x=>typeof x!=='string')||a.custom!==undefined&&typeof a.custom!=='string')throw Error('Malformed native human response; no approval recorded');
 const custom=a.custom?.trim()??'';
 if(custom){
  if(a.selected.length||custom.length>6000)throw Error('Malformed or oversized native feedback; no approval recorded');
  const v=normalized(custom);
  const positives=type==='final'?['确认验收','验收通过','通过','确认','可以','同意']:['可以继续','继续制作','确认','通过','可以','同意'];
  if(positives.includes(v))return {action:'approve',value:custom};
  if(/^(?:先暂停|暂停|停止|不做了|先不做|暂时不做|先不要继续|别做了|稍后再说|等一下|等等|我再看看)/u.test(v))return {action:'pause',value:custom,feedback:custom};
  // A question or conditional reply is only feedback, not consent. Let the agent
  // answer a question / clarify one point; this does not grant new scope.
  return {action:'feedback',value:custom,feedback:custom};
 }
 if(a.selected.length!==1)throw Error('No explicit native human decision; no approval recorded');
 const v=a.selected[0];
 if(v===opts.approve)return {action:'approve',value:v};
 if(v===opts.revise)return {action:'revise',value:v};
 if(v===opts.pause)return {action:'pause',value:v};
 throw Error('Unknown native human choice; no approval recorded');
}
