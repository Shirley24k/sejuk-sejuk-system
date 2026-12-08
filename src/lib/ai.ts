import { apiRequest } from './api';
import type { AiMessage } from '../types';

export async function askOperationsAssistant(question: string): Promise<AiMessage> {
  const data = await apiRequest<{answer:string;records?:Record<string, unknown>[]}>('/ai/query', { method:'POST', body:JSON.stringify({question}) });
  return { id:crypto.randomUUID(), role:'assistant', createdAt:new Date().toISOString(), content:data.answer, records:data.records ?? [] };
}
