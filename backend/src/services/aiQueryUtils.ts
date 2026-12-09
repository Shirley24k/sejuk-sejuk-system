export const MALAYSIA_TIME_ZONE = 'Asia/Kuala_Lumpur';

export type AiPeriod = 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'all';

function malaysiaCalendarDate(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MALAYSIA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value('year'), month: value('month'), day: value('day') };
}

/** Returns UTC instants for the start-inclusive/end-exclusive Malaysia calendar period. */
export function getMalaysiaPeriodRange(period: Exclude<AiPeriod, 'all'>, now = new Date()) {
  const local = malaysiaCalendarDate(now);
  let calendarStart = Date.UTC(local.year, local.month - 1, local.day);
  if (period === 'yesterday') calendarStart -= 24 * 60 * 60 * 1000;

  const date = new Date(calendarStart);
  if (period === 'this_week' || period === 'last_week') {
    const mondayOffset = (date.getUTCDay() + 6) % 7;
    calendarStart -= mondayOffset * 24 * 60 * 60 * 1000;
    if (period === 'last_week') calendarStart -= 7 * 24 * 60 * 60 * 1000;
  } else if (period === 'this_month' || period === 'last_month') {
    const month = period === 'last_month' ? local.month - 2 : local.month - 1;
    const year = local.year + Math.floor(month / 12);
    const normalizedMonth = ((month % 12) + 12) % 12;
    calendarStart = Date.UTC(year, normalizedMonth, 1);
  }

  // Malaysia is UTC+08:00 and does not observe daylight saving time.
  const offsetMs = 8 * 60 * 60 * 1000;
  const start = new Date(calendarStart - offsetMs);
  let nextCalendarStart: number;
  if (period === 'today' || period === 'yesterday') nextCalendarStart = calendarStart + 86400000;
  else if (period === 'this_week' || period === 'last_week') nextCalendarStart = calendarStart + 7 * 86400000;
  else {
    const startDate = new Date(calendarStart);
    nextCalendarStart = Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, 1);
  }
  return { start, end: new Date(nextCalendarStart - offsetMs) };
}

export function matchTechnicianName(input: string, names: string[]) {
  const normalize = (value: string) => value.toLocaleLowerCase('en').replace(/[^a-z0-9]+/g, ' ').trim();
  const query = normalize(input);
  if (!query) return { status: 'none' as const, matches: [] as string[] };
  const exact = names.filter((name) => normalize(name) === query);
  if (exact.length) return { status: exact.length === 1 ? 'unique' as const : 'ambiguous' as const, matches: exact };
  const matches = names.filter((name) => {
    const normalized = normalize(name);
    return normalized.startsWith(query + ' ') || normalized.split(' ').includes(query) || normalized.includes(query);
  });
  return { status: matches.length === 1 ? 'unique' as const : matches.length ? 'ambiguous' as const : 'none' as const, matches };
}

export function inferAiPeriod(question: string): AiPeriod | null {
  const q = question.toLowerCase();
  if (/\b(today|today's)\b/.test(q)) return 'today';
  if (/\b(yesterday)\b/.test(q)) return 'yesterday';
  if (/\b(last week|previous week)\b/.test(q)) return 'last_week';
  if (/\b(this week|this week's)\b/.test(q)) return 'this_week';
  if (/\b(last month|previous month)\b/.test(q)) return 'last_month';
  if (/\b(this month|this month's)\b/.test(q)) return 'this_month';
  if (/\b(all time|overall|ever)\b/.test(q)) return 'all';
  return null;
}

export function inferAiClassification(question: string, technicianNames: string[]) {
  const q = question.toLowerCase();
  const period = inferAiPeriod(question) ?? 'this_month';
  const technician = matchTechnicianName(question, technicianNames);
  const technicianName = technician.status === 'unique' ? technician.matches[0] : null;
  const status = /\b(unassigned|not assigned|new jobs?)\b/.test(q) ? 'New'
    : /\b(in progress|ongoing)\b/.test(q) ? 'In Progress'
    : /\b(currently assigned|waiting to start)\b/.test(q) ? 'Assigned'
    : /\b(under review|awaiting review|pending review|job done)\b/.test(q) ? 'Job Done'
    : /\b(reviewed|approved)\b/.test(q) ? 'Reviewed'
    : /\b(closed)\b/.test(q) ? 'Closed' : null;
  let intent: string | null = null;
  if (/\b(overloaded|overload|workload|work load|capacity|too busy|busiest)\b/.test(q)) intent = 'technician_workload_insight';
  else if (/\b(revenue|earnings|income|sales|total amount|sum|total collected)\b/.test(q)) intent = 'completed_revenue';
  else if (/\b(rank|ranking|ranked|leaderboard|top|best|most|highest)\b/.test(q) && /\btechnicians?\b/.test(q)) intent = 'technician_job_ranking';
  else if (technicianName && /\b(completed|complete|finished|done)\b/.test(q)) intent = 'completed_jobs_by_technician';
  else if (technicianName && /\b(how many|count|number of|total)\b/.test(q)) intent = 'technician_jobs_count';
  else if (status && /\b(how many|count|number of|total)\b/.test(q)) intent = 'jobs_by_status';
  else if (/\b(how many|count|number of|total)\b/.test(q) && /\b(completed|complete|finished|done)\b/.test(q)) intent = 'completed_jobs_count';
  else if (/\b(how many|count|number of|total)\b/.test(q) && /\b(active|open|ongoing|in progress|assigned|pending|outstanding)\b/.test(q)) intent = 'active_jobs_count';
  return { intent, period, technicianName, technicianStatus: technician.status, requestedStatus: status };
}
