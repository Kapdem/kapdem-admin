"use client";

import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { getViewReport } from "@/lib/admin/data";

// ---------------------------------------------------------------------------
// Tipler
// ---------------------------------------------------------------------------

type DailyPoint = { date: string; views: number };

type ReportPost = {
  _id: string;
  views: number;
  title: string | null;
  slug: string | null;
  status: string | null;
  accessTier: string | null;
  publishedAt: string | null;
  categories: string[];
  allTimeViews: number;
  deleted: boolean;
};

export type ViewReport = {
  from: string;
  to: string;
  today: string;
  dayCount: number;
  totalViews: number;
  previousTotal: number;
  distinctPosts: number;
  dataSince: string | null;
  postId: string | null;
  daily: DailyPoint[];
  posts: ReportPost[];
};

type Props = {
  initialReport: ViewReport | null;
  initialError?: string | null;
  categoryNameMap: Record<string, string>;
};

// ---------------------------------------------------------------------------
// Tarih yardımcıları — tüm günler "YYYY-MM-DD" (Türkiye saati) string'i.
// Hesaplar UTC öğlen üzerinden yapılır ki saat dilimi kayması olmasın.
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;
const SITE_URL = "https://kapdem.org";
const PAGE_SIZE = 50;

const toUtcNoon = (day: string) => new Date(`${day}T12:00:00Z`);
const addDays = (day: string, n: number) =>
  new Date(toUtcNoon(day).getTime() + n * DAY_MS).toISOString().slice(0, 10);
const istanbulToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(
    new Date(),
  );
const istanbulDay = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(
    new Date(iso),
  );

const fmtDay = (day: string, opts: Intl.DateTimeFormatOptions) =>
  toUtcNoon(day).toLocaleDateString("tr-TR", { ...opts, timeZone: "UTC" });
const fmtShort = (day: string) => fmtDay(day, { day: "numeric", month: "short" });
const fmtLong = (day: string) =>
  fmtDay(day, { day: "numeric", month: "long", year: "numeric" });
const fmtWithWeekday = (day: string) =>
  fmtDay(day, {
    day: "numeric",
    month: "long",
    year: "numeric",
    weekday: "long",
  });
const fmtNum = (n: number) => n.toLocaleString("tr-TR");

const fmtRange = (from: string, to: string) =>
  from === to ? fmtWithWeekday(from) : `${fmtLong(from)} – ${fmtLong(to)}`;

type Preset = { id: string; label: string; from: string; to: string };

function buildPresets(today: string): Preset[] {
  const [y, m] = today.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  const monthStart = `${y}-${pad(m)}-01`;
  const prevMonthEnd = addDays(monthStart, -1);
  const prevMonthStart = `${prevMonthEnd.slice(0, 7)}-01`;
  return [
    { id: "today", label: "Bugün", from: today, to: today },
    {
      id: "yesterday",
      label: "Dün",
      from: addDays(today, -1),
      to: addDays(today, -1),
    },
    { id: "7d", label: "Son 7 gün", from: addDays(today, -6), to: today },
    { id: "30d", label: "Son 30 gün", from: addDays(today, -29), to: today },
    { id: "90d", label: "Son 90 gün", from: addDays(today, -89), to: today },
    { id: "month", label: "Bu ay", from: monthStart, to: today },
    {
      id: "prevMonth",
      label: "Geçen ay",
      from: prevMonthStart,
      to: prevMonthEnd,
    },
  ];
}

// Y ekseni için "yuvarlak" üst sınır (ör. 654 → 800, 37 → 40).
function niceMax(value: number) {
  if (value <= 4) return 4;
  const pow = Math.pow(10, Math.floor(Math.log10(value)));
  for (const step of [1, 2, 2.5, 4, 5, 6, 8, 10]) {
    if (step * pow >= value) return step * pow;
  }
  return 10 * pow;
}

const TIER_LABEL: Record<string, string> = {
  PAID: "Ücretli",
  PREMIUM: "Premium",
  ADMIN: "Admin",
  EDITOR: "Editör",
  SUPER_ADMIN: "Süper admin",
};

const STATUS_LABEL: Record<string, string> = {
  draft: "Taslak",
  private: "Gizli",
  trash: "Çöp",
};

// ---------------------------------------------------------------------------
// Bileşen
// ---------------------------------------------------------------------------

export default function DailyViewReport({
  initialReport,
  initialError = null,
  categoryNameMap,
}: Props) {
  const [report, setReport] = useState<ViewReport | null>(initialReport);
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);
  const [customFrom, setCustomFrom] = useState(initialReport?.from || "");
  const [customTo, setCustomTo] = useState(initialReport?.to || "");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [hovered, setHovered] = useState<number | null>(null);
  // Tek yazıya geçince başlığını kaybetmemek için (o yazının satırından alınır).
  const [selectedTitle, setSelectedTitle] = useState<string | null>(null);
  const requestId = useRef(0);

  const today = report?.today || istanbulToday();
  const presets = useMemo(() => buildPresets(today), [today]);
  const activePreset = presets.find(
    (p) => p.from === report?.from && p.to === report?.to,
  );
  const dataSinceDay = report?.dataSince ? istanbulDay(report.dataSince) : null;

  const load = useCallback(
    async (next: { from: string; to: string; postId?: string | null }) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        const res: any = await getViewReport({
          from: next.from,
          to: next.to,
          postId: next.postId || undefined,
        });
        if (id !== requestId.current) return; // daha yeni bir istek var
        if (!res || res.success === false || !Array.isArray(res.daily)) {
          setError(res?.message || "Okunma raporu alınamadı");
          return;
        }
        setReport(res as ViewReport);
        setCustomFrom(res.from);
        setCustomTo(res.to);
        setPage(1);
        setHovered(null);

        // Adres çubuğunu güncelle: sayfa yenilenince / link paylaşılınca aynı görünüm açılsın.
        const params = new URLSearchParams(window.location.search);
        params.set("from", res.from);
        params.set("to", res.to);
        if (res.postId) params.set("postId", res.postId);
        else params.delete("postId");
        window.history.replaceState(null, "", `?${params.toString()}`);
      } catch (e: any) {
        if (id === requestId.current) {
          setError(e?.message || "Okunma raporu alınamadı");
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [],
  );

  const postId = report?.postId || null;
  const range = { from: report?.from || "", to: report?.to || "" };

  const selectPost = (post: ReportPost) => {
    setSelectedTitle(post.title || "Silinmiş yazı");
    setQuery("");
    load({ ...range, postId: post._id });
  };
  const clearPost = () => {
    setSelectedTitle(null);
    load({ ...range, postId: null });
  };

  const applyCustom = () => {
    if (!customFrom || !customTo) return;
    const [from, to] =
      customFrom <= customTo ? [customFrom, customTo] : [customTo, customFrom];
    load({ from, to, postId });
  };

  // --- Türetilmiş değerler -------------------------------------------------

  const daily = report?.daily || [];
  const maxDay = daily.reduce(
    (best, d) => (d.views > (best?.views ?? -1) ? d : best),
    null as DailyPoint | null,
  );
  const yMax = niceMax(maxDay?.views || 0);
  const avgPerDay =
    report && report.dayCount > 0 ? report.totalViews / report.dayCount : 0;
  const change =
    report && report.previousTotal > 0
      ? ((report.totalViews - report.previousTotal) / report.previousTotal) *
        100
      : null;

  const selectedPost = postId
    ? report?.posts.find((p) => p._id === postId)
    : undefined;
  const selectedName =
    selectedPost?.title || selectedTitle || (postId ? "Seçili yazı" : null);

  const filteredPosts = useMemo(() => {
    const posts = report?.posts || [];
    const q = query.trim().toLocaleLowerCase("tr-TR");
    const ranked = posts.map((p, i) => ({ ...p, rank: i + 1 }));
    if (!q) return ranked;
    return ranked.filter((p) =>
      (p.title || "silinmiş yazı").toLocaleLowerCase("tr-TR").includes(q),
    );
  }, [report?.posts, query]);

  const totalPages = Math.max(1, Math.ceil(filteredPosts.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagePosts = filteredPosts.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  // X ekseninde en fazla ~8 etiket. Son gün her zaman yazılır; ona çok yakın
  // düşen düzenli etiket atlanır ki üst üste binmesin.
  const labelEvery = Math.max(1, Math.ceil(daily.length / 8));
  const showLabel = (i: number) =>
    i === daily.length - 1 ||
    (i % labelEvery === 0 && daily.length - 1 - i >= labelEvery / 2);
  const PLOT_PX = 208; // h-52

  const exportCsv = () => {
    if (!report) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    let rows: string[][];
    if (postId) {
      rows = [
        ["Tarih", "Okunma"],
        ...daily.map((d) => [d.date, String(d.views)]),
      ];
    } else {
      rows = [
        [
          "Sıra",
          "Yazı",
          "Okunma (dönem)",
          "Toplam okunma",
          "Kategori",
          "Yayın tarihi",
          "Bağlantı",
        ],
        ...report.posts.map((p, i) => [
          String(i + 1),
          p.title || "Silinmiş yazı",
          String(p.views),
          String(p.allTimeViews),
          (p.categories || []).map((c) => categoryNameMap[c] || c).join(", "),
          p.publishedAt ? istanbulDay(p.publishedAt) : "",
          p.slug ? `${SITE_URL}/${p.slug}` : "",
        ]),
      ];
    }
    const csv = "﻿" + rows.map((r) => r.map(esc).join(";")).join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = postId
      ? `okunma_${(selectedName || "yazi").slice(0, 40)}_${report.from}_${report.to}.csv`
      : `okunma_${report.from}_${report.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // --- Görünüm -------------------------------------------------------------

  return (
    <section className="mt-8 bg-white rounded-2xl shadow-lg border border-gray-200">
      {/* Başlık + tarih seçimi */}
      <div className="p-6 border-b border-gray-100">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <CalendarDays className="w-6 h-6 text-blue-600" />
              Günlük ve Yazı Bazlı Okunma
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              {report ? fmtRange(report.from, report.to) : "—"}
              {report && report.dayCount > 1 && ` · ${report.dayCount} gün`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {loading && (
              <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
            )}
            <button
              type="button"
              onClick={exportCsv}
              disabled={!report || loading}
              className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              CSV indir
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={loading}
              onClick={() => load({ from: p.from, to: p.to, postId })}
              className={`px-3 py-1.5 text-sm rounded-full border transition-colors disabled:opacity-60 ${
                activePreset?.id === p.id
                  ? "bg-blue-600 border-blue-600 text-white"
                  : "bg-white border-gray-300 text-gray-700 hover:border-blue-400 hover:text-blue-700"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm text-gray-600">
            <span className="block mb-1">Başlangıç</span>
            <input
              type="date"
              value={customFrom}
              min={dataSinceDay || undefined}
              max={today}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </label>
          <label className="text-sm text-gray-600">
            <span className="block mb-1">Bitiş</span>
            <input
              type="date"
              value={customTo}
              min={dataSinceDay || undefined}
              max={today}
              onChange={(e) => setCustomTo(e.target.value)}
              className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </label>
          <button
            type="button"
            onClick={applyCustom}
            disabled={loading || !customFrom || !customTo}
            className="px-4 py-1.5 text-sm rounded-lg bg-gray-900 text-white hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Göster
          </button>
          {dataSinceDay && (
            <p className="text-xs text-gray-500 basis-full sm:basis-auto sm:ml-auto">
              Günlük kayıtlar {fmtLong(dataSinceDay)} tarihinden itibaren
              mevcut.
            </p>
          )}
        </div>

        {postId && (
          <div className="mt-4 flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-2 bg-indigo-50 text-indigo-800 px-3 py-1.5 rounded-lg text-sm max-w-full">
              <FileText className="w-4 h-4 shrink-0" />
              <span className="truncate">
                Yalnızca: <strong>{selectedName}</strong>
              </span>
              <button
                type="button"
                onClick={clearPost}
                className="hover:text-indigo-950 shrink-0"
                aria-label="Yazı filtresini kaldır"
              >
                <X className="w-4 h-4" />
              </button>
            </span>
            <button
              type="button"
              onClick={clearPost}
              className="text-sm text-indigo-600 hover:text-indigo-800"
            >
              Tüm yazılara dön
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}
      </div>

      {report && (
        <div className={loading ? "opacity-60 transition-opacity" : ""}>
          {/* Özet kartları */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-gray-100 border-b border-gray-100">
            <SummaryTile
              label={postId ? "Bu yazının okunması" : "Toplam okunma"}
              value={fmtNum(report.totalViews)}
              hint={
                change === null ? (
                  report.previousTotal === 0 && report.totalViews > 0 ? (
                    <span className="text-gray-400">
                      Önceki dönemde kayıt yok
                    </span>
                  ) : null
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 ${
                      change >= 0 ? "text-green-700" : "text-red-700"
                    }`}
                  >
                    {change >= 0 ? (
                      <TrendingUp className="w-3.5 h-3.5" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5" />
                    )}
                    %{fmtNum(Math.abs(Math.round(change)))} · önceki{" "}
                    {report.dayCount === 1 ? "güne" : `${report.dayCount} güne`}{" "}
                    göre
                  </span>
                )
              }
            />
            <SummaryTile
              label="Günlük ortalama"
              value={fmtNum(Math.round(avgPerDay))}
            />
            {postId ? (
              <SummaryTile
                label="Tüm zamanlar"
                value={fmtNum(selectedPost?.allTimeViews ?? 0)}
              />
            ) : (
              <SummaryTile
                label="Okunan yazı"
                value={fmtNum(report.distinctPosts)}
              />
            )}
            <SummaryTile
              label="En çok okunan gün"
              value={maxDay && maxDay.views > 0 ? fmtNum(maxDay.views) : "—"}
              hint={
                maxDay && maxDay.views > 0 ? (
                  <span className="text-gray-500">
                    {fmtDay(maxDay.date, {
                      day: "numeric",
                      month: "long",
                      weekday: "short",
                    })}
                  </span>
                ) : null
              }
            />
          </div>

          {/* Günlük grafik */}
          {daily.length > 1 && (
            <div className="px-6 pt-6 pb-2">
              <div className="flex items-baseline justify-between gap-3 mb-3">
                <h3 className="text-sm font-semibold text-gray-700">
                  Günlere göre okunma
                </h3>
                <span className="text-xs text-gray-400">
                  {postId
                    ? "Bir güne tıklayınca yalnızca o gün gösterilir"
                    : "Bir güne tıklayınca o gün okunan yazılar listelenir"}
                </span>
              </div>
              <div className="flex gap-2">
                {/* Y ekseni */}
                <div className="relative w-10 h-52 text-[11px] text-gray-400 text-right select-none">
                  {[1, 0.5, 0].map((f) => (
                    <span
                      key={f}
                      className="absolute right-0 -translate-y-1/2"
                      style={{ top: `${(1 - f) * 100}%` }}
                    >
                      {fmtNum(Math.round(yMax * f))}
                    </span>
                  ))}
                </div>
                <div className="relative flex-1 min-w-0">
                  {/* Kılavuz çizgileri */}
                  <div className="absolute inset-x-0 top-0 h-52 pointer-events-none">
                    {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                      <div
                        key={f}
                        className={`absolute inset-x-0 border-t ${
                          f === 1 ? "border-gray-300" : "border-gray-100"
                        }`}
                        style={{ top: `${f * 100}%` }}
                      />
                    ))}
                  </div>
                  {/* Çubuklar */}
                  <div
                    className={`relative h-52 flex items-end ${
                      daily.length > 60 ? "gap-px" : "gap-1"
                    }`}
                    onMouseLeave={() => setHovered(null)}
                  >
                    {daily.map((d, i) => {
                      const h = yMax > 0 ? (d.views / yMax) * 100 : 0;
                      const isHover = hovered === i;
                      return (
                        <button
                          key={d.date}
                          type="button"
                          onMouseEnter={() => setHovered(i)}
                          onFocus={() => setHovered(i)}
                          onBlur={() => setHovered(null)}
                          onClick={() =>
                            load({ from: d.date, to: d.date, postId })
                          }
                          aria-label={`${fmtLong(d.date)}: ${fmtNum(d.views)} okunma`}
                          className="relative flex-1 min-w-0 h-full flex items-end focus:outline-none group"
                        >
                          <span
                            className={`block w-full rounded-t-sm transition-colors ${
                              isHover
                                ? "bg-blue-700"
                                : d.date === today
                                  ? "bg-blue-300"
                                  : "bg-blue-500 group-focus-visible:bg-blue-700"
                            }`}
                            style={{
                              height: `${Math.max(h, d.views > 0 ? 1.5 : 0)}%`,
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                  {/* Tooltip */}
                  {hovered !== null && daily[hovered] && (
                    <div
                      className="absolute z-10 pointer-events-none"
                      style={{
                        // Çubuğun hemen üstünde
                        top: `${
                          PLOT_PX *
                            (1 - Math.min(daily[hovered].views / yMax, 1)) -
                          8
                        }px`,
                        left: `${((hovered + 0.5) / daily.length) * 100}%`,
                        transform: `translate(${
                          hovered < daily.length * 0.15
                            ? "0%"
                            : hovered > daily.length * 0.85
                              ? "-100%"
                              : "-50%"
                        }, -100%)`,
                      }}
                    >
                      <div className="bg-gray-900 text-white text-xs rounded-lg px-3 py-2 shadow-lg whitespace-nowrap">
                        <div className="text-gray-300">
                          {fmtDay(daily[hovered].date, {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                            weekday: "short",
                          })}
                          {daily[hovered].date === today && " (bugün, sürüyor)"}
                        </div>
                        <div className="font-semibold text-sm">
                          {fmtNum(daily[hovered].views)} okunma
                        </div>
                      </div>
                    </div>
                  )}
                  {/* X ekseni */}
                  <div className="relative h-6 mt-1 text-[11px] text-gray-400 select-none">
                    {daily.map((d, i) =>
                      showLabel(i) ? (
                        <span
                          key={d.date}
                          className="absolute whitespace-nowrap"
                          style={{
                            left: `${((i + 0.5) / daily.length) * 100}%`,
                            transform:
                              i === 0
                                ? "translateX(-25%)"
                                : i === daily.length - 1
                                  ? "translateX(-75%)"
                                  : "translateX(-50%)",
                          }}
                        >
                          {fmtShort(d.date)}
                        </span>
                      ) : null,
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tek yazı modu: günlere göre liste */}
          {postId ? (
            <div className="p-6">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">
                Bu yazının okunduğu günler
              </h3>
              <PostDayList daily={daily} today={today} />
              {selectedPost && !selectedPost.deleted && (
                <div className="mt-4 flex gap-4 text-sm">
                  <Link
                    href={`/paper/${selectedPost._id}`}
                    className="text-blue-600 hover:text-blue-800"
                  >
                    Yazının admin sayfası
                  </Link>
                  {selectedPost.slug && (
                    <a
                      href={`${SITE_URL}/${selectedPost.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
                    >
                      Sitede aç <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Yazı listesi */
            <div className="p-6">
              <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
                <h3 className="text-sm font-semibold text-gray-700">
                  {report.from === report.to
                    ? `${fmtLong(report.from)} günü okunan yazılar`
                    : "Bu dönemde okunan yazılar"}
                  <span className="ml-2 font-normal text-gray-400">
                    ({fmtNum(report.posts.length)})
                  </span>
                </h3>
                <div className="relative w-full sm:max-w-xs">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Yazı başlığında ara..."
                    className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
              </div>

              {report.posts.length === 0 ? (
                <div className="text-center py-12 text-gray-500">
                  <Eye className="w-10 h-10 mx-auto mb-2 text-gray-300" />
                  Bu tarih aralığında okunma kaydı yok.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto rounded-lg border border-gray-100">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 text-gray-600">
                        <tr className="border-b border-gray-200">
                          <th className="text-left py-3 px-3 font-semibold w-12">
                            #
                          </th>
                          <th className="text-left py-3 px-3 font-semibold">
                            Yazı
                          </th>
                          <th className="text-right py-3 px-3 font-semibold whitespace-nowrap">
                            Okunma
                          </th>
                          <th className="text-left py-3 px-3 font-semibold whitespace-nowrap hidden md:table-cell">
                            Pay
                          </th>
                          <th className="text-right py-3 px-3 font-semibold whitespace-nowrap hidden md:table-cell">
                            Tüm zamanlar
                          </th>
                          <th className="text-right py-3 px-3 font-semibold whitespace-nowrap">
                            Döküm
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagePosts.map((post) => {
                          const share =
                            report.totalViews > 0
                              ? (post.views / report.totalViews) * 100
                              : 0;
                          return (
                            <tr
                              key={post._id}
                              className="border-b border-gray-100 hover:bg-gray-50"
                            >
                              <td className="py-3 px-3 text-gray-500 tabular-nums">
                                {post.rank}
                              </td>
                              <td className="py-3 px-3">
                                {post.deleted ? (
                                  <span className="italic text-gray-400">
                                    Silinmiş yazı
                                  </span>
                                ) : (
                                  <Link
                                    href={`/paper/${post._id}`}
                                    className="font-medium text-gray-900 hover:text-blue-600 line-clamp-2"
                                  >
                                    {post.title}
                                  </Link>
                                )}
                                <div className="flex gap-1 mt-1 flex-wrap items-center">
                                  {post.accessTier &&
                                    post.accessTier !== "FREE" && (
                                      <span className="text-xs px-2 py-0.5 rounded bg-amber-50 text-amber-800">
                                        {TIER_LABEL[post.accessTier] ||
                                          post.accessTier}
                                      </span>
                                    )}
                                  {post.status && post.status !== "publish" && (
                                    <span className="text-xs px-2 py-0.5 rounded bg-gray-200 text-gray-700">
                                      {STATUS_LABEL[post.status] || post.status}
                                    </span>
                                  )}
                                  {post.categories.slice(0, 2).map((c) => (
                                    <span
                                      key={c}
                                      className="text-xs px-2 py-0.5 bg-gray-100 text-gray-600 rounded"
                                    >
                                      {categoryNameMap[c] || c}
                                    </span>
                                  ))}
                                  {!post.deleted && post.slug && (
                                    <a
                                      href={`${SITE_URL}/${post.slug}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-gray-400 hover:text-blue-600"
                                      title="Sitede aç"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right font-bold text-gray-900 tabular-nums">
                                {fmtNum(post.views)}
                              </td>
                              <td className="py-3 px-3 hidden md:table-cell">
                                <div className="flex items-center gap-2 min-w-28">
                                  <div className="flex-1 h-1.5 bg-gray-100 rounded-full">
                                    <div
                                      className="h-1.5 bg-blue-500 rounded-full"
                                      style={{ width: `${Math.min(share, 100)}%` }}
                                    />
                                  </div>
                                  <span className="text-xs text-gray-500 tabular-nums w-10 text-right">
                                    %{share < 1 ? share.toFixed(1) : Math.round(share)}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right text-gray-600 tabular-nums hidden md:table-cell">
                                {post.deleted ? "—" : fmtNum(post.allTimeViews)}
                              </td>
                              <td className="py-3 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => selectPost(post)}
                                  disabled={loading}
                                  className="px-2.5 py-1 text-xs rounded-md border border-blue-200 text-blue-700 hover:bg-blue-50 whitespace-nowrap disabled:opacity-50"
                                >
                                  Günlük
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {filteredPosts.length === 0 && (
                          <tr>
                            <td
                              colSpan={6}
                              className="py-8 text-center text-gray-500"
                            >
                              Aramanıza uygun yazı bulunamadı.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {totalPages > 1 && (
                    <div className="mt-4 flex items-center justify-between flex-wrap gap-3">
                      <span className="text-sm text-gray-500">
                        Sayfa <strong>{currentPage}</strong> / {totalPages}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setPage(currentPage - 1)}
                          disabled={currentPage <= 1}
                          className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <ChevronLeft className="w-4 h-4" />
                          Önceki
                        </button>
                        <button
                          type="button"
                          onClick={() => setPage(currentPage + 1)}
                          disabled={currentPage >= totalPages}
                          className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Sonraki
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function SummaryTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: ReactNode;
}) {
  return (
    <div className="bg-white px-6 py-5">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="text-3xl font-bold text-gray-900 mt-1 tabular-nums">
        {value}
      </p>
      {hint && <p className="text-xs mt-1">{hint}</p>}
    </div>
  );
}

function PostDayList({ daily, today }: { daily: DailyPoint[]; today: string }) {
  const days = daily.filter((d) => d.views > 0).reverse();
  if (days.length === 0) {
    return (
      <p className="text-sm text-gray-500 py-6 text-center">
        Bu tarih aralığında bu yazı okunmamış.
      </p>
    );
  }
  const max = Math.max(...days.map((d) => d.views));
  return (
    <div className="max-h-96 overflow-y-auto rounded-lg border border-gray-100 divide-y divide-gray-100">
      {days.map((d) => (
        <div key={d.date} className="flex items-center gap-3 px-4 py-2 text-sm">
          <span className="w-56 shrink-0 text-gray-700">
            {fmtWithWeekday(d.date)}
            {d.date === today && (
              <span className="ml-1 text-xs text-blue-600">(bugün)</span>
            )}
          </span>
          <div className="flex-1 h-1.5 bg-gray-100 rounded-full hidden sm:block">
            <div
              className="h-1.5 bg-blue-500 rounded-full"
              style={{ width: `${(d.views / max) * 100}%` }}
            />
          </div>
          <span className="w-14 text-right font-semibold text-gray-900 tabular-nums">
            {fmtNum(d.views)}
          </span>
        </div>
      ))}
    </div>
  );
}
