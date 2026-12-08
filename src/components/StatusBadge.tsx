import type { OrderStatus } from '../types';
export default function StatusBadge({status}:{status:OrderStatus}) { return <span className={`status status-${status.toLowerCase().replace(/ /g,'-')}`}><span/> {status}</span>; }
