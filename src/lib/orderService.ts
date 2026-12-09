import { apiRequest } from './api';
import { supabase } from './supabase';
import type { CompletionSubmissionResult, OrderStatus, ServiceOrder, ServiceType, Technician } from '../types';

export interface CreateOrderInput {
  customerName: string;
  phone: string;
  address: string;
  problem: string;
  serviceType: ServiceType;
  quotedPrice: number;
  technicianId: string | null;
  adminNotes: string;
}

const evidenceBucket = 'service-evidence';
const allowedEvidenceTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'application/pdf',
]);
const maxEvidenceFiles = 6;
const maxEvidenceFileSize = 20 * 1024 * 1024;

export async function fetchOrders(): Promise<ServiceOrder[]> {
  const result = await apiRequest<{ orders: ServiceOrder[] }>('/orders');
  return result.orders;
}
export async function fetchTechnicians(): Promise<Technician[]> {
  const result = await apiRequest<{ technicians: Technician[] }>('/technicians');
  return result.technicians;
}
export async function fetchAuditLogs() {
  const result = await apiRequest<{ audit: Array<{id:string;orderId:string;action:string;actor:string;at:string}> }>('/audit');
  return result.audit;
}
export interface AssignmentResult {
  order: ServiceOrder;
  technicianWhatsappUrl: string | null;
  technicianWhatsappWarning: string | null;
}
export async function createOrder(input: CreateOrderInput): Promise<AssignmentResult> {
  return apiRequest<AssignmentResult>('/orders', { method:'POST', body:JSON.stringify(input) });
}
export async function assignOrder(order: ServiceOrder, technicianId: string, _technicianName: string): Promise<AssignmentResult> {
  return apiRequest<AssignmentResult>(`/orders/${order.databaseId}/assignment`, { method:'PATCH', body:JSON.stringify({technicianId}) });
}
export async function changeOrderStatus(order: ServiceOrder, status: OrderStatus): Promise<ServiceOrder> {
  const result = await apiRequest<{ order: ServiceOrder }>(`/orders/${order.databaseId}/status`, { method:'PATCH', body:JSON.stringify({status}) });
  return result.order;
}

export async function submitCompletionReport(
  order: ServiceOrder,
  input: { workDone: string; extraCharges: number; remarks: string; paymentAmount: number; paymentMethod: 'Cash' | 'Bank transfer' | 'Card' | 'E-wallet' | 'Other' | null; attachments: File[] },
): Promise<CompletionSubmissionResult> {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (input.attachments.length > maxEvidenceFiles) {
    throw new Error(`You can upload a maximum of ${maxEvidenceFiles} files.`);
  }

  const invalidFile = input.attachments.find((file) =>
    !allowedEvidenceTypes.has(file.type) || file.size <= 0 || file.size > maxEvidenceFileSize,
  );
  if (invalidFile) {
    throw new Error(`${invalidFile.name} has an unsupported file type or exceeds the 20 MB limit.`);
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) throw new Error('Your session has expired. Please sign in again.');

  const uploadedPaths: string[] = [];
  const attachments: Array<{ storagePath: string; fileName: string; mimeType: string; sizeBytes: number }> = [];

  try {
    for (const file of input.attachments) {
      const safeName = file.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-120) || 'attachment';
      const storagePath = `${userData.user.id}/${order.databaseId}/${crypto.randomUUID()}-${safeName}`;
      const { data, error } = await supabase.storage
        .from(evidenceBucket)
        .upload(storagePath, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: false,
        });
      if (error) throw new Error(`Unable to upload ${file.name}: ${error.message}`);

      uploadedPaths.push(data.path);
      attachments.push({
        storagePath: data.path,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      });
    }

    const result = await apiRequest<CompletionSubmissionResult>(`/orders/${order.databaseId}/completion`, {
      method: 'POST',
      body: JSON.stringify({
        workDone: input.workDone,
        extraCharges: input.extraCharges,
        remarks: input.remarks,
        paymentAmount: input.paymentAmount,
        paymentMethod: input.paymentMethod,
        attachments,
      }),
    });
    return result;
  } catch (error) {
    // Remove uploaded objects if a later upload or the service-report transaction fails.
    if (uploadedPaths.length > 0) {
      await supabase.storage.from(evidenceBucket).remove(uploadedPaths).catch(() => undefined);
    }
    throw error;
  }
}

export async function updateAiAlertStatus(id: string, status: 'Acknowledged' | 'Resolved') {
  const result = await apiRequest<{ alert: import('../types').AiAlert }>(`/ai/alerts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
  return result.alert;
}

export async function fetchNotifications(): Promise<{ notifications: import('../types').NotificationItem[]; unreadCount: number }> {
  return apiRequest('/notifications');
}
export async function markNotificationRead(id: string): Promise<void> {
  await apiRequest('/notifications/' + id + '/read', { method: 'PATCH' });
}
export async function markAllNotificationsRead(): Promise<void> {
  await apiRequest('/notifications/read-all', { method: 'PATCH' });
}
