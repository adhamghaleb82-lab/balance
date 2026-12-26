import {
  ArrowDownLeft, Banknote, CarFront, CircleEllipsis, Cpu, CreditCard, Gamepad2, Gift, GraduationCap, HeartPulse, House,
  PiggyBank, Plane, ReceiptText, Repeat, ShieldCheck, ShoppingBag, ShoppingBasket, Star, UtensilsCrossed, WalletMinimal,
  type LucideIcon,
} from 'lucide-react';
import type { AccountType, CategoryId, GoalIcon, TxType } from '../lib/types';

export const CATEGORY_ICONS: Record<CategoryId, LucideIcon> = {
  transport: CarFront, food: UtensilsCrossed, groceries: ShoppingBasket, bills: ReceiptText, shopping: ShoppingBag, health: HeartPulse,
  entertainment: Gamepad2, subscriptions: Repeat, other: CircleEllipsis,
};
export const GOAL_ICONS: Record<GoalIcon, LucideIcon> = {
  shield: ShieldCheck, cpu: Cpu, plane: Plane, car: CarFront, home: House, gift: Gift, study: GraduationCap, star: Star,
};
export const ACCOUNT_ICONS: Record<AccountType, LucideIcon> = { card: CreditCard, cash: Banknote, wallet: WalletMinimal, savings: PiggyBank };

export const categoryColor = (id: CategoryId): string => `var(--c-${id})`;

/** Rounded tile with a tinted glass fill. The colour is a cue; a text label always sits next to it. */
export function Tile({ icon: Icon, color, size = 42 }: { icon: LucideIcon; color: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center"
      style={{
        width: size, height: size, borderRadius: size * 0.34, color: `color-mix(in oklab, ${color} 82%, var(--ink))`,
        background: `color-mix(in srgb, ${color} 17%, transparent)`, boxShadow: `inset 0 1px 0 color-mix(in srgb, ${color} 26%, transparent)`,
      }}
    >
      <Icon size={size * 0.48} strokeWidth={1.8} />
    </span>
  );
}

export const CategoryTile = ({ category, type = 'expense', size }: { category: CategoryId; type?: TxType; size?: number }) =>
  type === 'income' ? (
    <Tile icon={ArrowDownLeft} color="var(--c-income)" size={size} />
  ) : (
    <Tile icon={CATEGORY_ICONS[category]} color={categoryColor(category)} size={size} />
  );
