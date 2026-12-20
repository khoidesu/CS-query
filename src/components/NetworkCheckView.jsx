import { useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Clock, Gauge, RefreshCw, Wifi, WifiOff, XCircle } from 'lucide-react';
import { TRANSLATIONS } from '../i18n';

export default function NetworkCheckView({ lang, health, onCheckHealth }) {
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const [checking, setChecking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [metrics, setMetrics] = useState(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const runNetworkCheck = async () => {
    if (checking) return;
    setChecking(true);
    setProgress(0);

    const TOTAL_PINGS = 10;
    const latencies = [];
    let lost = 0;

    for (let i = 0; i < TOTAL_PINGS; i += 1) {
      const t0 = performance.now();
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3000);
        const res = await fetch(`/?cqping=${Date.now()}-${i}`, { cache: 'no-store', signal: controller.signal });
        clearTimeout(timeout);
        if (!res.ok) lost += 1;
        else latencies.push(Math.round(performance.now() - t0));
      } catch {
        lost += 1;
      }
      setProgress(i + 1);
      await new Promise((r) => setTimeout(r, 90));
    }

    const avgLatency = latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 999;

    let jitter = 0;
    if (latencies.length > 1) {
      let diffSum = 0;
      for (let i = 1; i < latencies.length; i += 1) {
        diffSum += Math.abs(latencies[i] - latencies[i - 1]);
      }
      jitter = Math.round(diffSum / (latencies.length - 1));
    }

    const lossPct = Math.round((lost / TOTAL_PINGS) * 100);

    let status = 'good'; // 'good' (green) | 'unstable' (yellow) | 'poor' (red)
    if (lossPct > 20 || avgLatency >= 180 || jitter >= 80 || latencies.length === 0) {
      status = 'poor';
    } else if (lossPct > 0 || avgLatency >= 60 || jitter >= 30) {
      status = 'unstable';
    }

    setMetrics({ avgLatency, jitter, lossPct, status });
    setChecking(false);
    setCooldown(10);
    onCheckHealth?.();
  };

  const statusStyles = {
    good: {
      box: 'border-emerald-500/35 bg-emerald-500/10',
      text: 'text-emerald-500',
      title: t.goodConnection,
      tip: t.goodConnectionTip,
      Icon: CheckCircle2,
    },
    unstable: {
      box: 'border-amber-500/35 bg-amber-500/10',
      text: 'text-amber-400',
      title: t.unstableConnection,
      tip: t.unstableConnectionTip,
      Icon: AlertTriangle,
    },
    poor: {
      box: 'border-rose-500/35 bg-rose-500/10',
      text: 'text-rose-400',
      title: t.poorConnection,
      tip: t.poorConnectionTip,
      Icon: XCircle,
    },
  };

  const activeStyle = metrics ? statusStyles[metrics.status] : null;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[hsl(var(--primary)/0.14)] text-[hsl(var(--primary))] flex items-center justify-center shrink-0">
          <Wifi className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t.networkCheckTitle}</h1>
          <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">{t.networkCheckSubtitle}</p>
        </div>
      </div>

      {/* System Connection Card (Screenshots 2 & 3) */}
      <div className="rounded-2xl border bg-[hsl(var(--card))] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-sm">{t.systemConnection}</span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
              health?.ok
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                : 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
            }`}
          >
            {health?.ok ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            {health?.ok ? t.connected : t.disconnected}
          </span>
        </div>

        <button
          onClick={runNetworkCheck}
          disabled={checking}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-xs font-semibold hover:opacity-90 disabled:opacity-60 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          <span>
            {checking
              ? `${t.checking} (${progress}/10)`
              : cooldown > 0
              ? `${t.startCheck} (${cooldown}s)`
              : t.startCheck}
          </span>
        </button>
      </div>

      {/* Color-Coded Result Box (Green / Yellow / Red) */}
      {metrics && activeStyle && (
        <div className={`rounded-2xl border p-5 space-y-4 ${activeStyle.box}`}>
          <div className={`flex items-center gap-2 font-semibold text-sm ${activeStyle.text}`}>
            <activeStyle.Icon className="w-4 h-4" />
            <span>{activeStyle.title}</span>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="rounded-xl border bg-[hsl(var(--card))] p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] text-[hsl(var(--muted-foreground))]">
                <Clock className="w-3.5 h-3.5" />
                <span>{t.averageLatency}</span>
              </div>
              <div className="text-lg font-bold font-mono">{metrics.avgLatency} ms</div>
            </div>

            <div className="rounded-xl border bg-[hsl(var(--card))] p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] text-[hsl(var(--muted-foreground))]">
                <Activity className="w-3.5 h-3.5" />
                <span>{t.jitter}</span>
              </div>
              <div className="text-lg font-bold font-mono">{metrics.jitter} ms</div>
            </div>

            <div className="rounded-xl border bg-[hsl(var(--card))] p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] text-[hsl(var(--muted-foreground))]">
                <Gauge className="w-3.5 h-3.5" />
                <span>{t.responseLoss}</span>
              </div>
              <div className="text-lg font-bold font-mono">{metrics.lossPct}%</div>
            </div>
          </div>

          <p className={`text-xs ${activeStyle.text}`}>{activeStyle.tip}</p>
        </div>
      )}
    </div>
  );
}
