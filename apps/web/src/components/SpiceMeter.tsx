export function SpiceMeter({ level, showLabel = false }: { level: number; showLabel?: boolean }) {
  const n = Math.max(0, Math.min(5, Math.round(level)));
  return (
    <span className="spice-meter" role="img" aria-label={`Spice level ${n} of 5`} title={`Spice level ${n} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`chilli ${i <= n ? 'on' : ''}`} />
      ))}
      {showLabel && <span style={{ marginLeft: 4, fontSize: 12, fontWeight: 700 }}>{n}/5</span>}
    </span>
  );
}
