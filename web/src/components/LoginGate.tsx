import { useState } from "react";
import { Eye, EyeSlash, LockKey, ShieldCheck } from "@phosphor-icons/react";

interface LoginGateProps {
  onSuccess: () => void;
}

export function LoginGate({ onSuccess }: LoginGateProps) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = password.trim();
    if (!trimmed) {
      setError("请输入访问口令");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const resp = await fetch("/api/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: trimmed }),
      });

      const payload = await resp.json().catch(() => ({}));
      if (resp.ok && payload.ok) {
        setPassword("");
        onSuccess();
        return;
      }

      if (resp.status === 429) {
        const retrySec = Number(payload.retryAfter || 0);
        setError(
          retrySec > 0
            ? `尝试过于频繁，请约 ${Math.ceil(retrySec / 60)} 分钟后再试`
            : payload.error || "请求过于频繁，请稍后再试"
        );
      } else {
        setError(payload.error || "口令不正确，请重试");
      }
    } catch {
      setError("网络连接失败，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="safe-top safe-bottom flex min-h-screen-safe items-center justify-center px-4 py-8">
      <div
        className="w-full max-w-sm rounded-3xl border p-6 shadow-xl"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex flex-col items-center text-center">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-sm"
            style={{ backgroundColor: "var(--accent-primary)" }}
          >
            <LockKey size={28} weight="fill" aria-hidden="true" />
          </div>
          <h1
            className="mt-4 text-xl font-bold tracking-tight"
            style={{ color: "var(--ink-primary)" }}
          >
            T-Echo 访问验证
          </h1>
          <p
            className="mt-1.5 text-xs leading-relaxed"
            style={{ color: "var(--ink-secondary)" }}
          >
            私人双语技术手册听读站 · 请输入访问口令进入
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="techo-access-password"
              className="mb-1.5 block text-xs font-semibold"
              style={{ color: "var(--ink-secondary)" }}
            >
              访问口令
            </label>
            <div className="relative">
              <input
                id="techo-access-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="输入访问口令…"
                disabled={submitting}
                className="h-12 w-full rounded-xl border pl-3.5 pr-11 text-sm outline-none transition-colors"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: error ? "#dc2626" : "var(--border-subtle)",
                  color: "var(--ink-primary)",
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "隐藏口令" : "显示口令"}
                className="absolute right-1.5 top-1/2 flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg"
                style={{ color: "var(--ink-muted)", transform: "translateY(-50%)" }}
              >
                {showPassword ? <EyeSlash size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl px-3 py-2 text-xs font-medium"
              style={{
                backgroundColor: "rgba(220, 38, 38, 0.1)",
                color: "#dc2626",
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex h-12 w-full cursor-pointer items-center justify-center rounded-xl text-sm font-semibold text-white transition-opacity disabled:opacity-60"
            style={{ backgroundColor: "var(--accent-primary)" }}
          >
            {submitting ? "正在验证…" : "解锁并进入 T-Echo"}
          </button>
        </form>

        <div
          className="mt-5 flex items-center justify-center gap-1.5 text-[11px]"
          style={{ color: "var(--ink-muted)" }}
        >
          <ShieldCheck size={14} weight="fill" style={{ color: "var(--accent-primary)" }} />
          <span>验证通过后本设备自动保持 90 天免登</span>
        </div>
      </div>
    </div>
  );
}
