/**
 * Small status light. Orange with the word "Ready" when a room can be opened,
 * a quiet grey dot for everything else. The grey dot still has a name for
 * screen readers and on hover.
 *
 * @param {{ ready: boolean, label?: string, className?: string, live?: boolean, style?: Object }} props
 */
export default function StatusDot({ ready, label = "Not ready yet", className = "", live = false, style }) {
  return (
    <span className={`status-dot glass ${className}`} data-ready={ready || undefined} title={ready ? undefined : label} role={live ? "status" : undefined} style={style}>
      <i aria-hidden="true" />
      {ready ? "Ready" : <span className="sr-only">{label}</span>}
    </span>
  );
}
