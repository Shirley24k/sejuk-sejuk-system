import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { GoogleGenerativeAI } from 'https://esm.sh/@google/generative-ai@0.21.0';
const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,'Content-Type':'application/json'}});
Deno.serve(async(req)=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});
  if(req.method!=='POST')return json({error:'Method not allowed'},405);
  try{
    const auth=req.headers.get('Authorization');if(!auth)return json({error:'Authentication required.'},401);
    const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}}});const {data:userData}=await userClient.auth.getUser();if(!userData.user)return json({error:'Invalid session.'},401);
    const admin=createClient(url,service);const {data:profile}=await admin.from('profiles').select('role').eq('id',userData.user.id).maybeSingle();if(!profile||!['Admin','Manager'].includes(profile.role))return json({error:'Manager or Admin access required.'},403);
    const {order_id}=await req.json();if(typeof order_id!=='string')return json({error:'order_id is required.'},400);
    const {data:order,error}=await admin.from('orders').select('id,order_no,status,quoted_price,technician_id,service_reports(work_done,extra_charges,final_amount),service_attachments(id)').eq('id',order_id).single();if(error||!order)return json({error:'Order not found.'},404);
    if(!['Job Done','Reviewed','Closed'].includes(order.status))return json({error:'Only completed jobs can be reviewed by the supervisor.'},422);
    const report=Array.isArray(order.service_reports)?order.service_reports[0]:order.service_reports;
    const attachments=Array.isArray(order.service_attachments)?order.service_attachments:[];
    const quoted=Number(order.quoted_price),finalAmount=Number(report?.final_amount??quoted),difference=finalAmount-quoted,ratio=quoted>0?difference/quoted:0;
    const flags:string[]=[];if(ratio>=0.5)flags.push(`Final amount is ${(ratio*100).toFixed(0)}% higher than the quoted price.`);if(attachments.length===0)flags.push('No service evidence attachments were uploaded.');
    if(flags.length===0)return json({flagged:false,message:'No rule-based issues were detected for this job.'});
    let explanation=flags.join(' '),severity:'low'|'medium'|'high'=ratio>=1?'high':'medium';
    const key=Deno.env.get('GEMINI_API_KEY');
    if(key){try{const genAI=new GoogleGenerativeAI(key);const model=genAI.getGenerativeModel({model:Deno.env.get('GEMINI_MODEL')||'gemini-2.5-flash'});const res=await model.generateContent(`Explain these operational review flags in one concise, neutral sentence. Do not accuse anyone of wrongdoing. Flags: ${flags.join(' ')} Order: ${order.order_no}.`);explanation=res.response.text().trim()||explanation;}catch(e){console.warn('Gemini supervisor analysis unavailable; using deterministic flags.',e);}}
    const {data:alert,error:insertError}=await admin.from('ai_alerts').insert({order_id:order.id,severity,title:'Completion report requires review',explanation}).select().single();if(insertError)throw insertError;
    return json({flagged:true,alert,rule_flags:flags});
  }catch(e){console.error(e);return json({error:'Unable to analyze this completion report.'},500);}
});
