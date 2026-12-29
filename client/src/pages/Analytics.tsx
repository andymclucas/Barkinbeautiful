import DashboardLayout from "@/components/DashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, ComposedChart, Line, Legend, type TooltipProps } from "recharts";
import { CHART_MARKS, chartMeasureColours, CHART_TOKENS, chartTooltipStyle, CHART_TOOLTIP_MOTION } from "@shared/chartStyle";
import { ChartStyleToggle, useChartStyle } from "@/components/ChartStyleToggle";
import { useTheme } from "@/contexts/ThemeContext";
import { NetSalesPerformance } from "@/components/NetSalesPerformance";
import { TrendingUp, Users, CreditCard, CalendarDays, Scissors, Heart, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReportRange, ReportRangePicker } from "@/components/ReportRange";
import { StaffPerformanceCard } from "@/components/StaffPerformanceCard";
import { ExpectedRevenueCard } from "@/components/ExpectedRevenueCard";
import { averagePerAppointment, revenueShare } from "@shared/staffPerformance";

export default function Analytics() {
  const { resolvedTheme } = useTheme();
  const trendColours = chartMeasureColours(resolvedTheme);
  // Revenue over a run of weeks is a trend, so it opens as a line.
  const { style: trendStyle, choose: chooseTrendStyle } = useChartStyle("analyticsTrend", "trend");
  // The period, the controls and the Brisbane day boundaries all live in
  // one place now, shared with the Reporting page so the two cannot drift
  // apart again.
  const range = useReportRange("mtd");
  const { dateFrom, dateTo, fromKey, toKey } = range;

  const { data: summary } = trpc.analytics.summary.useQuery({
    dateFrom: dateFrom.toISOString(),
    dateTo: dateTo.toISOString(),
  });

  const { data: staffProductivity } = trpc.analytics.staffProductivity.useQuery({
    dateFrom: dateFrom.toISOString(),
    dateTo: dateTo.toISOString(),
  });

  const { data: revenueStreams } = trpc.analytics.membershipAttributedRevenue.useQuery({
    dateFrom: dateFrom.toISOString(),
    dateTo: dateTo.toISOString(),
  });

  const { data: membershipBreakdown } = trpc.analytics.membershipBreakdown.useQuery({});

  const { data: groomInterval } = trpc.analytics.averageGroomInterval.useQuery({});

  const { data: timeSeries } = trpc.analyticsExt.revenueTimeSeries.useQuery({
    dateFrom: dateFrom.toISOString(),
    dateTo: dateTo.toISOString(),
  });

  const handleExportCSV = () => {
    const rows: (string | number)[][] = [
      ["Period", range.label],
      // Brisbane, not the viewer's clock: 1 Jan 00:00 Brisbane is still 31 Dec in UTC.
      ["Covering", `${dateFrom.toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane" })} to ${dateTo.toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane" })}`],
      [],
      ["Revenue Streams", ""],
      ["Appointment Revenue", `$${(revenueStreams?.appointmentRevenue ?? 0).toFixed(2)}`],
      ["  of which member-attributed", `$${(revenueStreams?.memberAttributedRevenue ?? 0).toFixed(2)}`],
      ["Membership payments received", `$${(revenueStreams?.membershipRevenueReceived ?? 0).toFixed(2)}`],
      ["Total received (appointments + memberships)", `$${(revenueStreams?.totalReceived ?? 0).toFixed(2)}`],
      ["Membership run rate (per week) — forecast, not received", `$${(revenueStreams?.membershipRunRateWeekly ?? 0).toFixed(2)}`],
      ["Avg Ticket", `$${(revenueStreams?.avgTicket ?? 0).toFixed(2)}`],
      ["Avg Weeks Between Completed Grooms", groomInterval?.averageWeeks != null ? `${groomInterval.averageWeeks} weeks` : "Not enough repeat-groom history"],
      ["Repeat Pets Included", groomInterval?.returningPetCount ?? 0],
      [],
      ["Membership Breakdown by Tier", "Count", "Weekly Revenue", "Monthly Estimate"],
      ...(membershipBreakdown?.tiers.map(t => [t.tier, t.count, `$${t.weeklyRevenue.toFixed(2)}`, `$${t.monthlyRevenue.toFixed(2)}`]) ?? []),
      ["TOTAL", "", `$${membershipBreakdown?.totalWeeklyRevenue?.toFixed(2) ?? "0.00"}`, `$${membershipBreakdown?.totalMonthlyRevenue?.toFixed(2) ?? "0.00"}`],
      [],
      ["Staff Performance", "Appointments", "Revenue", "Avg per Appt"],
      ...staffChartData.map(s => {
        const avg = averagePerAppointment(s);
        return [s.name, s.appointments, `$${s.revenue.toFixed(2)}`, avg !== null ? `$${avg.toFixed(2)}` : "—"];
      }),
    ];
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `groomigo-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Variables, not hexes: these are applied by inline style, which no
  // dark: utility can reach. See --tier-* in index.css.
  const TIER_COLOURS: Record<string, string> = {
    diamond: "var(--tier-diamond)", platinum: "var(--tier-platinum)", gold: "var(--tier-gold)",
    silver: "var(--tier-silver)", bronze: "var(--tier-bronze)",
  };
  const TIER_ICONS: Record<string, string> = {
    diamond: "💎", platinum: "🥇", gold: "🏆", silver: "🥈", bronze: "🏅",
  };

  const staffChartData = staffProductivity?.map(s => ({
    /* The chart axis and the table both want a short label; the phone
       card has room for the whole name and reads better with it. */
    name: (s.staffName ?? "Unassigned").split(" ")[0],
    fullName: s.staffName ?? "Unassigned",
    appointments: s.appointmentCount,
    revenue: parseFloat(s.revenue ?? "0"),
    colour: s.staffColour ?? "#6366f1",
  })) ?? [];

  const pieData = staffChartData.filter(s => s.appointments > 0);
  const totalRevenue = pieData.reduce((sum, s) => sum + s.revenue, 0);

  const PieTooltip = ({ active, payload }: TooltipProps<number, string>) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload as typeof pieData[0];
    const pct = totalRevenue > 0 ? ((d.revenue / totalRevenue) * 100).toFixed(1) : "0.0";
    return (
      <div className="bg-popover/60 backdrop-blur-sm text-popover-foreground border rounded-lg shadow-lg p-3 text-xs space-y-1 min-w-[160px]">
        <div className="flex items-center gap-2 font-semibold text-sm pb-1 border-b">
          <div className="h-3 w-3 rounded-full shrink-0" style={{ background: d.colour }} />
          {d.name}
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Revenue</span>
          <span className="font-medium">${d.revenue.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Appointments</span>
          <span className="font-medium">{d.appointments}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Share</span>
          <span className="font-medium">{pct}%</span>
        </div>
        {d.appointments > 0 && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Avg per appt</span>
            <span className="font-medium">${(d.revenue / d.appointments).toFixed(0)}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold font-display">Analytics</h1>
            {/* Name the actual dates. A figure labelled only "This Month"
                was read as October and was in fact a rolling 30 days back
                into September. */}
            <p className="text-sm text-muted-foreground">{range.dates}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleExportCSV} className="gap-1.5 text-xs">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        </div>

        <ReportRangePicker range={range} />

        {/* KPI row */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            { label: "Revenue received", value: `$${(revenueStreams?.totalReceived ?? revenueStreams?.appointmentRevenue ?? summary?.revenue ?? 0).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, icon: TrendingUp, colour: "text-emerald-600 dark:text-emerald-400" , detail: [
              revenueStreams?.membershipRevenueReceived ? `incl. $${revenueStreams.membershipRevenueReceived.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} membership` : "memberships still billed outside Groomigo",
              summary?.appointmentsMissingPrice ? `${summary.appointmentsMissingPrice} appt${summary.appointmentsMissingPrice === 1 ? "" : "s"} with no price — not counted` : null,
            ].filter(Boolean).join(" · ") },
            { label: "Appointments", value: String(summary?.appointments ?? 0), icon: CalendarDays, colour: "text-blue-600 dark:text-blue-400" },
            { label: "Active Clients", value: String(summary?.activeClients ?? 0), icon: Users, colour: "text-violet-600 dark:text-violet-400" },
            { label: "Active Memberships", value: String(summary?.activeMemberships ?? 0), icon: CreditCard, colour: "text-amber-600 dark:text-amber-400" },
            { label: "Avg Groom Cycle", value: groomInterval?.averageWeeks != null ? `${groomInterval.averageWeeks} wks` : "—", detail: groomInterval?.returningPetCount ? `${groomInterval.returningPetCount} repeat pets` : "completed visits only", icon: Scissors, colour: "text-red-600 dark:text-red-400" },
          ].map(kpi => (
            <Card key={kpi.label}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{kpi.label}</p>
                  <kpi.icon className={`h-4 w-4 ${kpi.colour}`} />
                </div>
                {/* Two cards to a row on a phone gives each about 130px, and
                    "$43,544.50" needs 177 at text-3xl — so the figure was cut
                    off mid-number. It steps up with the viewport instead. */}
                <p className={`text-xl sm:text-2xl lg:text-3xl font-bold font-display tabular-nums break-all ${kpi.colour}`}>{kpi.value}</p>
                {kpi.detail && <p className="mt-1 text-xs text-muted-foreground">{kpi.detail}</p>}
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Fix desk 0200: what the period should bring in, against the
            salon's weekly target. A forecast, kept apart from the received
            figure above and never added to it. */}
        <ExpectedRevenueCard fromKey={fromKey} toKey={toKey} />

        {/*
          * Andy, 05/11/2026: "Set out the analytics and reporting sections
          * into different tab groups at the top of the page so it's not one
          * long scroll for all features."
          *
          * The range picker and the KPI row stay above the tabs: they are
          * the summary every tab below is a different cut of, and hiding
          * them behind one would mean choosing a tab to see the headline.
          *
          * Memberships has a tab of its own rather than sitting under
          * revenue. The weekly fee is a different kind of money from a
          * groom — a membership groom carries no price at all — and
          * reading the two as one column is how that gets double-counted.
          */}
        <Tabs defaultValue="revenue">
          <TabsList className="tabs-scroll">
            <TabsTrigger value="revenue">Revenue</TabsTrigger>
            <TabsTrigger value="memberships">Memberships</TabsTrigger>
            <TabsTrigger value="groomers">Groomers</TabsTrigger>
          </TabsList>

        <TabsContent value="revenue" className="mt-4 space-y-6">
        {/* Revenue Streams */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Appointment Revenue */}
          <Card className="border-blue-200/50 dark:border-blue-900/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Appointment Revenue</p>
                <Scissors className="h-4 w-4 text-blue-500" />
              </div>
              <p className="text-3xl font-bold text-blue-600 dark:text-blue-400">
                ${(revenueStreams?.appointmentRevenue ?? 0).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {revenueStreams?.completedAppts ?? 0} completed appts
                {(revenueStreams?.memberAttributedRevenue ?? 0) > 0 && ` · $${(revenueStreams?.memberAttributedRevenue ?? 0).toLocaleString("en-AU", { maximumFractionDigits: 0 })} from members`}
              </p>
            </CardContent>
          </Card>

          {/* Membership Revenue */}
          <Card className="border-amber-200/50 dark:border-amber-900/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Membership Run Rate</p>
                <Heart className="h-4 w-4 text-amber-500" />
              </div>
              <p className="text-3xl font-bold text-amber-600 dark:text-amber-400">
                ${(revenueStreams?.membershipRunRateWeekly ?? 0).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<span className="text-base font-medium text-muted-foreground">/wk</span>
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {summary?.activeMemberships ?? 0} active members
                {(membershipBreakdown?.totalWeeklyRevenue ?? 0) > 0 && ` · $${membershipBreakdown?.totalWeeklyRevenue?.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/wk`}
              </p>
            </CardContent>
          </Card>

          {/* Combined + Avg Ticket */}
          <Card className="border-emerald-200/50 dark:border-emerald-900/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Avg Ticket</p>
                <TrendingUp className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                ${(revenueStreams?.avgTicket ?? 0).toLocaleString("en-AU", { minimumFractionDigits: 2 })}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {(revenueStreams?.completedAppts ?? 0)} completed · {(revenueStreams?.membershipAppts ?? 0)} by members
              </p>
            </CardContent>
          </Card>
        </div>
        {/* Net sales against a comparison period — the headline revenue
            question, so it sits above the breakdown trends below. */}
        <NetSalesPerformance dateFrom={dateFrom} dateTo={dateTo} />
        {/* Revenue Trend Chart */}
        {timeSeries && timeSeries.length > 0 && (
          <Card>
            <CardHeader className="pb-2 pt-4 px-4">
              {/* The form picker sits with the title because this card has
                  no other filters — everything that changes what the chart
                  shows stays in one row. */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm font-semibold">Revenue Trends — Appointment vs Membership</CardTitle>
                <ChartStyleToggle style={trendStyle} onChange={chooseTrendStyle} label="Revenue trend chart style" />
              </div>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <ResponsiveContainer width="100%" height={260}>
                <ComposedChart
                  data={timeSeries}
                  margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
                  barGap={CHART_MARKS.barGap}
                  barCategoryGap={CHART_MARKS.barCategoryGap}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_TOKENS.grid} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 10 }} tickFormatter={(v: number) => `$${v}`} />
                  <Tooltip {...CHART_TOOLTIP_MOTION} contentStyle={chartTooltipStyle()} cursor={{ fill: CHART_TOKENS.cursorFill, fillOpacity: 0.4 }} formatter={(v: number, name: string) => [`$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, name === "apptRevenue" ? "Appointment Revenue" : "Membership Revenue"]} />
                  <Legend formatter={(v: string) => v === "apptRevenue" ? "Appointment Revenue" : "Membership Revenue"} />
                  {/* Separate conditionals rather than a fragment: recharts
                      inspects its children to find the axes, and a fragment
                      hides them from it. */}
                  {trendStyle === "line" && (
                    <Line type="monotone" dataKey="apptRevenue" stroke={trendColours.primary} strokeWidth={CHART_MARKS.lineWidth} dot={false} activeDot={{ r: CHART_MARKS.activeDotRadius }} name="apptRevenue" isAnimationActive={false} />
                  )}
                  {trendStyle === "line" && (
                    <Line type="monotone" dataKey="memberRevenue" stroke={trendColours.secondary} strokeWidth={CHART_MARKS.lineWidth} dot={false} activeDot={{ r: CHART_MARKS.activeDotRadius }} name="memberRevenue" isAnimationActive={false} />
                  )}
                  {trendStyle === "bar" && (
                    <Bar dataKey="apptRevenue" fill={trendColours.primary} radius={CHART_MARKS.barRadius} name="apptRevenue" isAnimationActive={false} />
                  )}
                  {trendStyle === "bar" && (
                    <Bar dataKey="memberRevenue" fill={trendColours.secondary} radius={CHART_MARKS.barRadius} name="memberRevenue" isAnimationActive={false} />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
        </TabsContent>

        <TabsContent value="memberships" className="mt-4 space-y-6">
        {/* Membership Revenue Breakdown by Tier */}
        {membershipBreakdown && membershipBreakdown.tiers.length > 0 && (
          <Card>
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="text-sm font-semibold">Active Membership Revenue by Tier</CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
                {membershipBreakdown.tiers.map(t => (
                  <div key={t.tier} className="bg-muted/40 rounded-xl p-3">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-lg">{TIER_ICONS[t.tier] ?? "🏷️"}</span>
                      <span className="font-semibold capitalize">{t.tier}</span>
                      <span className="ml-auto text-xs text-muted-foreground">{t.count} members</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Weekly</span>
                      <span className="font-semibold" style={{ color: TIER_COLOURS[t.tier] }}>${t.weeklyRevenue.toLocaleString("en-AU", { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Monthly est.</span>
                      <span className="font-medium">${t.monthlyRevenue.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="border-t pt-3 flex flex-wrap gap-6">
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Total Weekly</p>
                  <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400">${membershipBreakdown.totalWeeklyRevenue.toLocaleString("en-AU", { minimumFractionDigits: 2 })}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Monthly Estimate</p>
                  <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400">${membershipBreakdown.totalMonthlyRevenue.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Annual Estimate</p>
                  <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400">${(membershipBreakdown.totalWeeklyRevenue * 52).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
        </TabsContent>

        <TabsContent value="groomers" className="mt-4 space-y-6">
        {/* Staff productivity charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="text-sm font-semibold">Appointments by Groomer</CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              {staffChartData.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">No data for this period.</div>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={staffChartData} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_TOKENS.grid} />
                    {/* interval 0 keeps every groomer's name: recharts was
                        dropping six of ten on a phone, so most bars had
                        nothing under them. Angled, because ten upright names
                        do not fit in 309px at any readable size. */}
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10 }}
                      interval={0}
                      angle={-40}
                      textAnchor="end"
                      height={58}
                      tickMargin={4}
                    />
                    <YAxis tick={{ fontSize: 11 }} width={34} />
                    <Tooltip {...CHART_TOOLTIP_MOTION} contentStyle={chartTooltipStyle()} cursor={{ fill: CHART_TOKENS.cursorFill, fillOpacity: 0.4 }} formatter={(v) => [v, "Appointments"]} />
                    <Bar dataKey="appointments" radius={[4, 4, 0, 0]}>
                      {staffChartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.colour} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="text-sm font-semibold">Revenue by Groomer</CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              {pieData.length === 0 ? (
                <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">No data for this period.</div>
              ) : (
                <div className="flex items-center gap-6">
                  <ResponsiveContainer width="50%" height={200}>
                    <PieChart>
                      <Pie data={pieData} dataKey="revenue" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={false}>
                        {pieData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.colour} />
                        ))}
                      </Pie>
                      <Tooltip {...CHART_TOOLTIP_MOTION} content={<PieTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="flex-1 space-y-2">
                    {pieData.map((s, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5">
                          <div className="h-2.5 w-2.5 rounded-full" style={{ background: s.colour }} />
                          <span>{s.name}</span>
                        </div>
                        <span className="font-medium">${s.revenue.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
        {/* Staff productivity table */}
        <Card>
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-sm font-semibold">Staff Performance — Combined Revenue Contribution</CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            {/* Cards on a phone, the table from sm up.
                Five columns of figures do not fit 375px. Padding and
                nowrap stopped them running into each other ("45$3,783.00"
                with no gap), and the scroller below stopped the PAGE
                sliding sideways — but that left Revenue, the column this
                table is named after, off the edge until you swiped. */}
            <div className="divide-y sm:hidden">
              {staffChartData.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">No data for this period.</p>
              )}
              {staffChartData.map((s, idx) => (
                <StaffPerformanceCard
                  key={idx}
                  staff={{ name: s.fullName, appointments: s.appointments, revenue: s.revenue, colour: s.colour }}
                  totalRevenue={totalRevenue}
                />
              ))}
            </div>

            {/* The scroller stays: it costs nothing and a long enough name
                can still push the table past a narrow tablet. */}
            <div className="-mx-4 hidden overflow-x-auto px-4 sm:block">
            <table className="w-full min-w-[30rem] text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 pr-3 font-medium text-muted-foreground whitespace-nowrap">Groomer</th>
                  <th className="text-right py-2 pl-3 font-medium text-muted-foreground whitespace-nowrap">Appointments</th>
                  <th className="text-right py-2 pl-3 font-medium text-muted-foreground whitespace-nowrap">Revenue</th>
                  <th className="text-right py-2 pl-3 font-medium text-muted-foreground whitespace-nowrap">Avg per Appt</th>
                  <th className="text-right py-2 pl-3 font-medium text-muted-foreground whitespace-nowrap">Share</th>
                </tr>
              </thead>
              <tbody>
                {staffChartData.length === 0 && (
                  <tr><td colSpan={5} className="text-center py-8 text-muted-foreground">No data for this period.</td></tr>
                )}
                {staffChartData.map((s, idx) => (
                  <tr key={idx} className="border-b last:border-0">
                    <td className="py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-3 w-3 rounded-full" style={{ background: s.colour }} />
                        {s.name}
                      </div>
                    </td>
                    <td className="py-2.5 pl-3 text-right font-medium tabular-nums whitespace-nowrap">{s.appointments}</td>
                    <td className="py-2.5 pl-3 text-right font-medium tabular-nums whitespace-nowrap">${s.revenue.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="py-2.5 pl-3 text-right text-muted-foreground tabular-nums whitespace-nowrap">
                      {(avg => avg !== null ? `$${avg.toFixed(0)}` : "—")(averagePerAppointment(s))}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-muted-foreground tabular-nums whitespace-nowrap">
                      {(pct => pct !== null ? `${pct.toFixed(1)}%` : "—")(revenueShare(s, totalRevenue))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </CardContent>
        </Card>
        </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}
