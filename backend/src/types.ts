import type { Request } from 'express';
export type AppRole = 'Admin' | 'Technician' | 'Manager';
export interface AuthUser { id: string; email?: string; }
export interface UserProfile { id: string; full_name: string; role: AppRole; branch: string | null; phone: string | null; is_active: boolean; }
export interface AuthedRequest extends Request { authUser?: AuthUser; profile?: UserProfile; accessToken?: string; }
