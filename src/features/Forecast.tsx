import { useState } from 'react';
import { ForecastChart } from '../components/charts';
import { BigMoney, Card, Segmented, Slider, TextButton, useMoney } from '../components/ui';
import { setForecast } from '../lib/actions';
import { formatCompact } from '../lib/currency';
import { forecastAt, forecastInput, forecastSeries, planMonthly, type ForecastPoint } from '../lib/finance';
import { useAppState } from '../lib/store';

const MODES = [
  { value: 'savings', label: 'Savings account' },
  { value: 'invested', label: 'Invested growth' },
] as const;

export function Forecast({ now }: { now: Date }) {
  const state = useAppState();
  const money = useMoney();
  const [scrub, setScrub] = useState<ForecastPoint | null>(null);
  const [table, setTable] = useState(false);
  const input = forecastInput(state);
  const { mode, monthly } = state.forecast;
  const invested = mode === 'invested';
  const point = scrub ?? forecastAt(input, input.years * 12);
  const year = now.getFullYear() + Math.round(point.year);
  const growth = point.total - point.contributed;
  const share = point.total > 0 ? Math.max(0, Math.min(1, point.contributed / point.total)) : 1;
  const plan = planMonthly(state);
  const monthlyMax = niceCeiling(Math.max(plan * 3, state.profile.monthlyIncome, input.monthly, 100));
  const monthlyStep = monthlyMax / 100;
  const whole = { decimals: 'none' } as const;

  return (
    <div className="rise space-y-3.5">
      <Card label="Projected net worth">
        <p className="label">{point.year === 0 ? 'Net worth today' : `Projected net worth in ${year}`}</p>
        <div className="mt-1 mb-2.5"><BigMoney value={Math.round(point.total)} max={50} from={0} /></div>
        <ul className="mb-2 flex gap-4 text-[13px] text-ink-2" aria-label="Chart key">
          {[['var(--c-transport)', 'Net worth'], ['var(--c-groceries)', 'What you put in']].map(([color, label]) => (
            <li key={label} className="flex items-center gap-1.5"><span aria-hidden className="h-[3px] w-4 rounded-full" style={{ background: color }} />{label}</li>
          ))}
        </ul>
        <ForecastChart input={input} startYear={now.getFullYear()} onScrub={setScrub} />

        <div className="mt-4 border-t border-hairline pt-3">
          <div className="flex items-baseline justify-between">
            <span className="text-[15px] font-medium">Look ahead</span>
            <span className="num text-[17px] font-semibold">{input.years} {input.years === 1 ? 'year' : 'years'}</span>
          </div>
          <Slider label="Years ahead" min={1} max={30} value={input.years} describe={`${input.years} years`} onChange={(years) => { setScrub(null); setForecast({ years }); }} />
          <div className="num -mt-0.5 flex justify-between px-3 text-[12px] text-ink-2" aria-hidden>
            {[1, 10, 20, 30].map((tick) => <span key={tick} className="w-6 text-center">{tick}</span>)}
          </div>
        </div>
      </Card>

      <Card title="What it is made of">
        <div className="mb-4 flex h-3 gap-[2px]" aria-hidden>
          <span className="rounded-[5px] transition-[width] duration-500" style={{ width: `${share * 100}%`, background: 'var(--c-groceries)' }} />
          <span className="min-w-0 flex-1 rounded-[5px]" style={{ background: 'var(--c-transport)' }} />
        </div>
        <dl className="num space-y-2.5">
          <Part color="var(--c-groceries)" label="Total contributed" detail={`${money(input.start, whole)} today plus ${money(input.monthly, whole)} a month`} value={money(point.contributed, whole)} />
          <Part color="var(--c-transport)" label="Projected growth" detail={`${input.rate}% a year, compounded monthly`} value={money(growth, { ...whole, sign: true })} />
        </dl>
      </Card>

      <Card title="Assumptions">
        <Segmented label="Growth type" options={MODES} value={mode} onChange={(next) => setForecast({ mode: next })} />
        <div className="mt-4 flex items-baseline justify-between">
          <span className="text-[15px] font-medium">Annual return</span>
          <span className="num text-[17px] font-semibold">{input.rate}%</span>
        </div>
        <Slider label="Annual return" min={0} max={25} step={0.5} value={Math.min(25, input.rate)} describe={`${input.rate}% a year`}
          onChange={(rate) => setForecast(invested ? { investedRate: rate } : { savingsRate: rate })} />
        <div className="mt-3 flex items-baseline justify-between gap-3">
          <span className="text-[15px] font-medium">Added each month</span>
          <span className="num text-[17px] font-semibold">{money(input.monthly, whole)}</span>
        </div>
        <Slider label="Added each month" min={0} max={monthlyMax} step={monthlyStep} value={Math.min(monthlyMax, input.monthly)} describe={money(input.monthly, whole)}
          onChange={(value) => setForecast({ monthly: value })} />
        {monthly !== null && monthly !== plan && (
          <div className="mt-1"><TextButton onClick={() => setForecast({ monthly: null })}>Use my plan ({money(plan, whole)})</TextButton></div>
        )}
        <p className="mt-3 text-[13px] text-ink-2">
          An estimate, not a promise. It leaves out inflation, tax and fees{invested ? ', and real markets rise and fall along the way' : ''}.
        </p>
      </Card>

      <Card title="Year by year" action={<TextButton onClick={() => setTable(!table)}>{table ? 'Hide' : 'Show'}</TextButton>}>
        {table ? (
          <table className="num w-full text-end text-[14px]">
            <thead className="text-[12px] text-ink-2">
              <tr><th className="py-1.5 text-start font-medium">Year</th><th className="font-medium">Contributed</th><th className="font-medium">Growth</th><th className="font-medium">Total</th></tr>
            </thead>
            <tbody>
              {forecastSeries(input).map((entry) => (
                <tr key={entry.year} className="border-t border-hairline">
                  <th className="py-2 text-start font-medium">{now.getFullYear() + entry.year}</th>
                  {[entry.contributed, entry.total - entry.contributed].map((value, index) => (
                    <td key={index} className="text-ink-2">{formatCompact(value, state.prefs.currency, false)}</td>
                  ))}
                  <td className="font-semibold">{formatCompact(entry.total, state.prefs.currency, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-[15px] text-ink-2">See every year as a table.</p>
        )}
      </Card>
    </div>
  );
}

function Part({ color, label, detail, value }: { color: string; label: string; detail: string; value: string }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />
      <dt className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium">{label}</span>
        <span className="block text-[13px] text-ink-2">{detail}</span>
      </dt>
      <dd className="text-[16px] font-semibold">{value}</dd>
    </div>
  );
}

/** 1, 2 or 5 times a power of ten, so slider steps land on tidy amounts. */
function niceCeiling(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 5, 10].find((factor) => factor * power >= value) ?? 10) * power;
}
