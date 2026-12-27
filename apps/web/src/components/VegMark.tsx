export function VegMark({ type, size = 18 }: { type: string; size?: number }) {
  const kind = type === 'veg' ? 'veg' : type === 'egg' ? 'egg' : 'nonveg';
  const label = kind === 'veg' ? 'Vegetarian' : kind === 'egg' ? 'Contains egg' : 'Non-vegetarian';
  return (
    <span className={`veg-mark ${kind}`} style={{ width: size, height: size }} role="img" aria-label={label} title={label}>
      <i />
    </span>
  );
}
