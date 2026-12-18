import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { HistoryPoint } from "../types";

interface Props {
  history: HistoryPoint[];
  fill?: boolean;
}

function formatTime(t: number) {
  const d = new Date(t * 1000);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function FocusChart({ history, fill }: Props) {
  const data = history.slice(-120).map((p) => ({
    ...p,
    label: formatTime(p.t),
    focus: 1 - p.alert,
  }));

  return (
    <div className={`chart-card ${fill ? "chart-fill" : ""}`}>
      <div className="chart-head">
        <h3>Focus timeline</h3>
        <span className="chart-hint">Green = focused · dips = alerts</span>
      </div>
      <ResponsiveContainer width="100%" height={fill ? "100%" : 220}>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="focusGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" stopOpacity={0.45} />
              <stop offset="100%" stopColor="#34d399" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
          <XAxis
            dataKey="label"
            tick={{ fill: "#8b949e", fontSize: 10 }}
            interval="preserveStartEnd"
            minTickGap={40}
          />
          <YAxis
            domain={[0, 1]}
            ticks={[0, 1]}
            tickFormatter={(v) => (v === 1 ? "Focus" : "Alert")}
            tick={{ fill: "#8b949e", fontSize: 11 }}
            width={48}
          />
          <Tooltip
            contentStyle={{
              background: "#161b22",
              border: "1px solid #30363d",
              borderRadius: 8,
            }}
            labelStyle={{ color: "#c9d1d9" }}
          />
          <Area
            type="stepAfter"
            dataKey="focus"
            stroke="#34d399"
            fill="url(#focusGrad)"
            strokeWidth={2}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}