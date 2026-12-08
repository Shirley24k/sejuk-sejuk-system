import { apiRequest } from './api';
import type { OrderStatus, ServiceOrder, ServiceType, Technician } from '../types';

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
export async function createOrder(input: CreateOrderInput): Promise<ServiceOrder> {
  const result = await apiRequest<{ order: ServiceOrder }>('/orders', { method:'POST', body:JSON.stringify(input) });
  return result.order;
}
export async function assignOrder(order: ServiceOrder, technicianId: string, _technicianName: string): Promise<ServiceOrder> {
  const result = await apiRequest<{ order: ServiceOrder }>(`/orders/${order.databaseId}/assignment`, { method:'PATCH', body:JSON.stringify({technicianId}) });
  return result.order;
}
export async function changeOrderStatus(order: ServiceOrder, status: OrderStatus): Promise<ServiceOrder> {
  const result = await apiRequest<{ order: ServiceOrder }>(`/orders/${order.databaseId}/status`, { method:'PATCH', body:JSON.stringify({status}) });
  return result.order;
}
export async function submitCompletionReport(order: ServiceOrder, input: {workDone:string;extraCharges:number;remarks:string}): Promise<ServiceOrder> {
  const result = await apiRequest<{ order: ServiceOrder }>(`/orders/${order.databaseId}/completion`, { method:'POST', body:JSON.stringify(input) });
  return result.order;
}
