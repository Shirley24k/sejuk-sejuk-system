import type { LucideIcon } from 'lucide-react';
export default function StatCard({label,value,detail,icon:Icon,tone='blue'}:{label:string;value:string|number;detail:string;icon:LucideIcon;tone?:'blue'|'green'|'amber'|'violet'}) {
  return <div className="stat-card"><div><p className="stat-label">{label}</p><p className="stat-value">{value}</p><p className="stat-detail">{detail}</p></div><div className={`stat-icon ${tone}`}><Icon size={20}/></div></div>;
}
