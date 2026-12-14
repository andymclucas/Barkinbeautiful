import DashboardLayout from "@/components/DashboardLayout";
import { SalonSetup } from "@/components/SalonSetup";
import { SalonSmsNumber } from "@/components/SalonSmsNumber";
import { StaffNotificationSetting } from "@/components/StaffNotificationSetting";
import { SmsUsageCard } from "@/components/SmsUsageCard";
import { StripeConnectCard } from "@/components/StripeConnectCard";
import { ClientMessagingCard } from "@/components/ClientMessagingCard";
import { SalonBillingCard } from "@/components/SalonBillingCard";
import { RebookReminderCard } from "@/components/RebookReminderCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Building2, Shield, Link, Palette, CreditCard, ExternalLink, ShieldCheck, Clock3, RotateCcw, Star, Receipt } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { applyBrandTheme, readLogoColours, readLogoColoursFromUrl } from "@/lib/brandTheme";
import { brandThemeChoice, GROOMIGO_BRAND, readableOn, type BrandThemeChoice } from "@shared/brandPalette";
import { deriveAccent, deriveSidebar } from "@shared/brandPalette";
import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { DEFAULT_SETTINGS_TAB, requestedSettingsTab } from "@shared/settingsTab";
import { BreedInput } from "@/components/BreedInput";

export default function Settings() {
  const utils = trpc.useUtils();
  /*
   * The tab comes from the address when it names one — ?tab=billing from
   * the trial banner, ?billing=started from Stripe's return — and is
   * otherwise whatever was last clicked. Read on first render, before the
   * subscription card tidies ?billing= out of the address, and again
   * whenever the address changes, because the banner's button is on this
   * page too and following it does not remount anything.
   */
  const search = useSearch();
  const [tab, setTab] = useState<string>(
    () => requestedSettingsTab(typeof window === "undefined" ? "" : window.location.search) ?? DEFAULT_SETTINGS_TAB,
  );
  useEffect(() => {
    const asked = requestedSettingsTab(search);
    if (asked) setTab(asked);
  }, [search]);
  const { data: tenant } = trpc.settings.getTenantInfo.useQuery({});
  const { data: stripeBilling, isLoading: stripeBillingLoading } = trpc.stripeBilling.getStatus.useQuery({});
  const { data: timingReviewSettings, isLoading: timingReviewSettingsLoading } = trpc.workflowReview.getThresholds.useQuery({});
  const [brand, setBrand] = useState({ primary: "#d61572", accent: "#f9d4e7", sidebar: "#2b1830", font: "Inter", logoUrl: "" });
  // Groomigo's teal, or the salon's own colours. Saved with the branding.
  const [themeChoice, setThemeChoice] = useState<BrandThemeChoice>("groomigo");
  // Where a happy client is sent from the grooming card. Separate state from
  // `brand` because it is saved on its own — a salon pasting a review link
  // should not have to press "Save branding".
  const [publicReviewUrl, setPublicReviewUrl] = useState("");
  /* What goes in the invoice footer. Until 30/10/2026 the ABN and the
     street address existed only inside the service-agreement seed text,
     hardcoded, while the saved address read "Brisbane, QLD, Australia". */
  const [business, setBusiness] = useState({ abn: "", address: "", phone: "", email: "" });
  const [timingScope, setTimingScope] = useState<"default" | "size" | "breed">("default");
  const [timingSize, setTimingSize] = useState("small");
  const [timingBreed, setTimingBreed] = useState("");
  const [timingMinutes, setTimingMinutes] = useState({ wait: "90", bath: "90", dry: "75", groom: "150", total: "240" });
  useEffect(() => {
    if (tenant) setBrand({ primary: tenant.brandPrimary ?? "#d61572", accent: tenant.brandAccent ?? "#f9d4e7", sidebar: tenant.brandSidebar ?? "#2b1830", font: tenant.brandFont ?? "Inter", logoUrl: tenant.logoUrl ?? "" });
    if (tenant) setThemeChoice(brandThemeChoice((tenant as { brandTheme?: string | null }).brandTheme));
    if (tenant) setPublicReviewUrl((tenant as { publicReviewUrl?: string | null }).publicReviewUrl ?? "");
    if (tenant) setBusiness({
      abn: (tenant as { abn?: string | null }).abn ?? "",
      address: tenant.address ?? "",
      phone: tenant.phone ?? "",
      email: tenant.email ?? "",
    });
  }, [tenant]);
  useEffect(() => {
    const scopeKey = timingScope === "default" ? "default" : timingScope === "size" ? `size:${timingSize}` : `breed:${timingBreed.trim().toLocaleLowerCase("en-AU").replace(/\s+/g, " ")}`;
    const saved = timingReviewSettings?.rules.find((rule) => rule.scopeKey === scopeKey);
    const fallback = timingReviewSettings?.defaults ?? { waitMinutes: 90, bathMinutes: 90, dryMinutes: 75, groomMinutes: 150, totalMinutes: 240 };
    const values = saved ?? fallback;
    setTimingMinutes({ wait: String(values.waitMinutes ?? fallback.waitMinutes), bath: String(values.bathMinutes), dry: String(values.dryMinutes), groom: String(values.groomMinutes), total: String(values.totalMinutes) });
  }, [timingReviewSettings, timingScope, timingSize, timingBreed]);
  // Anything a salon edits is a preview of its OWN brand, so touching a
  // colour, the font or the logo moves the switch to "My brand".
  const applyBrand = (next: typeof brand) => { setThemeChoice("brand"); applyBrandTheme(next); };
  const chooseTheme = (choice: BrandThemeChoice) => {
    setThemeChoice(choice);
    applyBrandTheme(choice === "brand" ? brand : { ...GROOMIGO_BRAND, font: brand.font });
    document.documentElement.dataset.brandTheme = choice;
  };

  /**
   * Take the salon's colours from the logo they just uploaded.
   *
   * This is the whole feature as a salon experiences it: upload a
   * logo, and the app is theirs. The pickers below stay — a derived
   * palette is a good start, not a ruling — but nobody has to use them.
   *
   * The colours are read from the file in the browser BEFORE it is
   * uploaded, so a salon still sees their palette if the upload fails,
   * and nothing has to be downloaded again to work it out. A logo with
   * no colour in it (black type on transparent) leaves the existing
   * colours alone rather than tinting everything with whichever grey
   * came out on top.
   */
  const handleLogoUpload = async (file: File) => {
    const colours = await readLogoColours(file);
    let next = brand;
    if (colours.length > 0) {
      const primary = colours[0];
      next = { ...brand, primary, accent: deriveAccent(primary), sidebar: deriveSidebar(primary) };
      setBrand(next);
      applyBrand(next);
    }

    try {
      const res = await fetch("/api/upload/salon-logo", {
        method: "POST", headers: { "Content-Type": file.type }, body: file,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      next = { ...next, logoUrl: data.url };
      setBrand(next);
      toast.success(colours.length > 0
        ? "Logo uploaded and colours taken from it. Save branding to keep them."
        : "Logo uploaded. No colour found in it, so the palette is unchanged.");
    } catch {
      toast.error(colours.length > 0
        ? "Colours read from the logo, but the upload failed — try the upload again."
        : "Logo upload failed");
    }
  };
  /**
   * Take the colours from the logo that is already on file.
   *
   * Without this the derivation only ever runs at the moment of
   * upload, so a salon that uploaded a logo before this existed would
   * have to upload it again to get at its colours.
   */
  const takeColoursFromCurrentLogo = async () => {
    if (!brand.logoUrl) return;
    const colours = await readLogoColoursFromUrl(brand.logoUrl);
    if (colours.length === 0) {
      toast.error("No colour could be read from that logo — pick the colours by hand below.");
      return;
    }
    const primary = colours[0];
    const next = { ...brand, primary, accent: deriveAccent(primary), sidebar: deriveSidebar(primary) };
    setBrand(next);
    applyBrand(next);
    toast.success(`Colours taken from your logo. Save branding to keep them.`);
  };

  const updateBrand = trpc.settings.updateTenantInfo.useMutation({
    onSuccess: () => { utils.settings.getTenantInfo.invalidate({}); toast.success("Salon branding saved"); },
    onError: () => toast.error("Could not save salon branding"),
  });
  const saveTimingThreshold = trpc.workflowReview.upsertThreshold.useMutation({
    onSuccess: () => { utils.workflowReview.getThresholds.invalidate({}); toast.success("Timing review threshold saved"); },
    onError: (error) => toast.error(error.message),
  });
  const resetTimingThreshold = trpc.workflowReview.removeThreshold.useMutation({
    onSuccess: () => { utils.workflowReview.getThresholds.invalidate({}); toast.success("Timing review threshold reset to its fallback"); },
    onError: (error) => toast.error(error.message),
  });
  const timingScopeLabel = timingScope === "default" ? "Salon default" : timingScope === "size" ? timingReviewSettings?.sizePresets.find((preset) => preset.id === timingSize)?.label ?? "Size preset" : timingBreed.trim() || "Breed override";
  const canSaveTiming = timingScope !== "breed" || timingBreed.trim().length > 0;
  const saveTiming = () => saveTimingThreshold.mutate({
    scope: timingScope,
    petSize: timingScope === "size" ? timingSize as any : undefined,
    breedName: timingScope === "breed" ? timingBreed.trim() : undefined,
    waitMinutes: Math.max(1, Number(timingMinutes.wait) || 1),
    bathMinutes: Math.max(1, Number(timingMinutes.bath) || 1),
    dryMinutes: Math.max(1, Number(timingMinutes.dry) || 1),
    groomMinutes: Math.max(1, Number(timingMinutes.groom) || 1),
    totalMinutes: Math.max(1, Number(timingMinutes.total) || 1),
  });
  return (
    <DashboardLayout>
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold font-display">Settings</h1>
          <p className="text-sm text-muted-foreground">Manage your salon configuration and integrations</p>
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          {/* Tabs are an inline-flex row: on a phone they ran past the
              right edge and took the page with them. Scroll instead. */}
          <TabsList className="max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="salon">Salon</TabsTrigger>
            <TabsTrigger value="billing">Billing</TabsTrigger>
            <TabsTrigger value="branding">Branding</TabsTrigger>
            <TabsTrigger value="timing">Timing reviews</TabsTrigger>
            <TabsTrigger value="notifications">Notifications</TabsTrigger>
            <TabsTrigger value="integrations">Integrations</TabsTrigger>
            <TabsTrigger value="security">Security</TabsTrigger>
          </TabsList>

          <TabsContent value="salon" className="mt-4 space-y-4">
            <Card>
              <CardHeader className="pb-2 pt-4 px-4">
                <CardTitle className="text-base flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-primary" /> Salon Details
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2 space-y-1.5"><Label>Business Name</Label><Input defaultValue="Barkin Beautiful Grooming Studio" /></div>
                  <div className="space-y-1.5"><Label>Phone</Label><Input defaultValue="07 3823 4567" /></div>
                  <div className="space-y-1.5"><Label>Email</Label><Input defaultValue="info@barkinbeautiful.com.au" /></div>
                  <div className="sm:col-span-2 space-y-1.5"><Label>Address</Label><Input defaultValue="Brisbane, QLD" /></div>
                  <div className="space-y-1.5"><Label>Currency</Label><Input defaultValue="AUD" /></div>
                </div>
                <Button onClick={() => toast.success("Settings saved")}>Save Changes</Button>
              </CardContent>
            </Card>

            {/* Renders nothing for anyone but the salon owner — the server
                decides, and the card simply does not appear. */}
            <SalonSmsNumber />

            {/* Setting up ANOTHER salon. The Pet Pad opens 23/11/2026 and
                is the first; it sits under Salon because that is where
                somebody goes to configure a business. Admin only, and it
                renders nothing for anybody else. */}
            <SalonSetup />
          </TabsContent>

          {/* The salon's own bill for using Groomigo. Its own tab rather
              than sharing Integrations with Payouts: that tab is mostly
              "coming soon" placeholders, and an owner's actual invoice
              does not belong beside them. The card says in words that
              this is the opposite direction of money from Payouts,
              because the two get confused constantly. */}
          <TabsContent value="billing" className="mt-4 space-y-4">
            <SalonBillingCard />
          </TabsContent>

          <TabsContent value="branding" className="mt-4">
            <Card className="overflow-hidden">
              <CardHeader className="pb-2 pt-4 px-4">
                <CardTitle className="text-base flex items-center gap-2"><Palette className="h-5 w-5 text-primary" /> Theme</CardTitle>
                <p className="text-sm text-muted-foreground">Every salon starts on Groomigo's teal and white. Switch to your brand to have your own colours take over, read from your logo or picked below.</p>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-4">
                <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-2 sm:max-w-md">
                  {([
                    { value: "groomigo", label: "Groomigo", hint: "Teal and white", swatch: GROOMIGO_BRAND.primary },
                    { value: "brand", label: "My brand", hint: "Your own colours", swatch: brand.primary },
                  ] as const).map(option => (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={themeChoice === option.value}
                      onClick={() => chooseTheme(option.value)}
                      className={`flex min-h-14 items-center gap-3 rounded-[var(--radius)] border px-3 text-left transition-colors ${themeChoice === option.value ? "border-primary bg-primary/8 ring-1 ring-primary" : "border-border bg-card hover:bg-muted"}`}
                    >
                      <span className="h-6 w-6 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: option.swatch }} />
                      <span className="flex flex-col leading-tight"><span className="text-sm font-semibold">{option.label}</span><span className="text-xs text-muted-foreground">{option.hint}</span></span>
                    </button>
                  ))}
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  {([
                    { key: "primary", label: "Primary colour", hint: "Buttons and key actions" },
                    { key: "accent", label: "Accent colour", hint: "Surfaces and highlights" },
                    { key: "sidebar", label: "Sidebar colour", hint: "Navigation foundation" },
                  ] as const).map(({ key, label, hint }) => (
                    <div key={key} className="rounded-xl border bg-card/75 p-3 space-y-2 brand-lift">
                      <Label>{label}</Label>
                      <div className="flex items-center gap-2"><input aria-label={label} type="color" value={brand[key]} onChange={e => { const next = { ...brand, [key]: e.target.value }; setBrand(next); applyBrand(next); }} className="h-9 w-11 rounded border cursor-pointer" /><Input value={brand[key]} onChange={e => { const next = { ...brand, [key]: e.target.value }; setBrand(next); if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) applyBrand(next); }} /></div>
                      <p className="text-xs text-muted-foreground">{hint}</p>
                    </div>
                  ))}
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border bg-card/75 p-3 space-y-2 brand-lift"><Label>Platform font</Label><select value={brand.font} onChange={e => { const next = { ...brand, font: e.target.value }; setBrand(next); applyBrand(next); }} className="h-10 w-full rounded-md border bg-background px-3 text-sm"><option>Inter</option><option>DM Sans</option><option>Plus Jakarta Sans</option><option>Manrope</option><option>Nunito Sans</option></select></div>
                  <div className="rounded-xl border bg-card/75 p-3 space-y-2 brand-lift"><Label>Custom salon logo</Label><Input type="file" accept="image/*" onChange={e => { const file = e.target.files?.[0]; if (file) void handleLogoUpload(file); }} /><p className="text-xs text-muted-foreground">PNG, JPG or WebP, max 5 MB. The colours below are taken from it automatically — change any of them if you'd rather.</p>{brand.logoUrl ? <Button type="button" variant="outline" size="sm" onClick={() => void takeColoursFromCurrentLogo()}>Use my logo's colours</Button> : null}</div>
                </div>
                <div className="rounded-xl bg-[var(--brand-sidebar)] p-4 text-white flex items-center justify-between gap-4">
                  <div><p className="font-semibold">Live brand preview</p><p className="text-sm text-white/70">Navigation and shared dashboard surfaces update immediately.</p></div>
                  <span className="rounded-[var(--radius-control)] px-4 py-2 font-semibold" style={{ background: themeChoice === "brand" ? brand.primary : GROOMIGO_BRAND.primary, color: readableOn(themeChoice === "brand" ? brand.primary : GROOMIGO_BRAND.primary) }}>Save the look</span>
                </div>
                <Button disabled={updateBrand.isPending} onClick={() => updateBrand.mutate({ brandPrimary: brand.primary, brandAccent: brand.accent, brandSidebar: brand.sidebar, brandFont: brand.font as any, logoUrl: brand.logoUrl || undefined, brandTheme: themeChoice })}>{updateBrand.isPending ? "Saving…" : "Save branding"}</Button>
              </CardContent>
            </Card>

            <Card className="mt-4">
              <CardHeader className="pb-2 pt-4 px-4">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Receipt className="h-5 w-5 text-sky-600" /> Business details
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  Printed in the footer of every invoice you email. An Australian tax invoice
                  over $82.50 has to show an ABN.
                </p>
              </CardHeader>
              <CardContent className="space-y-3 px-4 pb-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="salon-abn">ABN</Label>
                    <Input
                      id="salon-abn"
                      placeholder="50 517 623 260"
                      value={business.abn}
                      onChange={(e) => setBusiness((b) => ({ ...b, abn: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="salon-phone">Phone</Label>
                    <Input
                      id="salon-phone"
                      inputMode="tel"
                      placeholder="07 3823 4567"
                      value={business.phone}
                      onChange={(e) => setBusiness((b) => ({ ...b, phone: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="salon-address">Street address</Label>
                  <Input
                    id="salon-address"
                    placeholder="Shop 2/11 Dan Street, Capalaba QLD 4157"
                    value={business.address}
                    onChange={(e) => setBusiness((b) => ({ ...b, address: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="salon-email">Email clients reply to</Label>
                  <Input
                    id="salon-email"
                    type="email"
                    inputMode="email"
                    placeholder="info@barkinbeautiful.com.au"
                    value={business.email}
                    onChange={(e) => setBusiness((b) => ({ ...b, email: e.target.value }))}
                  />
                  <p className="text-xs text-muted-foreground">
                    Invoices send from the salon&rsquo;s verified address, but a client pressing
                    reply reaches this one.
                  </p>
                </div>
                <Button
                  disabled={updateBrand.isPending}
                  onClick={() => updateBrand.mutate({
                    abn: business.abn.trim(),
                    address: business.address.trim(),
                    phone: business.phone.trim(),
                    email: business.email.trim(),
                  })}
                >
                  {updateBrand.isPending ? "Saving…" : "Save business details"}
                </Button>
              </CardContent>
            </Card>

            <Card className="mt-4">
              <CardHeader className="pb-2 pt-4 px-4">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Star className="h-5 w-5 text-amber-500" /> Public review link
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  Every grooming card asks the client how the groom went. Four and five stars are
                  offered this link; one to three stays with you, so you hear it before it is public.
                </p>
              </CardHeader>
              <CardContent className="space-y-3 px-4 pb-4">
                <div className="space-y-1.5">
                  <Label htmlFor="public-review-url">Review page address</Label>
                  <Input
                    id="public-review-url"
                    type="url"
                    inputMode="url"
                    placeholder="https://g.page/r/…/review"
                    value={publicReviewUrl}
                    onChange={(event) => setPublicReviewUrl(event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Your Google Business review link. In Google Business Profile, choose{" "}
                    <strong>Ask for reviews</strong> and copy the short link it gives you. Leave it
                    empty and happy clients simply get a thank-you — never a broken link.
                  </p>
                </div>
                <Button
                  disabled={updateBrand.isPending}
                  onClick={() => updateBrand.mutate({ publicReviewUrl: publicReviewUrl.trim() })}
                >
                  {updateBrand.isPending ? "Saving…" : "Save review link"}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="timing" className="mt-4">
            <Card className="border-amber-200 dark:border-amber-900/50 bg-gradient-to-br from-amber-50 dark:from-amber-950/40 via-white to-white">
              <CardHeader className="pb-2 pt-4 px-4"><CardTitle className="text-base flex items-center gap-2"><Clock3 className="h-5 w-5 text-amber-700 dark:text-amber-300" /> Workflow timing review triggers</CardTitle><p className="text-sm text-muted-foreground">Set the active-stage minutes that prompt an administrator review. Breed overrides take priority, then pet-size presets, then the salon default. Waiting periods and cancelled or no-show bookings are excluded.</p></CardHeader>
              <CardContent className="px-4 pb-4 space-y-4">
                <div className="grid gap-3 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-card/80 p-3 sm:grid-cols-[170px_1fr]">
                  <div className="space-y-1.5"><Label>Configure</Label><select value={timingScope} onChange={(event) => setTimingScope(event.target.value as typeof timingScope)} className="h-10 w-full rounded-md border bg-background px-3 text-sm"><option value="default">Salon default</option><option value="size">Pet-size preset</option><option value="breed">Breed override</option></select></div>
                  {timingScope === "size" && <div className="space-y-1.5"><Label>Pet size</Label><select value={timingSize} onChange={(event) => setTimingSize(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm">{timingReviewSettings?.sizePresets.map((preset) => <option key={preset.id} value={preset.id}>{preset.label} · {preset.minKg}–{preset.maxKg} kg</option>)}</select></div>}
                  {timingScope === "breed" && <div className="space-y-1.5"><Label>Breed</Label><BreedInput value={timingBreed} onChange={setTimingBreed} placeholder="e.g. Standard Poodle" /></div>}
                  {timingScope === "default" && <div className="self-end rounded-lg bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">Applies when no matching size preset or breed override exists.</div>}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{([
                  { key: "wait", label: "Wait for bath", hint: "drop-off to bath start" }, { key: "bath", label: "Bath", hint: "active bath" }, { key: "dry", label: "Dry", hint: "active dry" }, { key: "groom", label: "Groom", hint: "active groom" }, { key: "total", label: "Total", hint: "check-in to complete" },
                ] as const).map((metric) => <div key={metric.key} className="rounded-lg border bg-card p-3"><Label htmlFor={`timing-${metric.key}`} className="text-sm">{metric.label}</Label><div className="mt-1.5 flex items-center gap-1"><Input id={`timing-${metric.key}`} type="number" min="1" max="1440" value={timingMinutes[metric.key]} onChange={(event) => setTimingMinutes((current) => ({ ...current, [metric.key]: event.target.value }))} /><span className="text-xs text-muted-foreground">min</span></div><p className="mt-1 text-[11px] text-muted-foreground">{metric.hint}</p></div>)}</div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/60 p-3"><p className="text-sm text-amber-950 dark:text-amber-100"><span className="font-semibold">Editing:</span> {timingScopeLabel}</p><div className="flex gap-2"><Button variant="outline" size="sm" className="gap-1 border-amber-300 dark:border-amber-800 bg-card text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/50" onClick={() => resetTimingThreshold.mutate({ scope: timingScope, petSize: timingScope === "size" ? timingSize as any : undefined, breedName: timingScope === "breed" ? timingBreed.trim() : undefined })} disabled={resetTimingThreshold.isPending || !canSaveTiming}><RotateCcw className="h-3.5 w-3.5" /> Reset</Button><Button size="sm" onClick={saveTiming} disabled={!canSaveTiming || saveTimingThreshold.isPending || timingReviewSettingsLoading}>{saveTimingThreshold.isPending ? "Saving…" : "Save trigger"}</Button></div></div>
                {(timingReviewSettings?.rules.length ?? 0) > 0 && <div className="rounded-lg border bg-card p-3"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Saved overrides</p><div className="flex flex-wrap gap-2">{timingReviewSettings?.rules.map((rule) => <span key={rule.scopeKey} className="rounded-full border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs text-amber-900 dark:text-amber-200">{rule.scope === "default" ? "Salon default" : rule.scope === "size" ? `Size · ${rule.petSize}` : `Breed · ${rule.breedName}`}</span>)}</div></div>}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="notifications" className="mt-4 space-y-6">
            {/* Two unrelated things used to sit here unlabelled: alerts
                that reach staff, and automated messages that reach
                clients. Landing on both at once, both called
                "notifications", told you nothing about which was which. */}
            <section className="space-y-2">
              <div>
                <h2 className="text-sm font-semibold">Alerts to staff</h2>
                <p className="text-sm text-muted-foreground">
                  What this browser does when something happens in the salon. Nothing here reaches a client.
                </p>
              </div>
              <StaffNotificationSetting />
            </section>

            <section className="space-y-2">
              <div>
                <h2 className="text-sm font-semibold">Automated messages to clients</h2>
                <p className="text-sm text-muted-foreground">
                  Texts the system sends on the salon&rsquo;s behalf. These apply to the whole salon, not just
                  to you.
                </p>
              </div>

            <SmsUsageCard />
            <RebookReminderCard />
            {/* Was four hand-written rows, two of them staff alerts rather
                than client texts, and four "Configure" buttons that only
                raised "Feature coming soon". Its copy still said automated
                texts were switched off three days after Andy switched them
                on, because the sentence was copy rather than a reading of
                the allow-list. It renders from the allow-list itself now. */}
            <ClientMessagingCard />
            </section>
          </TabsContent>

          <TabsContent value="integrations" className="mt-4 space-y-4">
            {/* Where the salon's own money arrives. First, because it is the
                only one here that is real rather than a placeholder. */}
            <StripeConnectCard />

            {/* Xero is real since 14/12/2026: connecting happens on the
                Accounting page, where the salon's accountant can do it too. */}
            <Card data-testid="xero-integration-card">
              <CardContent className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="text-2xl">💼</div>
                  <div>
                    <p className="font-semibold">Xero</p>
                    <p className="text-xs text-muted-foreground">Link this salon's own Xero. You or your accountant can connect it from the Accounting page.</p>
                  </div>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <a href="/accounting"><Link className="h-3.5 w-3.5 mr-1.5" /> Open Accounting</a>
                </Button>
              </CardContent>
            </Card>

            {[
              { name: "Twilio SMS", desc: "Send Pet Tracker links and appointment reminders via SMS", icon: "📱", status: "Not connected" },
              { name: "Square Payments", desc: "Process membership billing and retail payments", icon: "💳", status: "Not connected" },
            ].map(int => (
              <Card key={int.name}>
                <CardContent className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="text-2xl">{int.icon}</div>
                    <div>
                      <p className="font-semibold">{int.name}</p>
                      <p className="text-xs text-muted-foreground">{int.desc}</p>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => toast.info(`${int.name} integration coming soon`)}>
                    <Link className="h-3.5 w-3.5 mr-1.5" /> Connect
                  </Button>
                </CardContent>
              </Card>
            ))}
            <Card className="border-primary/20 bg-gradient-to-br from-card via-card to-primary/5">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3"><div className="text-2xl">⚡</div><div><p className="font-semibold">Stripe membership billing</p><p className="text-xs text-muted-foreground">Maps existing MoeGo membership references before any live billing is enabled.</p></div></div>
                  <span className={`rounded-full border px-2 py-1 text-xs font-semibold ${stripeBilling?.prototype ? "border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300" : "border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300"}`}>{stripeBillingLoading ? "Checking…" : stripeBilling?.prototype ? "Prototype safe" : "Live"}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div className="rounded-lg border bg-background/70 p-2"><p className="text-muted-foreground">Active memberships</p><p className="text-base font-semibold">{stripeBilling?.activeMemberships ?? "—"}</p></div>
                  <div className="rounded-lg border bg-background/70 p-2"><p className="text-muted-foreground">MoeGo references</p><p className="text-base font-semibold">{stripeBilling?.moegoLinkedMemberships ?? "—"}</p></div>
                  <div className="rounded-lg border bg-background/70 p-2"><p className="text-muted-foreground">Stripe customers</p><p className="text-base font-semibold">{stripeBilling?.stripeMappedCustomers ?? "—"}</p></div>
                  <div className="rounded-lg border bg-background/70 p-2"><p className="text-muted-foreground">Subscriptions mapped</p><p className="text-base font-semibold">{stripeBilling?.stripeMappedSubscriptions ?? "—"}</p></div>
                </div>
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /><p>{stripeBilling?.safetyMessage ?? "Stripe status is loading. No client charges are initiated from Groomigo during prototype setup."}</p></div>
                <Button variant="outline" size="sm" onClick={() => window.open("https://dashboard.stripe.com", "_blank", "noopener,noreferrer")}><CreditCard className="mr-1.5 h-3.5 w-3.5" /> Open Stripe dashboard <ExternalLink className="ml-1.5 h-3.5 w-3.5" /></Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="security" className="mt-4">
            <Card>
              <CardHeader className="pb-2 pt-4 px-4">
                <CardTitle className="text-base flex items-center gap-2">
                  <Shield className="h-5 w-5 text-primary" /> Security & Access
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-3 text-sm">
                <p className="text-muted-foreground">Role-based access control is managed per staff member. Owners and managers have full access. Groomers and bathers can view and update their own appointments only.</p>
                <Button variant="outline" onClick={() => toast.info("Access control management coming soon")}>Manage Permissions</Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}
