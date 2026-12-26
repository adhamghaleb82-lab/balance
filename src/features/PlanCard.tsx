import { Lightbulb } from 'lucide-react';
import { CATEGORY_ICONS, Tile, categoryColor } from '../components/icons';
import { Fit } from '../components/ui';
import type { PlanDraft } from '../lib/actions';
import { CATEGORIES } from '../lib/categories';
import { formatMoney } from '../lib/currency';
import { insightsFor } from '../lib/plan';

export function PlanCard({ draft, emergencySaved }: { draft: PlanDraft; emergencySaved?: number }) {
  const money = (value: number): string => formatMoney(value, draft.currency, { decimals: 'none' });
  const insights = insightsFor({ ...draft, emergencySaved });
  const limits = CATEGORIES.map(({ id, label }) => ({ id, label, amount: draft.limits[id] }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const largest = limits[0]?.amount ?? 1;
  const months = insights.monthsToEmergency;
  const facts = [
    { label: 'Spend', value: money(draft.budget), detail: `${money(insights.perDay)} a day` },
    { label: 'Save', value: money(draft.save), detail: 'every month' },
    { label: 'Emergency', value: money(draft.emergency), detail: 'every month' },
  ];
  return (
    <div className="rise space-y-3">
      <section className="glass card" aria-label="Your spending style">
        <div className="flex items-center gap-3.5">
          <Tile icon={CATEGORY_ICONS[insights.leading]} color={categoryColor(insights.leading)} size={52} />
          <div>
            <p className="label">Your spending style</p>
            <h2 className="text-[22px] font-bold tracking-[-0.02em]">{insights.style.name}</h2>
          </div>
        </div>
        <p className="mt-3 text-[15px] text-ink-2">{insights.style.line}</p>
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {facts.map(({ label, value, detail }) => (
            <div key={label} className="rounded-[18px] bg-fill px-2.5 py-3">
              <dt className="text-[12px] font-medium text-ink-2">{label}</dt>
              <dd className="num mt-1 font-semibold"><Fit text={value} max={16} /></dd>
              <dd className="num text-ink-2"><Fit text={detail} max={12} /></dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="glass card" aria-label="Monthly limits">
        <h2 className="mb-3 text-[17px] font-semibold">Monthly limits</h2>
        <ul className="space-y-3">
          {limits.map(({ id, label, amount }) => (
            <li key={id}>
              <div className="mb-1.5 flex justify-between gap-3 text-[15px]">
                <span>{label}</span>
                <span className="num font-medium">{money(amount)}</span>
              </div>
              <div className="h-1.5 rounded-full" style={{ width: `${Math.max(2, (amount / largest) * 100)}%`, background: categoryColor(id) }} aria-hidden />
            </li>
          ))}
        </ul>
      </section>
      <section className="glass card" aria-label="Next steps">
        <h2 className="mb-1 text-[17px] font-semibold">Emergency fund</h2>
        <p className="num text-[15px] text-ink-2">
          {months === null || insights.emergencyTarget === 0
            ? 'Set an amount aside each month to build one.'
            : months === 0
              ? `You already have three months of spending set aside.`
              : `${money(insights.emergencyTarget)} covers three months of spending. You get there in ${months} ${months === 1 ? 'month' : 'months'}.`}
        </p>
        <ul className="mt-4 space-y-2.5 border-t border-hairline pt-4">
          {insights.tips.map((tip) => (
            <li key={tip} className="flex gap-2.5 text-[15px]">
              <Lightbulb size={18} className="mt-0.5 shrink-0 text-warn-ink" aria-hidden />
              {tip}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
