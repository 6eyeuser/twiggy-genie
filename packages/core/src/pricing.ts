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
