import {
  BarChart,
  Bar,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import type { ActivityDay } from "./types";
export function ActivityChart({
  days,
  kind = "focus",
}: {
  days: ActivityDay[];
  kind?: "focus" | "tasks" | "habits";
}) {
  const series =
    kind === "focus"
      ? [["focusHours", "Focus hours", "var(--chart-accent)"]]
      : kind === "tasks"
        ? [
            ["planned", "Tasks planned / due", "var(--chart-track)"],
            [
              "plannedCompleted",
              "Planned / due tasks completed",
              "var(--chart-accent)",
            ],
            ["tasksCompleted", "Completed on date", "var(--chart-secondary)"],
          ]
        : [
            ["habitsScheduled", "Habits scheduled", "var(--chart-track)"],
            ["habitsCompleted", "Habits completed", "var(--chart-accent)"],
          ];
  return (
    <>
      <div className="activity-chart" aria-label={`${kind} by calendar date`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={days}
            margin={{ top: 12, right: 8, left: -20, bottom: 5 }}
          >
            <XAxis
              dataKey="date"
              tickFormatter={(v) => String(v).slice(5)}
              tick={{ fill: "var(--chart-axis)", fontSize: 10 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              allowDecimals={kind === "focus"}
              tick={{ fill: "var(--chart-axis)", fontSize: 10 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: "var(--chart-cursor)" }}
              contentStyle={{
                borderRadius: 12,
                background: "var(--surface-solid)",
                border: "1px solid var(--border)",
                color: "var(--text)",
              }}
              labelStyle={{ color: "var(--text)" }}
              itemStyle={{ color: "var(--text-secondary)" }}
            />
            <Legend
              wrapperStyle={{
                fontSize: 11,
                color: "var(--text-secondary)",
              }}
            />
            {series.map(([key, name, color]) => (
              <Bar
                key={key}
                dataKey={key}
                name={name}
                fill={color}
                radius={[5, 5, 0, 0]}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="chart-values">
        <summary>View {kind} chart values</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                {series.map(([k, n]) => (
                  <th key={k}>{n}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.date}>
                  <th>{d.date}</th>
                  {series.map(([k]) => (
                    <td key={k}>{d[k as keyof ActivityDay]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
