export interface PricedLine {
  unitPricePaise: number;
  quantity: number;
}

export interface PriceSummary {
  itemCount: number;
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
}

/**
 * Money is integer paise. The dataset has no fee or tax fields, so delivery fee is 0
 * and total = item subtotal. Every total is computed by the server, never by the model.
 */
export function priceCart(lines: readonly PricedLine[]): PriceSummary {
  let itemCount = 0;
  let subtotalPaise = 0;
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 0) {
      throw new Error('Invalid quantity');
    }
    if (!Number.isInteger(line.unitPricePaise) || line.unitPricePaise < 0) {
      throw new Error('Invalid price');
    }
    itemCount += line.quantity;
    subtotalPaise += line.unitPricePaise * line.quantity;
  }
  const deliveryFeePaise = 0;
  return { itemCount, subtotalPaise, deliveryFeePaise, totalPaise: subtotalPaise + deliveryFeePaise };
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

export interface ShareLine {
  key: string;
  subtotalPaise: number;
}

/**
 * Split a fee (in paise) across participants so that all shares add up exactly to
 * the order total. Rounding: floor each proportional fee share, then hand the remaining
 * paise out one by one by largest fractional remainder; ties break by key ascending.
 * With zero item subtotal the fee is split equally with the same largest-remainder rule.
 * Returns subtotal + fee share per key.
 */
export function allocateShares(lines: readonly ShareLine[], feePaise: number): Map<string, number> {
  if (!Number.isInteger(feePaise) || feePaise < 0) throw new Error('Invalid fee');
  const out = new Map<string, number>();
  const sorted = [...lines].sort((a, b) => a.key.localeCompare(b.key));
  let subtotalSum = 0;
  for (const line of sorted) {
    if (!Number.isInteger(line.subtotalPaise) || line.subtotalPaise < 0) throw new Error('Invalid subtotal');
    subtotalSum += line.subtotalPaise;
    out.set(line.key, line.subtotalPaise);
  }
  if (sorted.length === 0 || feePaise === 0) return out;
  if (subtotalSum === 0) {
    const base = Math.floor(feePaise / sorted.length);
    let left = feePaise - base * sorted.length;
    for (const line of sorted) {
      const extra = left > 0 ? 1 : 0;
      if (left > 0) left -= 1;
      out.set(line.key, base + extra);
    }
    return out;
  }
  const rema: Array<{ key: string; rem: number }> = [];
  let distributed = 0;
  for (const line of sorted) {
    const num = line.subtotalPaise * feePaise;
    const base = Math.floor(num / subtotalSum);
    distributed += base;
    out.set(line.key, line.subtotalPaise + base);
    rema.push({ key: line.key, rem: num % subtotalSum });
  }
  let left = feePaise - distributed;
  rema.sort((a, b) => b.rem - a.rem || a.key.localeCompare(b.key));
  for (let i = 0; left > 0; i = (i + 1) % rema.length) {
    const item = rema[i]!;
    out.set(item.key, (out.get(item.key) ?? 0) + 1);
    left -= 1;
  }
  return out;
}
