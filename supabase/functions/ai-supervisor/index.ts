import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { GoogleGenerativeAI } from 'https://esm.sh/@google/generative-ai@0.21.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization) return json({ error: 'Authentication required.' }, 401);
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: 'Supervisor service is not configured.' }, 503);

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return json({ error: 'Invalid session.' }, 401);

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: profile, error: profileError } = await admin.from('profiles').select('role').eq('id', userData.user.id).maybeSingle();
    if (profileError || !profile || !['Admin', 'Manager', 'Technician'].includes(profile.role)) {
      return json({ error: 'You are not permitted to run the workflow supervisor.' }, 403);
    }

    const payload = await req.json().catch(() => null);
    const orderId = payload?.order_id;
    if (typeof orderId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) {
      return json({ error: 'A valid order_id is required.' }, 400);
    }

    const { data: order, error: orderError } = await admin
      .from('orders')
      .select('id, order_no, status, quoted_price, technician_id, service_reports(work_done, extra_charges, final_amount), service_attachments(id, mime_type)')
      .eq('id', orderId)
      .maybeSingle();
    if (orderError || !order) return json({ error: 'Order not found.' }, 404);
    if (profile.role === 'Technician' && order.technician_id !== userData.user.id) {
      return json({ error: 'Technicians can only trigger analysis for their own jobs.' }, 403);
    }
    if (!['Job Done', 'Reviewed', 'Closed'].includes(order.status)) {
      return json({ error: 'Only completed jobs can be analyzed.' }, 422);
    }

    const report = Array.isArray(order.service_reports) ? order.service_reports[0] : order.service_reports;
    const attachments = Array.isArray(order.service_attachments) ? order.service_attachments : [];
    const quotedAmount = Number(order.quoted_price ?? 0);
    const extraCharges = Number(report?.extra_charges ?? 0);
    const finalAmount = Number(report?.final_amount ?? quotedAmount + extraCharges);
    const configuredThreshold = Number(Deno.env.get('AI_SUPERVISOR_EXTRA_CHARGE_THRESHOLD') ?? '0.5');
    const threshold = Number.isFinite(configuredThreshold) && configuredThreshold > 0 ? configuredThreshold : 0.5;
    const extraChargeRatio = quotedAmount > 0 ? extraCharges / quotedAmount : (extraCharges > 0 ? Number.POSITIVE_INFINITY : 0);
    const hasPhotoEvidence = attachments.some((attachment: { mime_type?: string | null }) =>
      typeof attachment.mime_type === 'string' && attachment.mime_type.toLowerCase().startsWith('image/'),
    );

    const flags: string[] = [];
    if (extraCharges > 0 && extraChargeRatio >= threshold) {
      if (quotedAmount > 0) {
        flags.push(`Final amount RM ${finalAmount.toFixed(2)} is ${(extraChargeRatio * 100).toFixed(0)}% higher than the quoted price RM ${quotedAmount.toFixed(2)} (extra charges RM ${extraCharges.toFixed(2)}).`);
      } else {
        flags.push(`Extra charges of RM ${extraCharges.toFixed(2)} were added to an order with a zero quoted price.`);
      }
    }
    if (!hasPhotoEvidence) flags.push('The job was completed without any photo evidence. Video or PDF attachments do not count as photo evidence.');

    if (flags.length === 0) {
      return json({ flagged: false, message: 'No workflow issues were detected for this job.', rule_flags: [] });
    }

    const title = 'Completion report requires review';
    const { data: existingAlerts, error: existingError } = await admin
      .from('ai_alerts')
      .select('id, order_id, severity, title, explanation, status, created_at')
      .eq('order_id', order.id)
      .eq('title', title)
      .order('created_at', { ascending: false })
      .limit(1);
    if (existingError) throw existingError;
    if (existingAlerts?.length) {
      return json({ flagged: true, alert: existingAlerts[0], rule_flags: flags, already_exists: true });
    }

    const severity: 'medium' | 'high' = (quotedAmount === 0 && extraCharges > 0) || extraChargeRatio >= 1 ? 'high' : 'medium';
    let explanation = flags.join(' ');
    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    if (geminiKey) {
      try {
        const modelName = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
        const genAI = new GoogleGenerativeAI(geminiKey);
        const model = genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent([
          'Explain these service completion review flags in one concise, neutral sentence.',
          'Do not accuse the technician or infer misconduct. Do not add facts beyond the supplied flags.',
          `Order: ${order.order_no}.`,
          `Flags: ${flags.join(' ')}`,
        ].join('\n'));
        explanation = result.response.text().trim() || explanation;
      } catch (error) {
        console.warn('[AI supervisor] Gemini explanation unavailable; deterministic flags will be used.', error);
      }
    }

    const { data: alert, error: insertError } = await admin.from('ai_alerts').insert({
      order_id: order.id, severity, title, explanation, status: 'Open',
    }).select('id, order_id, severity, title, explanation, status, created_at').single();
    if (insertError) throw insertError;
    return json({ flagged: true, alert, rule_flags: flags });
  } catch (error) {
    console.error('[AI supervisor] Analysis failed.', error);
    return json({ error: 'Unable to analyze this completion report.' }, 500);
  }
});
