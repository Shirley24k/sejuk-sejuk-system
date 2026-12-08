import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { GoogleGenerativeAI } from 'https://esm.sh/@google/generative-ai@0.21.0';

const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const allowedIntents = ['active_jobs_count','jobs_completed_today','technician_job_ranking','completed_jobs_by_technician','completed_revenue'];
type Intent = typeof allowedIntents[number];

function dateOnly(d: Date) { return d.toISOString().slice(0,10); }
function dateRangeFor(period: string) {
  const now = new Date(); const start = new Date(now); const end = new Date(now);
  if (period === 'today') { start.setUTCHours(0,0,0,0); end.setUTCHours(0,0,0,0); end.setUTCDate(end.getUTCDate()+1); }
  else if (period === 'this_week') { start.setUTCHours(0,0,0,0); const day=(start.getUTCDay()+6)%7; start.setUTCDate(start.getUTCDate()-day); end.setTime(start.getTime()); end.setUTCDate(end.getUTCDate()+7); }
  else if (period === 'last_week') { start.setUTCHours(0,0,0,0); const day=(start.getUTCDay()+6)%7; start.setUTCDate(start.getUTCDate()-day-7); end.setTime(start.getTime()); end.setUTCDate(end.getUTCDate()+7); }
  else if (period === 'this_month') { start.setUTCDate(1); start.setUTCHours(0,0,0,0); end.setTime(start.getTime()); end.setUTCMonth(end.getUTCMonth()+1); }
  else { start.setUTCDate(1); start.setUTCMonth(start.getUTCMonth()-1); start.setUTCHours(0,0,0,0); end.setTime(start.getTime()); end.setUTCMonth(end.getUTCMonth()+1); }
  return { start: start.toISOString(), end: end.toISOString() };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Authentication required.' }, 401);
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return json({ error: 'Invalid session.' }, 401);
    const admin = createClient(url, serviceKey);
    const { data: profile } = await admin.from('profiles').select('role').eq('id', userData.user.id).maybeSingle();
    if (!profile || !['Admin','Manager'].includes(profile.role)) return json({ error: 'Only Admin or Manager accounts can use operational analytics.' }, 403);

    const { question } = await req.json();
    if (typeof question !== 'string' || question.trim().length < 3 || question.length > 500) return json({ error: 'Please provide a question between 3 and 500 characters.' }, 400);
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) return json({ error: 'Gemini is not configured. Add GEMINI_API_KEY to Supabase Edge Function secrets.' }, 503);

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: Deno.env.get('GEMINI_MODEL') || 'gemini-2.5-flash',
      generationConfig: { responseMimeType: 'application/json', responseSchema: {
        type: 'OBJECT', properties: {
          intent: { type: 'STRING', enum: allowedIntents },
          period: { type: 'STRING', enum: ['today','this_week','last_week','this_month','last_month'] },
          technician_name: { type: 'STRING', nullable: true }
        }, required: ['intent','period']
      } }
    });
    const prompt = `Classify the user's operational question into exactly one supported intent. Do not answer the question.\nSupported intents: active_jobs_count (count Assigned and In Progress jobs), jobs_completed_today (count jobs with completion timestamp today), technician_job_ranking (rank technicians by completed jobs in the period), completed_jobs_by_technician (list completed jobs for a named technician), completed_revenue (sum final amounts for completed jobs).\nPeriods: today, this_week, last_week, this_month, last_month. If user says last week use last_week. If user says this week use this_week. If user says today use today. Otherwise choose this_month. Extract technician_name only if explicitly named.\nQuestion: ${question}`;
    let parsed: { intent: Intent; period: string; technician_name?: string };
    try { const result = await model.generateContent(prompt); parsed = JSON.parse(result.response.text()); }
    catch (e) { console.error('Gemini classification failed', e); return json({ error: 'The AI service could not interpret this question. Please rephrase it or try again later.' }, 502); }
    if (!allowedIntents.includes(parsed.intent)) return json({ error: 'That question is outside the supported operations query scope.' }, 422);
    const { start, end } = dateRangeFor(parsed.period || 'this_month');
    const completedStatuses = ['Job Done','Reviewed','Closed'];
    let records: Record<string, unknown>[] = []; let answer = '';

    if (parsed.intent === 'active_jobs_count') {
      const { data, error } = await admin.from('orders').select('id,status').in('status',['Assigned','In Progress']); if (error) throw error;
      records = data ?? []; answer = `There are ${records.length} active jobs currently assigned or in progress.`;
    } else if (parsed.intent === 'jobs_completed_today') {
      const { data, error } = await admin.from('orders').select('order_no,status,completed_at,technician_id,technicians(name),customers(name),service_type').gte('completed_at',start).lt('completed_at',end).in('status',completedStatuses); if (error) throw error;
      records = (data ?? []) as unknown as Record<string,unknown>[]; answer = `${records.length} job${records.length===1?' was':'s were'} completed today.`;
    } else if (parsed.intent === 'technician_job_ranking') {
      const { data, error } = await admin.from('orders').select('technician_id,technicians(name)').gte('completed_at',start).lt('completed_at',end).in('status',completedStatuses).not('technician_id','is',null); if (error) throw error;
      const counts = new Map<string,number>(); for (const row of data ?? []) { const name=(row.technicians as unknown as {name:string}|null)?.name ?? 'Unknown'; counts.set(name,(counts.get(name)??0)+1); }
      records = [...counts.entries()].map(([technician,completed_jobs])=>({technician,completed_jobs})).sort((a,b)=>Number(b.completed_jobs)-Number(a.completed_jobs));
      answer = records.length ? `The top technician for ${parsed.period.replace('_',' ')} is ${records[0].technician}, with ${records[0].completed_jobs} completed jobs.` : `No completed jobs were recorded for ${parsed.period.replace('_',' ')}.`;
    } else if (parsed.intent === 'completed_jobs_by_technician') {
      if (!parsed.technician_name) return json({ error: 'Please include the technician name, for example: “What jobs did Ali complete last week?”' }, 422);
      const { data: techs, error: techError } = await admin.from('technicians').select('id,name').ilike('name',parsed.technician_name); if (techError) throw techError;
      if (!techs?.length) return json({ answer: `I couldn't find a technician named ${parsed.technician_name}. Please check the name.`, records: [] });
      const { data, error } = await admin.from('orders').select('order_no,service_type,status,completed_at,customers(name)').eq('technician_id',techs[0].id).gte('completed_at',start).lt('completed_at',end).in('status',completedStatuses).order('completed_at',{ascending:false}); if (error) throw error;
      records = (data ?? []) as unknown as Record<string,unknown>[]; answer = `${techs[0].name} completed ${records.length} job${records.length===1?'':'s'} during ${parsed.period.replace('_',' ')}.`;
    } else if (parsed.intent === 'completed_revenue') {
      const { data, error } = await admin.from('service_reports').select('final_amount,submitted_at,orders!inner(status,completed_at)').gte('orders.completed_at',start).lt('orders.completed_at',end).in('orders.status',completedStatuses); if (error) throw error;
      const total = (data ?? []).reduce((sum,row)=>sum+Number(row.final_amount??0),0); records = [{period:parsed.period,total_revenue:total,completed_jobs:data?.length??0}];
      answer = `Recorded service revenue for ${parsed.period.replace('_',' ')} is RM ${total.toFixed(2)}, across ${data?.length??0} completed jobs.`;
    }
    return json({ answer, records, intent: parsed.intent, period: parsed.period, generated_at: new Date().toISOString() });
  } catch (error) { console.error(error); return json({ error: 'An unexpected error occurred while retrieving operational data.' }, 500); }
});
