// Floating label over a chart, positioned within its relative parent
const HALF_WIDTH = 96;

const ChartTip: React.FC<{
  x: number;
  y: number;
  // Parent's width, to keep the label on screen at the edges
  width: number;
  children: React.ReactNode;
}> = ({ x, y, width, children }) => (
  <div
    role="status"
    className="pointer-events-none absolute z-20 w-max max-w-48 -translate-x-1/2 -translate-y-full rounded-md bg-primary px-3 py-1.5 text-center text-xs text-primary-foreground"
    style={{
      left: Math.max(HALF_WIDTH, Math.min(width - HALF_WIDTH, x)),
      top: y - 6,
    }}
  >
    {children}
  </div>
);

export default ChartTip;
