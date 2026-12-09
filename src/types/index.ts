export type Role = 'Admin' | 'Technician' | 'Manager';
export type OrderStatus = 'New' | 'Assigned' | 'In Progress' | 'Job Done' | 'Reviewed' | 'Closed';
export type ServiceType = 'Aircond cleaning' | 'Repair' | 'Installation' | 'Gas refill' | 'Inspection';
export interface Technician { id: string; name: string; phone: string; branch: string; }
export interface ServiceAttachment { storagePath: string; fileName: string; mimeType: string | null; sizeBytes: number | null; }
export interface ServiceOrder {
  id: string;
  databaseId: string;
  customerName: string;
  phone: string;
  address: string;
  problem: string;
  serviceType: ServiceType;
  quotedPrice: number;
  technicianId: string | null;
  technicianName: string | null;
  adminNotes: string;
  status: OrderStatus;
  createdAt: string;
  completedAt?: string;
  workDone?: string;
  extraCharges?: number;
  finalAmount?: number;
  paymentReceived?: number;
  paymentMethod?: string;
  balanceDue?: number;
  remarks?: string;
  attachmentNames?: string[];
  attachments?: ServiceAttachment[];
  aiAlerts?: AiAlert[];
  reviewedAt?: string;
}
export interface NotificationItem { id: string; type: 'job_completed'; title: string; message: string; orderId: string; orderNo: string; isRead: boolean; createdAt: string; }

export interface AuditEntry { id: string; orderId: string; action: string; actor: string; at: string; }
export interface AiMessage { id: string; role: 'user' | 'assistant'; content: string; createdAt: string; records?: Record<string, unknown>[]; }

export interface AiAlert {
  id: string;
  order_id: string;
  order_no: string;
  severity: 'low' | 'medium' | 'high';
  title: string;
  explanation: string;
  status: 'Open' | 'Acknowledged' | 'Resolved';
  created_at: string;
}

export interface CompletionSubmissionResult {
  order: ServiceOrder;
  whatsappUrl: string | null;
  whatsappWarning: string | null;
}
