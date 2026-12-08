import type { AuditEntry, ServiceOrder, Technician } from '../types';
export const technicians: Technician[] = [
  { id:'tech-ali', name:'Ali', phone:'60123456789', branch:'Kuala Lumpur' },
  { id:'tech-john', name:'John', phone:'60129876543', branch:'Selangor' },
  { id:'tech-bala', name:'Bala', phone:'601122233344', branch:'Penang' },
  { id:'tech-yusoff', name:'Yusoff', phone:'601155566677', branch:'Johor' },
];
const daysAgo = (days:number, hour=10) => { const d=new Date(); d.setDate(d.getDate()-days); d.setHours(hour,0,0,0); return d.toISOString(); };
export const initialOrders: ServiceOrder[] = [
  {id:'SS-2026-1001',databaseId:'demo-1001',customerName:'Ahmad Rahman',phone:'60123456701',address:'No. 12, Jalan Sejuk, Shah Alam',problem:'Air conditioner not cooling properly',serviceType:'Aircond cleaning',quotedPrice:150,technicianId:'tech-ali',technicianName:'Ali',adminNotes:'Call before arrival',status:'Closed',createdAt:daysAgo(8),completedAt:daysAgo(7),workDone:'Cleaned filters and indoor unit',extraCharges:0,finalAmount:150,remarks:'Cooling restored',attachmentNames:['before.jpg','after.jpg'],reviewedAt:daysAgo(6)},
  {id:'SS-2026-1002',databaseId:'demo-1002',customerName:'Mei Ling Tan',phone:'60123456702',address:'Bangsar South, Kuala Lumpur',problem:'Water leaking from indoor unit',serviceType:'Repair',quotedPrice:220,technicianId:'tech-bala',technicianName:'Bala',adminNotes:'Condo security registration required',status:'Reviewed',createdAt:daysAgo(5),completedAt:daysAgo(2),workDone:'Cleared drainage pipe and tested unit',extraCharges:30,finalAmount:250,remarks:'Customer informed of extra part',attachmentNames:['drain.jpg'],reviewedAt:daysAgo(1)},
  {id:'SS-2026-1003',databaseId:'demo-1003',customerName:'Siti Aminah',phone:'60123456703',address:'Setapak, Kuala Lumpur',problem:'Install air conditioner in master bedroom',serviceType:'Installation',quotedPrice:650,technicianId:'tech-john',technicianName:'John',adminNotes:'New installation',status:'In Progress',createdAt:daysAgo(1)},
  {id:'SS-2026-1004',databaseId:'demo-1004',customerName:'Daniel Wong',phone:'60123456704',address:'Petaling Jaya, Selangor',problem:'Aircond making unusual noise',serviceType:'Inspection',quotedPrice:100,technicianId:null,technicianName:null,adminNotes:'Customer available after 2 PM',status:'New',createdAt:daysAgo(0)},
  {id:'SS-2026-1005',databaseId:'demo-1005',customerName:'Nur Aisyah',phone:'60123456705',address:'Cheras, Kuala Lumpur',problem:'Annual servicing for two units',serviceType:'Aircond cleaning',quotedPrice:280,technicianId:'tech-ali',technicianName:'Ali',adminNotes:'Two units',status:'Assigned',createdAt:daysAgo(0)},
  {id:'SS-2026-1006',databaseId:'demo-1006',customerName:'Kumar Raj',phone:'60123456706',address:'Skudai, Johor',problem:'Gas refill required',serviceType:'Gas refill',quotedPrice:180,technicianId:'tech-yusoff',technicianName:'Yusoff',adminNotes:'Check for leaks first',status:'Job Done',createdAt:daysAgo(3),completedAt:daysAgo(0),workDone:'Leak checked and gas refilled',extraCharges:0,finalAmount:180,remarks:'Unit operating normally',attachmentNames:[]},
];
export const initialAudit: AuditEntry[] = [
  {id:'a1',orderId:'SS-2026-1001',action:'Order closed',actor:'Manager',at:daysAgo(6)},
  {id:'a2',orderId:'SS-2026-1002',action:'Job reviewed',actor:'Manager',at:daysAgo(1)},
  {id:'a3',orderId:'SS-2026-1006',action:'Completion report submitted',actor:'Yusoff',at:daysAgo(0)},
];
