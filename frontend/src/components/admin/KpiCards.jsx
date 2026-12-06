import React from 'react';
import { Building2, CircleDollarSign, Clock, AlertTriangle } from 'lucide-react';

export default function KpiCards({ stats = {} }) {
  const cards = [
    {
      title: "TAUX D'OCCUPATION",
      value: stats.tauxOccupation ?? '—',
      subtitle: stats.locauxEnregistres !== undefined ? `${stats.locauxEnregistres} locaux enregistrés` : 'En attente de données',
      icon: Building2,
      iconClass: 'bg-amber-500/10 text-amber-400 border-amber-500/20'
    },
    {
      title: 'LOYERS PERÇUS',
      value: stats.loyersPercus ?? '—',
      subtitle: 'Exercice en cours',
      icon: CircleDollarSign,
      iconClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
    },
    {
      title: 'LOYERS EN ATTENTE',
      value: stats.loyersEnAttente ?? '—',
      subtitle: 'En cours de recouvrement',
      icon: Clock,
      iconClass: 'bg-amber-500/10 text-amber-400 border-amber-500/20'
    },
    {
      title: 'BAUX À ÉCHÉANCE (< 3 MOIS)',
      value: stats.bauxEcheance ?? '—',
      subtitle: 'Suivi des échéances',
      icon: AlertTriangle,
      iconClass: 'bg-red-500/10 text-red-400 border-red-500/20'
    }
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
      {cards.map((card, index) => {
        const Icon = card.icon;
        return (
          <div
            key={index}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex items-start justify-between shadow-lg"
          >
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {card.title}
              </p>
              <p className="text-2xl font-extrabold text-white mt-2">
                {card.value}
              </p>
              <p className="text-xs text-slate-400 mt-2">
                {card.subtitle}
              </p>
            </div>
            <div className={`p-3 rounded-xl border ${card.iconClass}`}>
              <Icon className="w-5 h-5" />
            </div>
          </div>
        );
      })}
    </div>
  );
}