import { useState, useEffect } from "react";
import { GroomigoLogo } from "@/components/GroomigoLogo";
import { GroomigoThemeToggle, useGroomigoTheme } from "@/components/groomigoTheme";
import { usePoppins } from "@/components/GroomigoAuthShell";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Eye, EyeOff, X } from "lucide-react";
import { GROOMIGO_TAGLINE } from "@shared/salonTitle";
import { GROOMIGO_PLATFORM_DOMAIN, platformStaffBase } from "@shared/salonHosts";
import { isGroomigoOperator } from "@shared/groomigoAdmin";

import { usePublicBrandTheme } from "@/hooks/usePublicBrandTheme";
export default function Login() {
  // The first screen a salon ever sees, and the one they show staff.
  // It wears their colours too.
  // The staff sign-in follows the salon's Groomigo / My brand switch, like
  // the staff app behind it. Client-facing pages keep the salon's colours.
  usePublicBrandTheme(1, { staff: true });
  const [, navigate] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [logoHovered, setLogoHovered] = useState(false);
  const [mounted, setMounted] = useState(false);
  usePoppins();
  const [gsTheme] = useGroomigoTheme();
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSent, setForgotSent] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => {
    try { return localStorage.getItem("groomigo_remember") === "1"; } catch { return false; }
  });
  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);

  // If this page was opened from a password-reset email link
  // (/login?reset=TOKEN&email=you@example.com), show a "set new password"
  // form instead of the normal sign-in form.
  const [resetParams, setResetParams] = useState<{ token: string; email: string } | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState("");
  const [resetCompleted, setResetCompleted] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("reset");
    const emailParam = params.get("email");
    if (token && emailParam) {
      setResetParams({ token, email: emailParam });
    }
  }, []);

  useEffect(() => {
    // Trigger entrance animation after mount
    const t = setTimeout(() => setMounted(true), 50);
    return () => clearTimeout(t);
  }, []);

  const utils = trpc.useUtils();

  const loginMutation = trpc.auth.login.useMutation({
    onSuccess: async (result) => {
      await utils.auth.me.invalidate();
      toast.success("Welcome back!");
      // On Groomigo's own door, Groomigo's operators go straight to the
      // all-salons console (Andy, 07/12/2026: "groomigo.com.au/login ...
      // so I can login as the admin and see all the salons"). On a salon's
      // own address they land in the salon as before.
      const onGroomigoDoor = window.location.hostname === new URL(platformStaffBase(GROOMIGO_PLATFORM_DOMAIN)!).hostname;
      if (onGroomigoDoor && isGroomigoOperator(result.user)) {
        window.location.href = "/groomigo-admin";
        return;
      }
      navigate(result.user.role === "admin" ? "/" : "/calendar");
    },
    onError: (err) => {
      toast.error(err.message || "Invalid email or password");
    },
  });

  const resetMutation = trpc.auth.requestPasswordReset.useMutation({
    onSuccess: () => {
      setForgotSent(true);
    },
    onError: (err) => {
      toast.error(err.message || "Failed to send reset email");
    },
  });

  const completeResetMutation = trpc.auth.completePasswordReset.useMutation({
    onSuccess: () => {
      setResetCompleted(true);
      toast.success("Password updated \u2014 you can sign in now");
    },
    onError: (err) => {
      toast.error(err.message || "This reset link is invalid or has expired.");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error("Please enter your email and password");
      return;
    }
    try { localStorage.setItem("groomigo_remember", rememberMe ? "1" : "0"); } catch {}
    loginMutation.mutate({ email, password, rememberMe });
  };

  const handleForgot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail) { toast.error("Please enter your email address"); return; }
    resetMutation.mutate({ email: forgotEmail });
  };

  const handleCompleteReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetParams) return;
    if (resetPasswordValue.length < 8) { toast.error("Password must be at least 8 characters"); return; }
    if (resetPasswordValue !== resetPasswordConfirm) { toast.error("Passwords don't match"); return; }
    completeResetMutation.mutate({ email: resetParams.email, token: resetParams.token, newPassword: resetPasswordValue });
  };

  const finishResetAndSignIn = () => {
    if (resetParams) setEmail(resetParams.email);
    setResetParams(null);
    // Clean the reset params out of the URL so refreshing doesn't re-show this form.
    window.history.replaceState({}, "", "/login");
  };


  const slideStyle = (delayMs: number): React.CSSProperties => ({
    transition: `opacity 0.7s ease ${delayMs}ms, transform 0.7s cubic-bezier(0.23,1,0.32,1) ${delayMs}ms`,
    opacity: mounted ? 1 : 0,
    transform: mounted ? "translateY(0)" : "translateY(28px)",
  });

  return (
    <div
      // Dark, as groomigo.com.au (Andy, 01/12/2026: "Make the sign-in page
      // dark too"). .groomigo-site in index.css carries the site's tokens.
      className="groomigo-site min-h-screen flex flex-col items-center justify-center p-4 relative overflow-hidden"
      data-gs-theme={gsTheme}
      style={{
        background: "var(--auth-page-gradient)",
        // min-h-screen computes to 0 here; on the old light page nobody
        // could see the body showing through beneath, on black they can.
        minHeight: "100dvh",
      }}
    >
      {/* Animated background grid */}
      <div
        className="absolute inset-0 opacity-[0.055]"
        style={{
          backgroundImage: `linear-gradient(var(--auth-grid-line) 1px, transparent 1px), linear-gradient(90deg, var(--auth-grid-line) 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
        }}
      />

      <GroomigoThemeToggle className="absolute right-4 top-4 z-20" />

      {/* Ambient glow blobs */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 rounded-full opacity-10 blur-3xl pointer-events-none" style={{ background: "radial-gradient(circle, #1fe3df 0%, transparent 70%)" }} />
      <div className="absolute bottom-1/4 right-1/4 w-80 h-80 rounded-full opacity-[0.08] blur-3xl pointer-events-none" style={{ background: `radial-gradient(circle, ${gsTheme === "light" ? "#e8743f" : "#5cedea"} 0%, transparent 70%)` }} />

      <div className="relative w-full max-w-md z-10">

        {/* Groomigo Logo — fade+slide-up with neon hover */}
        <div className="text-center mb-8" style={slideStyle(0)}>
          <div
            className="inline-block cursor-pointer select-none"
            onMouseEnter={() => setLogoHovered(true)}
            onMouseLeave={() => setLogoHovered(false)}
            style={{
              transition: "transform 0.35s cubic-bezier(0.23,1,0.32,1), filter 0.35s ease",
              transform: logoHovered ? "scale(1.12)" : "scale(1)",
              filter: logoHovered
                ? "drop-shadow(0 0 12px rgba(31,227,223,.9)) drop-shadow(0 0 30px rgba(31,227,223,.5)) drop-shadow(0 0 60px rgba(31,227,223,.2)) brightness(1.1)"
                : "drop-shadow(0 2px 8px rgba(31,227,223,0.14)) brightness(1)",
            }}
          >
            {/* The logo carries the word itself now, in ink that shows on
                this light screen. The old drawing's lettering was white, so
                "Groomigo" had been typed again underneath it. */}
            <GroomigoLogo tone={gsTheme === "light" ? "on-light" : "on-dark"} height={132} />
          </div>
          <p className="mt-3 text-sm italic" style={{ color: "var(--auth-text-faint)" }}>
            {GROOMIGO_TAGLINE}
          </p>
        </div>

        {/* Login card — fade+slide-up with 150ms delay */}
        <div
          style={{
            ...slideStyle(150),
            background: "var(--auth-card-bg)",
            backdropFilter: "blur(24px)",
            border: "1px solid var(--auth-card-border)",
            boxShadow: "var(--auth-card-shadow)",
            borderRadius: "1rem",
            padding: "2rem",
          }}
        >
          {resetParams ? (
            resetCompleted ? (
              <div className="text-center py-4">
                <div className="text-4xl mb-3">✅</div>
                <h3 className="text-lg font-semibold text-foreground mb-2">Password updated</h3>
                <p className="text-sm mb-5" style={{ color: "var(--auth-text-muted)" }}>
                  Your password has been changed. You can sign in with it now.
                </p>
                <Button
                  onClick={finishResetAndSignIn}
                  className="w-full font-semibold"
                 
                >
                  Continue to sign in
                </Button>
              </div>
            ) : (
              <>
                <h2 className="text-[28px] text-foreground mb-1">Set a new password</h2>
                <p className="text-sm mb-6" style={{ color: "var(--auth-text-muted)" }}>
                  Choose a new password for <strong className="text-foreground">{resetParams.email}</strong>
                </p>
                <form onSubmit={handleCompleteReset} className="space-y-5">
                  <div className="space-y-1.5">
                    <Label htmlFor="reset-password" className="text-sm" style={{ color: "var(--auth-text-body)" }}>New password</Label>
                    <div className="relative">
                      <Input
                        id="reset-password"
                        type={showResetPassword ? "text" : "password"}
                        value={resetPasswordValue}
                        onChange={(e) => setResetPasswordValue(e.target.value)}
                        placeholder="At least 8 characters"
                        autoComplete="new-password"
                        className="text-foreground placeholder:text-muted-foreground pr-10"
                        style={{ background: "var(--auth-card-bg)", border: "1px solid var(--auth-card-border)" }}
                        disabled={completeResetMutation.isPending}
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetPassword(!showResetPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors"
                        style={{ color: "var(--auth-text-faint)" }}
                      >
                        {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="reset-password-confirm" className="text-sm" style={{ color: "var(--auth-text-body)" }}>Confirm new password</Label>
                    <Input
                      id="reset-password-confirm"
                      type={showResetPassword ? "text" : "password"}
                      value={resetPasswordConfirm}
                      onChange={(e) => setResetPasswordConfirm(e.target.value)}
                      placeholder="Re-enter your new password"
                      autoComplete="new-password"
                      className="text-foreground placeholder:text-muted-foreground"
                      style={{ background: "var(--auth-card-bg)", border: "1px solid var(--auth-card-border)" }}
                      disabled={completeResetMutation.isPending}
                    />
                  </div>
                  <Button
                    type="submit"
                    className="w-full font-semibold py-2.5 transition-all duration-200 active:scale-[0.98]"
                   
                    disabled={completeResetMutation.isPending}
                  >
                    {completeResetMutation.isPending ? (
                      <span className="flex items-center gap-2 justify-center">
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Saving...
                      </span>
                    ) : "Set new password"}
                  </Button>
                </form>
              </>
            )
          ) : (
          <>
          <h2 className="text-[34px] text-foreground mb-1">Sign in</h2>
          <p className="text-sm mb-6" style={{ color: "var(--auth-text-muted)" }}>Enter your credentials to access the dashboard</p>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-sm" style={{ color: "var(--auth-text-body)" }}>Email address</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="text-foreground placeholder:text-muted-foreground"
                onFocus={() => setEmailFocused(true)}
                onBlur={() => setEmailFocused(false)}
                style={{
                  background: "var(--auth-card-bg)",
                  border: emailFocused ? "1px solid var(--auth-field-border-focus)" : "1px solid var(--auth-field-border)",
                  boxShadow: emailFocused ? "0 0 0 3px rgba(31,227,223,0.16), 0 0 16px rgba(31,227,223,0.08)" : "none",
                  transition: "border-color 0.2s ease, box-shadow 0.2s ease",
                  outline: "none",
                }}
                disabled={loginMutation.isPending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-sm" style={{ color: "var(--auth-text-body)" }}>Password</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="text-foreground placeholder:text-muted-foreground pr-10"
                  onFocus={() => setPasswordFocused(true)}
                  onBlur={() => setPasswordFocused(false)}
                  style={{
                    background: "var(--auth-card-bg)",
                    border: passwordFocused ? "1px solid var(--auth-field-border-focus)" : "1px solid var(--auth-field-border)",
                    boxShadow: passwordFocused ? "0 0 0 3px rgba(31,227,223,0.16), 0 0 16px rgba(31,227,223,0.08)" : "none",
                    transition: "border-color 0.2s ease, box-shadow 0.2s ease",
                    outline: "none",
                  }}
                  disabled={loginMutation.isPending}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors"
                  style={{ color: "var(--auth-text-faint)" }}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full font-semibold py-2.5 transition-all duration-200 active:scale-[0.98]"
             
              disabled={loginMutation.isPending}
            >
              {loginMutation.isPending ? (
                <span className="flex items-center gap-2 justify-center">
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Signing in...
                </span>
              ) : "Sign in"}
            </Button>

            {/* Remember Me. A real checkbox (keyboard and screen readers),
                drawn in the theme's colours so it reads in light and dark. */}
            <label className="flex items-center gap-2.5 cursor-pointer select-none group">
              <input
                type="checkbox"
                className="peer sr-only"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <span
                aria-hidden="true"
                className="relative h-4 w-4 flex-shrink-0 rounded border transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--ring)]"
                style={{
                  background: rememberMe ? "var(--brand-primary)" : "var(--gs-surface-2)",
                  borderColor: rememberMe ? "var(--brand-primary)" : "var(--auth-field-border)",
                }}
              >
                {rememberMe && (
                  <svg className="absolute inset-0 m-auto h-2.5 w-2.5" style={{ color: "var(--primary-foreground)" }} fill="none" viewBox="0 0 12 12" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2 6l3 3 5-5" />
                  </svg>
                )}
              </span>
              <span className="text-xs transition-colors" style={{ color: rememberMe ? "var(--auth-text-body)" : "var(--auth-text-faint)" }}>
                Remember me for 30 days
              </span>
            </label>
          </form>

          {/* Forgot password link */}
          <div className="text-center mt-4">
            <button
              type="button"
              onClick={() => { setForgotOpen(true); setForgotEmail(email); setForgotSent(false); }}
              className="text-xs transition-colors hover:underline"
              style={{ color: "var(--auth-text-brand-soft)" }}
              onMouseEnter={e => (e.currentTarget.style.color = "var(--auth-text-brand)")}
              onMouseLeave={e => (e.currentTarget.style.color = "var(--auth-text-brand-soft)")}
            >
              Forgot password?
            </button>
            {/*
              This page is the STAFF door. Its reset reads the `users`
              table; a client portal account lives on the client record and
              has no row there, so "forgot password" returns success and
              sends nothing — deliberately, so nobody can probe for valid
              addresses. Correct, and a silent dead end for a client who
              got here by typing the address they were given.

              One of them tried twice, checked her spam folder, and was
              told by the salon to try again. A signpost costs nothing and
              ends the whole category. The comment on issueAccountSetupLink
              records the same thing happening to another client before
              her.
            */}
            <p className="mt-3 text-xs" style={{ color: "var(--auth-text-faint)" }}>
              Are you a salon client rather than staff?{" "}
              <a href="/portal/login" className="underline hover:no-underline" style={{ color: "var(--auth-text-brand-soft)" }}>
                Your portal is a separate login
              </a>
              .
            </p>
          </div>

          {/* Barkin' Beautiful's own name, on its own address only. On
              app.groomigo.com.au this is every other salon's sign-in. */}
          {typeof window !== "undefined" && window.location.hostname.endsWith("barkinbeautiful.com.au") && (
            <p className="text-center text-xs mt-4" style={{ color: "var(--auth-text-muted)" }}>
              Barkin Beautiful Grooming Studio &amp; Playgroup
            </p>
          )}
          </>
          )}

        </div>


      </div>

      {/* Forgot Password Modal */}
      {forgotOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)" }}
          onClick={e => { if (e.target === e.currentTarget) setForgotOpen(false); }}
        >
          <div
            className="w-full max-w-sm rounded-2xl p-6 relative"
            style={{
              background: "var(--auth-card-bg)",
              border: "1px solid var(--auth-field-border)",
              boxShadow: "var(--auth-card-shadow)",
              animation: "slideUp 0.3s cubic-bezier(0.23,1,0.32,1)",
            }}
          >
            <button
              onClick={() => setForgotOpen(false)}
              className="absolute top-4 right-4 transition-colors"
              style={{ color: "var(--auth-text-faint)" }}
              onMouseEnter={e => (e.currentTarget.style.color = "var(--foreground)")}
              onMouseLeave={e => (e.currentTarget.style.color = "var(--auth-text-faint)")}
            >
              <X className="w-4 h-4" />
            </button>

            {forgotSent ? (
              <div className="text-center py-4">
                <div className="text-4xl mb-3">📬</div>
                <h3 className="text-lg font-semibold text-foreground mb-2">Check your inbox</h3>
                <p className="text-sm" style={{ color: "var(--auth-text-muted)" }}>
                  If an account exists for <strong className="text-foreground">{forgotEmail}</strong>, a password reset link has been sent.
                </p>
                {/*
                  The message above cannot say whether the address was
                  recognised, so a client who is at the wrong door is told
                  the same thing as a staff member who is at the right one
                  — and then waits for an email that was never sent. This
                  is the exact point one of them got stuck, so it is the
                  point worth saying it at.
                */}
                <p className="mt-3 text-xs" style={{ color: "var(--auth-text-faint)" }}>
                  Nothing arriving? This is the staff sign-in. Salon clients have a{" "}
                  <a href="/portal/login" className="underline hover:no-underline" style={{ color: "var(--auth-text-brand-soft)" }}>
                    separate portal login
                  </a>
                  .
                </p>
                <button
                  onClick={() => setForgotOpen(false)}
                  className="mt-5 text-sm font-medium transition-colors"
                  style={{ color: "var(--auth-text-brand)" }}
                >
                  Back to sign in
                </button>
              </div>
            ) : (
              <>
                <h3 className="text-lg font-semibold text-foreground mb-1">Reset your password</h3>
                <p className="text-sm mb-5" style={{ color: "var(--auth-text-muted)" }}>
                  Enter your email address and we'll send you a reset link.
                </p>
                <form onSubmit={handleForgot} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="forgot-email" className="text-sm" style={{ color: "var(--auth-text-body)" }}>Email address</Label>
                    <Input
                      id="forgot-email"
                      type="email"
                      value={forgotEmail}
                      onChange={e => setForgotEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="text-foreground placeholder:text-muted-foreground"
                      style={{ background: "var(--auth-card-bg)", border: "1px solid var(--auth-card-border)" }}
                      disabled={resetMutation.isPending}
                    />
                  </div>
                  <Button
                    type="submit"
                    className="w-full font-semibold"
                   
                    disabled={resetMutation.isPending}
                  >
                    {resetMutation.isPending ? (
                      <span className="flex items-center gap-2 justify-center">
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Sending...
                      </span>
                    ) : "Send reset link"}
                  </Button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      <style>{`
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(20px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
    </div>
  );
}
