import { useEffect, useMemo, useState } from 'react';
import { Activity, AirVent, Bell, ArrowUpRight, BarChart3, Bot, CalendarDays, Check, CheckCircle2, ChevronDown, ClipboardList, Clock3, LayoutDashboard, LogOut, Menu, MessageCircle, Plus, Search, Send, ShieldAlert, ShieldCheck, Sparkles, Users, Wrench, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Session } from '@supabase/supabase-js';
import StatCard from './components/StatCard';
import StatusBadge from './components/StatusBadge';
import Login from './components/Login';
import { getCurrentProfile, signOut, type UserProfile } from './lib/authService';
import { askOperationsAssistant } from './lib/ai';
import { hasSupabase, supabase } from './lib/supabase';
import { assignOrder, changeOrderStatus, createOrder as saveOrder, fetchAuditLogs, fetchOrders, fetchTechnicians, fetchNotifications, markNotificationRead, markAllNotificationsRead, submitCompletionReport, updateAiAlertStatus } from './lib/orderService';
import type { AiAlert, AiMessage, AuditEntry, NotificationItem, OrderStatus, Role, ServiceAttachment, ServiceOrder, ServiceType, Technician } from './types';

const statuses: OrderStatus[] = ['New', 'Assigned', 'In Progress', 'Job Done', 'Reviewed', 'Closed'];
const serviceTypes: ServiceType[] = ['Aircond cleaning', 'Repair', 'Installation', 'Gas refill', 'Inspection'];
const money = (n: number) => new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR', maximumFractionDigits: 0 }).format(n);
const dateLabel = (v: string) => new Date(v).toLocaleDateString('en-MY', { day: '2-digit', month: 'short', year: 'numeric' });
const timeLabel = (v: string) => new Date(v).toLocaleString('en-MY', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }
    let mounted = true;
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (error) throw error;
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        try {
          const userProfile = await getCurrentProfile(data.session.user.id);
          if (mounted) setProfile(userProfile);
        } catch (err) {
          if (mounted) setAuthError(err instanceof Error ? err.message : 'Unable to load your profile.');
        }
      }
      if (mounted) setAuthLoading(false);
    }).catch((err: unknown) => {
      if (mounted) {
        setAuthError(err instanceof Error ? err.message : 'Unable to initialize authentication.');
        setAuthLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (!nextSession) {
        setProfile(null);
        setAuthError('');
        setAuthLoading(false);
        return;
      }
      // Fetch profile outside the auth callback to avoid blocking Supabase's auth lock.
      window.setTimeout(() => {
        getCurrentProfile(nextSession.user.id).then((nextProfile) => {
          if (mounted) { setProfile(nextProfile); setAuthError(''); setAuthLoading(false); }
        }).catch((err: unknown) => {
          if (mounted) { setAuthError(err instanceof Error ? err.message : 'Unable to load your profile.'); setAuthLoading(false); }
        });
      }, 0);
    });

    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, []);

  if (!hasSupabase) return <SetupNotice />;
  if (authLoading) return <LoadingScreen label="Checking your session…"/>;
  if (!session) return <Login onSignedIn={() => { setAuthLoading(true); setAuthError(''); supabase?.auth.getSession().then(({ data }) => setSession(data.session)); }}/>;
  if (authError || !profile) return <ProfileProblem message={authError || 'Your account does not have an application profile yet.'} onSignOut={() => void signOut()}/>;
  return <OperationsApp profile={profile} onSignOut={async () => { await signOut(); setSession(null); setProfile(null); }}/ >;
}

function OperationsApp({ profile, onSignOut }: { profile: UserProfile; onSignOut: () => Promise<void> }) {
  const role = profile.role;
  const [page, setPage] = useState(role === 'Technician' ? 'My Jobs' : 'Overview');
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [team, setTeam] = useState<Technician[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [alertBusyId, setAlertBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [leaderboardPeriod, setLeaderboardPeriod] = useState<'today' | 'month'>('month');
  const [selected, setSelected] = useState<ServiceOrder | null>(null);
  const [assignTo, setAssignTo] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [messages, setMessages] = useState<AiMessage[]>([{ id: 'welcome', role: 'assistant', content: 'Hello! I can help you understand service operations. Try asking: “How many jobs are currently assigned?” or “Which technician has the most completed jobs?”', createdAt: new Date().toISOString() }]);
  const [question, setQuestion] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [completionFiles, setCompletionFiles] = useState<File[]>([]);
  const [completionWhatsApp, setCompletionWhatsApp] = useState<{ orderId: string; url: string } | null>(null);
  const [assignmentWhatsApp, setAssignmentWhatsApp] = useState<{ orderId: string; url: string } | null>(null);
  const [completionExtraCharges, setCompletionExtraCharges] = useState('0');
  const [completionPaymentAmount, setCompletionPaymentAmount] = useState('0');
  const [completionPaymentMethod, setCompletionPaymentMethod] = useState('Cash');
  const liveFinalAmount = selected ? selected.quotedPrice + Math.max(0, Number(completionExtraCharges) || 0) : 0;

  useEffect(() => {
    setCompletionExtraCharges('0');
    setCompletionPaymentAmount('0');
    setCompletionPaymentMethod('Cash');
  }, [selected?.databaseId]);

  async function refreshData(showSpinner = false) {
    if (showSpinner) setLoading(true);
    setLoadError('');
    try {
      const [nextOrders, nextTeam, nextAudit, notificationResult] = await Promise.all([fetchOrders(), fetchTechnicians(), role === 'Technician' ? Promise.resolve([]) : fetchAuditLogs(), role === 'Technician' ? Promise.resolve({ notifications: [], unreadCount: 0 }) : fetchNotifications()]);
      setOrders(nextOrders);
      setTeam(nextTeam);
      setAudit(nextAudit);
      setNotifications(notificationResult.notifications);
      setUnreadNotifications(notificationResult.unreadCount);
      setSelected((current) => current ? nextOrders.find((order) => order.databaseId === current.databaseId) ?? null : null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load operational data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refreshData(true); }, []);


  const visibleOrders = useMemo(() => orders.filter((order) =>
    (filter === 'All' || order.status === filter) &&
    [order.id, order.customerName, order.technicianName ?? '', order.serviceType, order.address].join(' ').toLowerCase().includes(search.toLowerCase())
  ), [orders, filter, search]);
  const completed = orders.filter((order) => ['Job Done', 'Reviewed', 'Closed'].includes(order.status));
  const revenue = completed.reduce((sum, order) => sum + (order.finalAmount ?? order.quotedPrice), 0);
  const completedWeekly = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = date.toDateString();
    return {
      name: date.toLocaleDateString('en-MY', { weekday: 'short' }),
      completed: orders.filter((order) => order.completedAt && ['Job Done', 'Reviewed', 'Closed'].includes(order.status) && new Date(order.completedAt).toDateString() === key).length,
    };
  });
  const technicianLeaderboard = team
    .map((technician) => {
      const technicianOrders = orders.filter((order) => order.technicianId === technician.id);
      const completedOrders = technicianOrders.filter((order) => {
        if (!order.completedAt || !['Job Done', 'Reviewed', 'Closed'].includes(order.status)) return false;
        const completedDate = new Date(order.completedAt);
        const now = new Date();
        return leaderboardPeriod === 'today'
          ? completedDate.toDateString() === now.toDateString()
          : completedDate.getFullYear() === now.getFullYear() && completedDate.getMonth() === now.getMonth();
      });
      return {
        ...technician,
        completedCount: completedOrders.length,
        activeCount: technicianOrders.filter((order) => ['Assigned', 'In Progress'].includes(order.status)).length,
      };
    })
    .sort((a, b) => b.completedCount - a.completedCount || a.name.localeCompare(b.name));

  async function openNotification(item: NotificationItem) {
    try {
      if (!item.isRead) {
        await markNotificationRead(item.id);
        setNotifications((current) => current.map((n) => n.id === item.id ? { ...n, isRead: true } : n));
        setUnreadNotifications((count) => Math.max(0, count - 1));
      }
      const order = orders.find((entry) => entry.databaseId === item.orderId);
      if (order) { setSelected(order); setAssignTo(order.technicianId ?? ''); setPage('Orders'); }
      setNotificationsOpen(false);
    } catch (error) { notify(error instanceof Error ? error.message : 'Unable to open notification.'); }
  }

  async function readAllNotifications() {
    try {
      await markAllNotificationsRead();
      setNotifications((current) => current.map((item) => ({ ...item, isRead: true })));
      setUnreadNotifications(0);
    } catch (error) { notify(error instanceof Error ? error.message : 'Unable to update notifications.'); }
  }

  const notify = (message: string) => { setToast(message); window.setTimeout(() => setToast(''), 3200); };
  const visibleNav = role === 'Technician'
    ? [['My Jobs', Wrench]] as const
    : [['Overview', LayoutDashboard], ['Orders', ClipboardList], ['Technicians', Users], ['AI Assistant', Bot], ['Activity Log', Activity]] as const;

  async function handleCreateOrder(form: FormData) {
    if (role !== 'Admin' || busy) return;
    const technicianId = String(form.get('technician') || '') || null;
    const whatsappTab = technicianId ? window.open('about:blank', '_blank') : null;
    setBusy(true);
    try {
      const result = await saveOrder({
        customerName: String(form.get('customer') || ''),
        phone: String(form.get('phone') || ''),
        address: String(form.get('address') || ''),
        problem: String(form.get('problem') || ''),
        serviceType: form.get('serviceType') as ServiceType,
        quotedPrice: Number(form.get('price')),
        technicianId,
        adminNotes: String(form.get('notes') || ''),
      });
      const created = result.order;
      setOrders((current) => [created, ...current]);
      setShowCreate(false);
      setSelected(created);
      // Keep the order-detail assignment selector in sync with the newly created order.
      // This also clears any technician left over from a previously opened order.
      setAssignTo(created.technicianId ?? '');
      setPage('Orders');
      if (result.technicianWhatsappUrl && whatsappTab) {
        whatsappTab.location.href = result.technicianWhatsappUrl;
        whatsappTab.focus();
        setAssignmentWhatsApp(null);
      } else if (result.technicianWhatsappUrl) {
        setAssignmentWhatsApp({ orderId: created.databaseId, url: result.technicianWhatsappUrl });
      } else {
        whatsappTab?.close();
        setAssignmentWhatsApp(null);
        if (result.technicianWhatsappWarning) notify(result.technicianWhatsappWarning);
      }
      notify(`Order ${created.id} created successfully`);
      await refreshData();
    } catch (err) {
      whatsappTab?.close();
      notify(err instanceof Error ? err.message : 'Unable to create the order.');
    } finally { setBusy(false); }
  }

  async function handleAssign() {
    if (!selected || role !== 'Admin' || !assignTo || busy) return;
    const technician = team.find((item) => item.id === assignTo);
    if (!technician) return;
    const whatsappTab = window.open('about:blank', '_blank');
    setBusy(true);
    try {
      const result = await assignOrder(selected, technician.id, technician.name);
      const updated = result.order;
      setOrders((current) => current.map((item) => item.databaseId === updated.databaseId ? updated : item));
      setSelected(updated);
      if (result.technicianWhatsappUrl && whatsappTab) {
        whatsappTab.location.href = result.technicianWhatsappUrl;
        whatsappTab.focus();
        setAssignmentWhatsApp(null);
      } else if (result.technicianWhatsappUrl) {
        setAssignmentWhatsApp({ orderId: updated.databaseId, url: result.technicianWhatsappUrl });
      } else {
        whatsappTab?.close();
        setAssignmentWhatsApp(null);
        if (result.technicianWhatsappWarning) notify(result.technicianWhatsappWarning);
      }
      notify(`Assigned to ${technician.name}`);
      await refreshData();
    } catch (err) {
      whatsappTab?.close();
      notify(err instanceof Error ? err.message : 'Unable to assign technician.');
    } finally { setBusy(false); }
  }

  async function handleStatus(order: ServiceOrder, status: OrderStatus) {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await changeOrderStatus(order, status);
      setOrders((current) => current.map((item) => item.databaseId === updated.databaseId ? updated : item));
      setSelected(updated);
      notify(`Order updated to ${status}`);
      await refreshData();
    } catch (err) { notify(err instanceof Error ? err.message : 'Unable to update order status.'); }
    finally { setBusy(false); }
  }

  async function handleCompletion(order: ServiceOrder, form: FormData) {
    if (role !== 'Technician' || busy) return;

    // Open a tab during the user gesture so browsers do not block the later
    // WhatsApp redirect while the report and evidence are being saved.
    const whatsappWindow = window.open('about:blank', '_blank');
    if (whatsappWindow) {
      whatsappWindow.document.title = 'Preparing WhatsApp';
      whatsappWindow.document.body.textContent = 'Your completion report is being saved. Preparing WhatsApp…';
    }

    setCompletionWhatsApp(null);
    setBusy(true);
    try {
      const result = await submitCompletionReport(order, {
        workDone: String(form.get('workDone') || ''),
        extraCharges: Number(form.get('extra') || 0),
        remarks: String(form.get('remarks') || ''),
        paymentAmount: Number(form.get('paymentAmount') || 0),
        paymentMethod: Number(form.get('paymentAmount') || 0) > 0 ? String(form.get('paymentMethod') || 'Cash') as 'Cash' | 'Bank transfer' | 'Card' | 'E-wallet' | 'Other' : null,
        attachments: completionFiles,
      });
      const updated = result.order;
      setOrders((current) => current.map((item) => item.databaseId === updated.databaseId ? updated : item));
      setSelected(updated);
      setCompletionFiles([]);

      if (result.whatsappUrl) {
        if (whatsappWindow) {
          whatsappWindow.location.href = result.whatsappUrl;
          notify('Completion saved. Review the WhatsApp message and press Send.');
        } else {
          setCompletionWhatsApp({ orderId: updated.databaseId, url: result.whatsappUrl });
          notify('Completion saved. Allow pop-ups or use the WhatsApp link in the order.');
        }
      } else {
        whatsappWindow?.close();
        notify(result.whatsappWarning ?? 'Completion saved, but WhatsApp could not be opened.');
      }
      await refreshData();
    } catch (err) {
      whatsappWindow?.close();
      notify(err instanceof Error ? err.message : 'Unable to submit completion report.');
    } finally { setBusy(false); }
  }

  async function handleAiAlertStatus(alert: AiAlert, status: 'Acknowledged' | 'Resolved') {
    if (alertBusyId) return;
    setAlertBusyId(alert.id);
    try {
      const updated = await updateAiAlertStatus(alert.id, status);
      setSelected((current) => current ? { ...current, aiAlerts: (current.aiAlerts ?? []).map((item) => item.id === updated.id ? { ...item, ...updated } : item) } : current);
      setOrders((current) => current.map((order) => order.databaseId === updated.order_id ? { ...order, aiAlerts: (order.aiAlerts ?? []).map((item) => item.id === updated.id ? { ...item, ...updated } : item) } : order));
      notify(`Alert ${status.toLowerCase()}`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to update AI alert.');
    } finally {
      setAlertBusyId(null);
    }
  }

  async function sendQuestion() {
    const query = question.trim();
    if (!query || aiBusy) return;
    setQuestion('');
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'user', content: query, createdAt: new Date().toISOString() }]);
    setAiBusy(true);
    try {
      const answer = await askOperationsAssistant(query);
      setMessages((current) => [...current, answer]);
    } catch (err) {
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', content: err instanceof Error ? err.message : 'Something went wrong. Please try again.', createdAt: new Date().toISOString() }]);
    } finally { setAiBusy(false); }
  }

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><AirVent size={22}/></div><div><strong>sejuk sejuk</strong><span>service operations</span></div><button className="icon-btn mobile-close" onClick={() => setMobileNav(false)}><X size={18}/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <div className="nav-list">{visibleNav.map(([label, Icon]) => <button key={label} className={`nav-item ${page === label ? 'active' : ''}`} onClick={() => { setPage(label); setMobileNav(false); }}><Icon size={18}/><span>{label}</span>{label === 'AI Assistant' && <span className="nav-new">AI</span>}</button>)}</div>
      <div className="sidebar-bottom"><div className="user-mini"><div className="avatar">{profile.full_name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div><div><strong>{profile.full_name}</strong><span>{role} account</span></div><button className="icon-btn" onClick={() => void onSignOut()} title="Sign out"><LogOut size={16}/></button></div></div>
    </aside>
    {mobileNav && <button className="scrim" onClick={() => setMobileNav(false)} aria-label="Close navigation"/>}
    <main className="main-area">
      <header className="topbar"><div className="topbar-left"><button className="icon-btn menu-toggle" onClick={() => setMobileNav(true)}><Menu size={20}/></button><div className="breadcrumb">Workspace <span>/</span> <strong>{page}</strong></div></div><div className="topbar-right">{role !== 'Technician' && <div className="notification-wrap"><button className="icon-btn notification-trigger" aria-label="Notifications" onClick={() => setNotificationsOpen((open) => !open)}><Bell size={18}/>{unreadNotifications > 0 && <span className="notification-count">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>}</button>{notificationsOpen && <div className="notification-menu"><div className="notification-menu-heading"><strong>Notifications</strong><button className="text-link" disabled={unreadNotifications === 0} onClick={() => void readAllNotifications()}>Mark all read</button></div>{notifications.length === 0 ? <p className="notification-empty">No notifications yet.</p> : notifications.map((item) => <button key={item.id} className={`notification-item ${item.isRead ? '' : 'unread'}`} onClick={() => void openNotification(item)}><strong>{item.title}</strong><span>{item.message}</span><small>{item.orderNo} · {timeLabel(item.createdAt)}</small></button>)}</div>}</div>}<div className="role-switch"><ShieldCheck size={16}/><span>{role}</span><ChevronDown size={14}/></div></div></header>
      <div className="page-content">
        <div className="page-heading"><div><p className="eyebrow">{new Date().toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p><h1>{page === 'Overview' ? `Good day, ${profile.full_name.split(' ')[0]} 👋` : page}</h1><p className="heading-sub">{page === 'Overview' ? 'Here’s what’s happening across your service operations.' : page === 'AI Assistant' ? 'Ask questions about your service operations using live business data.' : page === 'Orders' ? 'Manage service requests, assignments and job progress.' : page === 'My Jobs' ? 'Your assigned service jobs, ready for the field.' : page === 'Technicians' ? 'Your technician team and current workload.' : 'A traceable history of important system actions.'}</p></div>{role === 'Admin' && page !== 'AI Assistant' && <button className="primary-btn" onClick={() => setShowCreate(true)}><Plus size={17}/> Create order</button>}</div>
        {loadError && <div className="data-error" role="alert"><strong>Unable to load live data.</strong><span>{loadError}</span><button className="secondary-btn" onClick={() => void refreshData(true)}>Retry</button></div>}
        {loading ? <div className="panel loading-panel">Loading live operational data…</div> : <>
          {page === 'Overview' && <>
            <div className="stats-grid"><StatCard label="Total service orders" value={orders.length} detail="All recorded orders" icon={ClipboardList}/><StatCard label="Active jobs" value={orders.filter((o) => ['Assigned', 'In Progress'].includes(o.status)).length} detail="Assigned or in progress" icon={Clock3} tone="amber"/><StatCard label="Completed jobs" value={completed.length} detail="Job done, reviewed or closed" icon={CheckCircle2} tone="green"/><StatCard label="Recorded revenue" value={money(revenue)} detail="From completed service jobs" icon={BarChart3} tone="violet"/></div>
            <div className="dashboard-grid"><section className="panel chart-panel"><div className="panel-heading"><div><h2>Completed jobs</h2><p>Jobs completed each day over the last seven days</p></div><span className="subtle-select">Last 7 days</span></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={completedWeekly} barSize={24}><CartesianGrid vertical={false} stroke="#edf0f5"/><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#8a94a6', fontSize: 12 }} dy={10}/><YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#8a94a6', fontSize: 12 }}/><Tooltip cursor={{ fill: '#f4f7fc' }}/><Bar dataKey="completed" name="Completed jobs" fill="#20a779" radius={[6, 6, 0, 0]}/></BarChart></ResponsiveContainer></div><div className="chart-foot"><span><i className="legend-dot"/> Completed jobs</span><span className="trend-up">Live database data</span></div></section>
              <section className="panel breakdown-panel"><div className="panel-heading"><div><h2>Order status</h2><p>Current workflow distribution</p></div><CalendarDays size={18} className="muted-icon"/></div><div className="status-breakdown">{statuses.map((status) => { const count = orders.filter((order) => order.status === status).length; return <div className="breakdown-row" key={status}><div className="breakdown-label"><span className={`mini-dot ${status.toLowerCase().replace(/ /g, '-')}`}/>{status}<strong>{count}</strong></div><div className="progress-track"><div className={`progress-fill ${status.toLowerCase().replace(/ /g, '-')}`} style={{ width: `${orders.length ? count / orders.length * 100 : 0}%` }}/></div></div>; })}</div><button className="text-link" onClick={() => setPage('Orders')}>View all orders <ArrowUpRight size={14}/></button></section></div>
            <div className="lower-grid"><section className="panel table-panel"><div className="panel-heading"><div><h2>Recent service orders</h2><p>Latest activity across your branches</p></div><button className="text-link" onClick={() => setPage(role === 'Technician' ? 'My Jobs' : 'Orders')}>View all <ArrowUpRight size={14}/></button></div><OrderTable orders={orders.slice(0, 5)} onSelect={setSelected}/></section><section className="panel team-panel"><div className="panel-heading leaderboard-heading"><div><h2>Technician leaderboard</h2><p>Completed jobs {leaderboardPeriod === 'today' ? 'today' : 'this month'}</p></div><div className="leaderboard-filters" role="group" aria-label="Leaderboard period"><button type="button" className={leaderboardPeriod === 'today' ? 'leaderboard-filter active' : 'leaderboard-filter'} aria-pressed={leaderboardPeriod === 'today'} onClick={() => setLeaderboardPeriod('today')}>Today</button><button type="button" className={leaderboardPeriod === 'month' ? 'leaderboard-filter active' : 'leaderboard-filter'} aria-pressed={leaderboardPeriod === 'month'} onClick={() => setLeaderboardPeriod('month')}>This month</button></div></div>{technicianLeaderboard.length === 0 ? <p className="empty-state">No technician records available.</p> : technicianLeaderboard.map((technician, index) => <div className="team-row" key={technician.id}><div className={`avatar team-avatar avatar-${index % 4}`}>{technician.name.slice(0, 1)}</div><div className="team-info"><strong>{index + 1}. {technician.name}</strong><span>{technician.branch} · {technician.activeCount} active</span></div><span className="workload-count">{technician.completedCount} done</span></div>)}</section></div>
          </>}
          {(page === 'Orders' || page === 'My Jobs') && <section className={`panel orders-panel ${page === 'My Jobs' ? 'my-jobs-panel' : ''}`}>{page === 'My Jobs' && <div className="technician-job-summary"><div><strong>{orders.length}</strong><span>Total jobs</span></div><div><strong>{orders.filter((order) => order.status === 'Assigned').length}</strong><span>Assigned</span></div><div><strong>{orders.filter((order) => order.status === 'In Progress').length}</strong><span>In progress</span></div><div><strong>{orders.filter((order) => ['Job Done', 'Reviewed', 'Closed'].includes(order.status)).length}</strong><span>Completed</span></div></div>}<div className="orders-toolbar"><div className="search-box"><Search size={17}/><input placeholder="Search order, customer, technician…" value={search} onChange={(e) => setSearch(e.target.value)}/></div><select className="filter-select" value={filter} onChange={(e) => setFilter(e.target.value)}><option>All</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select><span className="result-count">{visibleOrders.length} orders</span></div>{page === 'My Jobs' ? <><div className="technician-mobile-jobs">{visibleOrders.map((order) => <button type="button" className="technician-job-card" key={order.databaseId} onClick={() => { setCompletionFiles([]); setSelected(order); setAssignTo(order.technicianId ?? ''); }}><div className="technician-job-card-top"><strong>{order.id}</strong><StatusBadge status={order.status}/></div><strong className="technician-job-customer">{order.customerName}</strong><span className="technician-job-service">{order.serviceType}</span><span className="technician-job-address">{order.address}</span><div className="technician-job-card-bottom"><span>{dateLabel(order.createdAt)}</span><span>View job details <ArrowUpRight size={14}/></span></div></button>)}{visibleOrders.length === 0 && <p className="empty-state">No jobs match your search.</p>}</div><div className="technician-desktop-jobs"><OrderTable orders={visibleOrders} onSelect={(order) => { setCompletionFiles([]); setSelected(order); setAssignTo(order.technicianId ?? ''); }}/></div></> : <OrderTable orders={visibleOrders} onSelect={(order) => { setCompletionFiles([]); setSelected(order); setAssignTo(order.technicianId ?? ''); }}/>}</section>}
          {page === 'Technicians' && <div className="technician-grid">{team.map((technician, index) => { const assigned = orders.filter((order) => order.technicianId === technician.id); return <div className="panel technician-card" key={technician.id}><div className={`avatar large-avatar avatar-${index % 4}`}>{technician.name.slice(0, 1)}</div><h3>{technician.name}</h3><p>{technician.branch} branch</p><div className="tech-stats"><div><strong>{assigned.length}</strong><span>Total jobs</span></div><div><strong>{assigned.filter((o) => ['Job Done', 'Reviewed', 'Closed'].includes(o.status)).length}</strong><span>Completed</span></div><div><strong>{assigned.filter((o) => ['Assigned', 'In Progress'].includes(o.status)).length}</strong><span>Active</span></div></div><div className="tech-phone">{technician.phone}</div></div>; })}</div>}
          {page === 'AI Assistant' && (role === 'Admin' || role === 'Manager') && <div className="ai-layout"><section className="panel chat-panel"><div className="chat-header"><div className="ai-avatar"><Sparkles size={20}/></div><div><h2>Operations Assistant</h2><p><span className="online-dot"/> Gemini-powered · Grounded in operational data</p></div><span className="secure-label"><ShieldCheck size={14}/> Controlled queries</span></div><div className="chat-messages">{messages.map((message) => <div className={`message-row ${message.role}`} key={message.id}>{message.role === 'assistant' && <div className="message-avatar"><Bot size={16}/></div>}<div className="message-bubble"><p>{message.content}</p><time>{timeLabel(message.createdAt)}</time></div></div>)}{aiBusy && <div className="message-row assistant"><div className="message-avatar"><Bot size={16}/></div><div className="message-bubble typing">Gemini is thinking<span> ···</span></div></div>}</div><div className="suggestion-area"><span>TRY ASKING</span><div className="suggestions">{['How many jobs are active?', 'Which technician might be overloaded this week?', 'Which technician completed the most jobs?', 'What is our recorded revenue?'].map((suggestion) => <button key={suggestion} onClick={() => setQuestion(suggestion)}>{suggestion}</button>)}</div></div><form className="chat-input" onSubmit={(event) => { event.preventDefault(); void sendQuestion(); }}><input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about jobs, technicians or revenue…"/><button disabled={!question.trim() || aiBusy}><Send size={17}/></button></form><p className="chat-disclaimer">AI responses are based on authorized structured data. Verify important business decisions against source records.</p></section><aside className="ai-side"><div className="panel ai-info-card"><div className="info-icon"><ShieldCheck size={19}/></div><h3>Data-aware by design</h3><p>The assistant uses predefined query operations. Gemini does not receive direct database credentials or execute arbitrary SQL.</p><div className="info-divider"/><div className="info-point"><Check size={15}/> Role-aware access checks</div><div className="info-point"><Check size={15}/> Parameter validation</div><div className="info-point"><Check size={15}/> Answers grounded in records</div></div><div className="panel supported-card"><h3>Supported topics</h3><div className="topic-item"><ClipboardList size={16}/> Job counts and status</div><div className="topic-item"><Users size={16}/> Technician performance and workload</div><div className="topic-item"><BarChart3 size={16}/> Completed-job revenue</div><div className="topic-item"><CalendarDays size={16}/> Date-range comparisons and insights</div></div></aside></div>}

          {page === 'Activity Log' && <section className="panel activity-panel"><div className="panel-heading"><div><h2>Audit trail</h2><p>Important actions recorded by the system</p></div><span className="result-count">{audit.length} events</span></div>{audit.map((entry) => <div className="audit-row" key={entry.id}><div className="audit-icon"><Activity size={16}/></div><div className="audit-content"><strong>{entry.action}</strong><span>{entry.orderId} · by {entry.actor}</span></div><time>{timeLabel(entry.at)}</time></div>)}{audit.length === 0 && <p className="empty-state">No activity has been recorded yet.</p>}</section>}
        </>}
      </div>
      <footer className="footer"><span>© {new Date().getFullYear()} Sejuk Sejuk Service Sdn Bhd</span><span>Authenticated workspace · Live Supabase data</span></footer>
    </main>

    {selected && <div className="modal-backdrop" onClick={() => { setSelected(null); setCompletionFiles([]); }}><div className="modal order-modal" onClick={(event) => event.stopPropagation()}><div className="modal-heading"><div><span className="eyebrow">SERVICE ORDER</span><h2>{selected.id}</h2></div><button className="icon-btn" onClick={() => { setSelected(null); setCompletionFiles([]); }}><X size={19}/></button></div><div className="modal-status"><StatusBadge status={selected.status}/><span>Created {dateLabel(selected.createdAt)}</span></div><div className="detail-grid"><Detail label="Customer" value={selected.customerName}/><Detail label="Phone" value={selected.phone}/><Detail label="Service type" value={selected.serviceType}/><Detail label="Technician" value={selected.technicianName ?? 'Unassigned'}/><Detail label="Quoted price" value={money(selected.quotedPrice)}/><Detail label="Final amount" value={selected.finalAmount === undefined ? 'Not submitted' : money(selected.finalAmount)}/>{selected.finalAmount !== undefined && <Detail label="Payment received" value={money(selected.paymentReceived ?? 0)}/>}{selected.finalAmount !== undefined && selected.paymentMethod && <Detail label="Payment method" value={selected.paymentMethod}/>}{selected.finalAmount !== undefined && <Detail label="Balance due" value={money(selected.balanceDue ?? selected.finalAmount)}/>}</div><div className="detail-block"><span>Service address</span><p>{selected.address}</p></div><div className="detail-block"><span>Problem description</span><p>{selected.problem}</p></div>{selected.adminNotes && <div className="detail-block"><span>Admin notes</span><p>{selected.adminNotes}</p></div>}{selected.workDone && <div className="detail-block"><span>Work done</span><p>{selected.workDone}</p></div>}{selected.remarks && <div className="detail-block"><span>Technician remarks</span><p>{selected.remarks}</p></div>}{selected.attachments && selected.attachments.length > 0 && <div className="detail-block"><span>Service evidence</span><ServiceEvidenceGallery attachments={selected.attachments}/></div>}{(role === 'Admin' || role === 'Manager') && (selected.aiAlerts ?? []).length > 0 && <div className="detail-block order-ai-alerts"><div className="order-ai-alert-heading"><span>AI workflow review</span><span className="order-ai-alert-count">{selected.aiAlerts!.filter((alert) => alert.status === 'Open').length} open</span></div>{selected.aiAlerts!.map((alert) => <article className="order-ai-alert" key={alert.id}><div className="order-ai-alert-top"><strong>{alert.title}</strong><span className={`alert-severity severity-${alert.severity}`}>{alert.severity}</span><span className={`alert-status status-${alert.status.toLowerCase()}`}>{alert.status}</span></div><p>{alert.explanation}</p><span className="ai-alert-meta">Detected {timeLabel(alert.created_at)}</span><div className="ai-alert-actions">{alert.status === 'Open' && <button className="secondary-btn" disabled={alertBusyId === alert.id} onClick={() => void handleAiAlertStatus(alert, 'Acknowledged')}>Acknowledge</button>}{alert.status !== 'Resolved' && <button className="text-link" disabled={alertBusyId === alert.id} onClick={() => void handleAiAlertStatus(alert, 'Resolved')}>Resolve</button>}</div></article>)}</div>}{(!selected.attachments || selected.attachments.length === 0) && selected.attachmentNames && selected.attachmentNames.length > 0 && <div className="detail-block"><span>Service evidence</span><div className="evidence-saved-list">{selected.attachmentNames.map((fileName, index) => <div className="evidence-saved-item" key={`${fileName}-${index}`}>{fileName}</div>)}</div></div>}
      {role === 'Admin' && ['New', 'Assigned'].includes(selected.status) && <div className="assign-row"><label>Assign technician<select value={assignTo} onChange={(event) => setAssignTo(event.target.value)}><option value="">Select technician</option>{team.map((technician) => <option key={technician.id} value={technician.id}>{technician.name} · {technician.branch}</option>)}</select></label><button className="primary-btn" disabled={!assignTo || busy} onClick={() => void handleAssign()}>Save assignment</button></div>}
      {role === 'Technician' && selected.status === 'In Progress' && <form className="completion-form" onSubmit={(event) => { event.preventDefault(); void handleCompletion(selected, new FormData(event.currentTarget)); }}>
        <h3>Submit service completion</h3>
        <label>Work done<textarea name="workDone" required placeholder="Describe the work performed…"/></label>
        <label>Extra charges (RM)<input name="extra" type="number" min="0" step="0.01" value={completionExtraCharges} onChange={(event) => setCompletionExtraCharges(event.target.value)}/></label>
        <label>Payment received (RM)<input name="paymentAmount" type="number" min="0" max={liveFinalAmount} step="0.01" value={completionPaymentAmount} onChange={(event) => setCompletionPaymentAmount(event.target.value)}/></label>
        <label>Payment method<select name="paymentMethod" value={completionPaymentMethod} onChange={(event) => setCompletionPaymentMethod(event.target.value)}><option>Cash</option><option>Bank transfer</option><option>Card</option><option>E-wallet</option><option>Other</option></select></label>
        <label>Remarks<textarea name="remarks" placeholder="Additional notes…"/></label>
        <div className="evidence-section">
          <div className="evidence-heading"><strong>Service evidence</strong><span>{completionFiles.length}/6 files</span></div>
          <label className="evidence-picker">
            <span className="evidence-picker-title">Choose photos, video or PDF</span>
            <span className="evidence-picker-hint">JPG, PNG, WebP, MP4 or PDF · Up to 6 files · 20 MB per file</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,video/mp4,application/pdf"
              multiple
              disabled={busy || completionFiles.length >= 6}
              onChange={(event) => {
                const incoming = Array.from(event.currentTarget.files ?? []);
                const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'application/pdf'];
                if (completionFiles.length + incoming.length > 6) {
                  notify('You can upload a maximum of 6 files per service report.');
                } else {
                  const invalid = incoming.find((file) => !allowedTypes.includes(file.type) || file.size <= 0 || file.size > 20 * 1024 * 1024);
                  if (invalid) notify(`${invalid.name} has an unsupported file type or exceeds the 20 MB limit.`);
                  else setCompletionFiles((current) => [...current, ...incoming]);
                }
                event.currentTarget.value = '';
              }}
            />
          </label>
          {completionFiles.length > 0 && <div className="evidence-file-list">{completionFiles.map((file, index) => <EvidenceFilePreview key={`${file.name}-${file.lastModified}-${index}`} file={file} onRemove={() => setCompletionFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}/>)}</div>}
        </div>
        <button className="primary-btn" type="submit" disabled={busy}><CheckCircle2 size={16}/> {busy ? 'Uploading & saving…' : 'Submit report'}</button>
      </form>}
      {role === 'Admin' && assignmentWhatsApp?.orderId === selected.databaseId && <div className="completion-whatsapp-fallback"><MessageCircle size={17}/><span>Assignment saved. WhatsApp did not open automatically.</span><a href={assignmentWhatsApp.url} target="_blank" rel="noreferrer">Notify technician on WhatsApp</a></div>}{role === 'Technician' && completionWhatsApp?.orderId === selected.databaseId && <div className="completion-whatsapp-fallback"><MessageCircle size={17}/><span>Completion saved. WhatsApp did not open automatically.</span><a href={completionWhatsApp.url} target="_blank" rel="noreferrer">Open WhatsApp</a></div>}
      <div className="modal-actions">{role === 'Technician' && selected.status === 'Assigned' && <button className="primary-btn" disabled={busy} onClick={() => void handleStatus(selected, 'In Progress')}>Start job</button>}{role === 'Manager' && selected.status === 'Job Done' && <span className="approval-tooltip" data-tooltip={(selected.aiAlerts ?? []).some((alert) => alert.status !== 'Resolved') ? 'Resolve all AI workflow alerts before approving this order.' : undefined}><button className="primary-btn" disabled={busy || (selected.aiAlerts ?? []).some((alert) => alert.status !== 'Resolved')} onClick={() => void handleStatus(selected, 'Reviewed')}>Review and approve</button></span>}{role === 'Manager' && selected.status === 'Reviewed' && <span className="approval-tooltip" data-tooltip={(selected.aiAlerts ?? []).some((alert) => alert.status !== 'Resolved') ? 'Resolve all AI workflow alerts before closing this order.' : undefined}><button className="primary-btn" disabled={busy || (selected.aiAlerts ?? []).some((alert) => alert.status !== 'Resolved')} onClick={() => void handleStatus(selected, 'Closed')}>Close order</button></span>}<button className="secondary-btn" onClick={() => { setSelected(null); setCompletionFiles([]); }}>Close</button></div>
    </div></div>}

    {showCreate && <div className="modal-backdrop" onClick={() => !busy && setShowCreate(false)}><div className="modal create-modal" onClick={(event) => event.stopPropagation()}><div className="modal-heading"><div><span className="eyebrow">NEW SERVICE REQUEST</span><h2>Create service order</h2></div><button className="icon-btn" disabled={busy} onClick={() => setShowCreate(false)}><X size={19}/></button></div><form className="create-form" onSubmit={(event) => { event.preventDefault(); void handleCreateOrder(new FormData(event.currentTarget)); }}><div className="form-grid"><label>Customer name<input name="customer" required placeholder="e.g. Ahmad Rahman"/></label><label>Phone number<input name="phone" required placeholder="e.g. 60123456789"/></label><label className="full">Service address<input name="address" required placeholder="Full service address"/></label><label>Service type<select name="serviceType">{serviceTypes.map((service) => <option key={service}>{service}</option>)}</select></label><label>Quoted price (RM)<input name="price" type="number" min="0" step="0.01" required defaultValue="150"/></label><label>Assign technician<select name="technician"><option value="">Unassigned</option>{team.map((technician) => <option value={technician.id} key={technician.id}>{technician.name} · {technician.branch}</option>)}</select></label><label className="full">Problem description<textarea name="problem" required placeholder="Describe the customer’s issue…"/></label><label className="full">Admin notes<textarea name="notes" placeholder="Access instructions, preferred time, etc."/></label></div><div className="form-actions"><button type="button" className="secondary-btn" disabled={busy} onClick={() => setShowCreate(false)}>Cancel</button><button className="primary-btn" type="submit" disabled={busy}><Plus size={16}/> {busy ? 'Creating…' : 'Create order'}</button></div></form></div></div>}
    {toast && <div className="toast"><CheckCircle2 size={17}/>{toast}</div>}
  </div>;
}

function OrderTable({ orders, onSelect }: { orders: ServiceOrder[]; onSelect: (order: ServiceOrder) => void }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Order / Customer</th><th>Service</th><th>Technician</th><th>Date</th><th>Status</th><th>Quoted</th></tr></thead><tbody>{orders.map((order) => <tr key={order.databaseId} onClick={() => onSelect(order)}><td><strong>{order.id}</strong><span>{order.customerName}</span></td><td>{order.serviceType}</td><td>{order.technicianName ?? <span className="unassigned">Unassigned</span>}</td><td>{dateLabel(order.createdAt)}</td><td><StatusBadge status={order.status}/></td><td>{money(order.quotedPrice)}</td></tr>)}{orders.length === 0 && <tr><td colSpan={6} className="empty-state">No service orders match your search.</td></tr>}</tbody></table></div>;
}
function Detail({ label, value }: { label: string; value: string }) { return <div className="detail-item"><span>{label}</span><strong>{value}</strong></div>; }
function LoadingScreen({ label }: { label: string }) { return <main className="auth-screen"><div className="auth-card loading-card"><div className="brand-mark"><AirVent size={23}/></div><p>{label}</p></div></main>; }
function SetupNotice() { return <main className="auth-screen"><section className="auth-card"><div className="auth-brand"><div className="brand-mark"><AirVent size={23}/></div><div><strong>sejuk sejuk</strong><span>service operations</span></div></div><h1>Supabase configuration required</h1><p>Add your Supabase project URL and publishable/anon key to the root <code>.env</code> file, then restart the Vite server.</p></section></main>; }
function ProfileProblem({ message, onSignOut }: { message: string; onSignOut: () => void }) { return <main className="auth-screen"><section className="auth-card"><div className="auth-brand"><div className="brand-mark"><AirVent size={23}/></div><div><strong>sejuk sejuk</strong><span>service operations</span></div></div><h1>Profile setup required</h1><p>{message}</p><p>Check that a row exists in <code>public.profiles</code> with an ID matching your Supabase Auth user UUID.</p><button className="secondary-btn" onClick={onSignOut}>Sign out</button></section></main>; }


function EvidenceFilePreview({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [previewUrl, setPreviewUrl] = useState('');
  useEffect(() => {
    if (!file.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const sizeLabel = file.size < 1024 * 1024
    ? `${(file.size / 1024).toFixed(0)} KB`
    : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

  return <div className="evidence-file">
    {previewUrl ? <img src={previewUrl} alt={file.name} className="evidence-thumbnail"/> : <div className="evidence-file-type">{file.type === 'video/mp4' ? 'MP4' : 'PDF'}</div>}
    <div className="evidence-file-info"><strong title={file.name}>{file.name}</strong><span>{sizeLabel}</span></div>
    <button type="button" className="evidence-remove" onClick={onRemove} aria-label={`Remove ${file.name}`}><X size={15}/></button>
  </div>;
}


function ServiceEvidenceGallery({ attachments }: { attachments: ServiceAttachment[] }) {
  const [files, setFiles] = useState<Array<{ attachment: ServiceAttachment; viewUrl: string; downloadUrl: string }>>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const client = supabase;
    setFiles([]);
    setError('');

    if (!client) {
      setError('Supabase is not configured. Evidence links are unavailable.');
      return () => { active = false; };
    }

    async function createLinks() {
      const links = await Promise.all(attachments.map(async (attachment) => {
        const { data: viewData, error: viewError } = await client!.storage
          .from('service-evidence')
          .createSignedUrl(attachment.storagePath, 5 * 60);
        if (viewError) throw viewError;

        const { data: downloadData, error: downloadError } = await client!.storage
          .from('service-evidence')
          .createSignedUrl(attachment.storagePath, 5 * 60, { download: attachment.fileName });
        if (downloadError) throw downloadError;

        return {
          attachment,
          viewUrl: viewData.signedUrl,
          downloadUrl: downloadData.signedUrl,
        };
      }));

      if (active) setFiles(links);
    }

    void createLinks().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to prepare secure evidence links.');
    });

    return () => { active = false; };
  }, [attachments]);

  const sizeLabel = (sizeBytes: number | null) => {
    if (!sizeBytes || sizeBytes <= 0) return 'File';
    return sizeBytes < 1024 * 1024
      ? `${(sizeBytes / 1024).toFixed(0)} KB`
      : `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return <div className="evidence-saved-list">
    {attachments.map((attachment) => {
      const file = files.find((item) => item.attachment.storagePath === attachment.storagePath);
      const isImage = attachment.mimeType?.startsWith('image/') ?? false;
      const isVideo = attachment.mimeType === 'video/mp4';

      return <div className="evidence-saved-item" key={attachment.storagePath}>
        {file && isImage && <a href={file.viewUrl} target="_blank" rel="noreferrer" aria-label={`View ${attachment.fileName}`}>
          <img className="evidence-saved-preview" src={file.viewUrl} alt={attachment.fileName}/>
        </a>}
        {file && isVideo && <video className="evidence-saved-video" src={file.viewUrl} controls preload="metadata"/>}
        {file && !isImage && !isVideo && <a className="evidence-saved-file-icon" href={file.viewUrl} target="_blank" rel="noreferrer">PDF</a>}
        <div className="evidence-saved-content">
          <strong title={attachment.fileName}>{attachment.fileName}</strong>
          <span>{sizeLabel(attachment.sizeBytes)}{attachment.mimeType ? ` · ${attachment.mimeType}` : ''}</span>
          {file
            ? <div className="evidence-saved-actions">
                <a href={file.viewUrl} target="_blank" rel="noreferrer">View</a>
                <a href={file.downloadUrl} download={attachment.fileName}>Download</a>
              </div>
            : <span>{error || 'Preparing secure link…'}</span>}
        </div>
      </div>;
    })}
  </div>;
}
