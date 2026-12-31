"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, clearToken, getToken, setToken } from "@/lib/api";
import type {
  AiStatus,
  Filters,
  Folder,
  InboxItem,
  SearchResponse,
  SmartCollection,
  Tag,
  VideoCounts,
  VideoDetail,
  VideoPage,
  ViewDensity,
} from "@/lib/types";
import { BUILTIN_SMART_COLLECTIONS } from "@/lib/types";
import { CommandPalette } from "@/components/CommandPalette";
import { IconBookmark, IconBrand, IconGrid, IconLayoutCompact, IconRows, IconX } from "@/components/Icons";
import { InboxForm } from "@/components/InboxForm";
import { ShortcutsModal } from "@/components/ShortcutsModal";
import { Sidebar } from "@/components/Sidebar";
import { type ToastItem, ToastStack } from "@/components/Toast";
import { VideoCard } from "@/components/VideoCard";
import { VideoModal } from "@/components/VideoModal";

const PAGE_SIZE = 100;
const DENSITY_ORDER: ViewDensity[] = ["gallery", "compact", "list"];

const SMART_STORAGE_KEY = "toklib_smart_collections";

const emptyFilters: Filters = {
  folderId: null,
  tag: null,
  viewed: null,
  favorite: null,
  untagged: null,
  minSaves: null,
  needsAttention: null,
  mediaMode: null,
  smartId: null,
  q: "",
  sort: "saved_at",
  order: "desc",
};

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function Home() {
  const [tokenReady, setTokenReady] = useState(false);
  const [tokenVersion, setTokenVersion] = useState(0);
  const [tokenInput, setTokenInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [feed, setFeed] = useState<VideoPage>({ items: [], total: 0 });
  const [searchMode, setSearchMode] = useState<string | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [selected, setSelected] = useState<VideoDetail | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [counts, setCounts] = useState<VideoCounts | null>(null);
  const [customSmart, setCustomSmart] = useState<SmartCollection[]>([]);
  const [savingSmart, setSavingSmart] = useState(false);
  const [smartName, setSmartName] = useState("");
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [pendingShare, setPendingShare] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [density, setDensity] = useState<ViewDensity>("gallery");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const inboxInputRef = useRef<HTMLInputElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const toastIdRef = useRef(0);

  const pushToast = useCallback(
    (
      text: string,
      opts?: { kind?: ToastItem["kind"]; actionLabel?: string; onAction?: () => void; ms?: number },
    ) => {
      const id = ++toastIdRef.current;
      setToasts((prev) => [
        ...prev.slice(-3),
        { id, text, kind: opts?.kind, actionLabel: opts?.actionLabel, onAction: opts?.onAction },
      ]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, opts?.ms ?? (opts?.actionLabel ? 6000 : 3200));
    },
    [],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = localStorage.getItem("toklib_density");
    if (saved === "gallery" || saved === "compact" || saved === "list") {
      setDensity(saved);
    }
    try {
      const raw = localStorage.getItem(SMART_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SmartCollection[];
        if (Array.isArray(parsed)) setCustomSmart(parsed);
      }
    } catch {
      /* игнорируем повреждённый JSON */
    }
    // PWA Share Target: входящая ссылка из системного меню «Поделиться»
    const params = new URLSearchParams(window.location.search);
    const sharedUrl = params.get("url") || "";
    const sharedText = params.get("text") || "";
    const sharedTitle = params.get("title") || "";
    const combined = [sharedUrl, sharedText, sharedTitle].filter(Boolean).join(" ").trim();
    if (combined.includes("tiktok.com")) {
      setPendingShare(combined);
      window.history.replaceState({}, "", "/");
    }
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        /* SW необязателен в dev/http */
      });
    }
    const onInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    setTokenReady(true);
    return () => {
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const changeDensity = useCallback((next: ViewDensity) => {
    setDensity(next);
    if (typeof window !== "undefined") {
      localStorage.setItem("toklib_density", next);
    }
  }, []);

  const cycleDensity = useCallback(() => {
    const idx = DENSITY_ORDER.indexOf(density);
    changeDensity(DENSITY_ORDER[(idx + 1) % DENSITY_ORDER.length]);
  }, [density, changeDensity]);

  const loadFeed = useCallback(
    async (offset = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const params = new URLSearchParams();
        if (filters.folderId) params.set("folder_id", String(filters.folderId));
        if (filters.tag) params.set("tag", filters.tag);
        if (filters.viewed !== null) params.set("viewed", String(filters.viewed));
        if (filters.favorite !== null) params.set("favorite", String(filters.favorite));
        if (filters.untagged !== null) params.set("untagged", String(filters.untagged));
        if (filters.minSaves !== null) params.set("min_saves", String(filters.minSaves));
        if (filters.needsAttention !== null) {
          params.set("needs_attention", String(filters.needsAttention));
        }
        if (filters.mediaMode !== null) params.set("media_mode", filters.mediaMode);
        params.set("limit", String(PAGE_SIZE));
        params.set("offset", String(offset));

        const query = filters.q.trim();
        let page: VideoPage;
        if (query) {
          params.set("q", query);
          const resp = await api.get<SearchResponse>(`/api/search?${params.toString()}`);
          setSearchMode(resp.mode);
          page = { items: resp.items.map((h) => h.video), total: resp.total };
        } else {
          params.set("sort", filters.sort);
          params.set("order", filters.order);
          setSearchMode(null);
          page = await api.get<VideoPage>(`/api/videos?${params.toString()}`);
        }

        setFeed((prev) =>
          append
            ? {
                items: [
                  ...prev.items,
                  ...page.items.filter((v) => !prev.items.some((p) => p.id === v.id)),
                ],
                total: page.total,
              }
            : page,
        );
        setAuthError(null);
        setFeedError(null);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setAuthError(error.message);
        } else {
          setFeedError(error instanceof Error ? error.message : "не удалось загрузить ленту");
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [filters],
  );

  const loadMeta = useCallback(async () => {
    try {
      const [f, t, a, i, c] = await Promise.all([
        api.get<Folder[]>("/api/folders"),
        api.get<Tag[]>("/api/tags"),
        api.get<AiStatus>("/api/system/ai"),
        api.get<InboxItem[]>("/api/inbox?limit=20"),
        api.get<VideoCounts>("/api/videos/counts"),
      ]);
      setFolders(f);
      setTags(t);
      setAiStatus(a);
      setInbox(i);
      setCounts(c);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setAuthError(error.message);
      }
    }
  }, []);

  const refreshAll = useCallback(() => {
    void loadFeed(0, false);
    void loadMeta();
  }, [loadFeed, loadMeta]);

  const loadFeedRef = useRef(loadFeed);
  const loadMetaRef = useRef(loadMeta);
  const selectedIdRef = useRef<number | null>(null);
  loadFeedRef.current = loadFeed;
  loadMetaRef.current = loadMeta;
  selectedIdRef.current = selected?.id ?? null;

  useEffect(() => {
    if (!tokenReady) return;
    void loadFeed(0, false);
  }, [tokenReady, tokenVersion, loadFeed]);

  useEffect(() => {
    if (!tokenReady || authError) return;
    void loadMeta();
    const source = new EventSource(`/api/events?token=${encodeURIComponent(getToken())}`);
    source.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as {
          kind: string;
          video_id?: number;
          status?: string;
        };
        if (data.kind === "video" || data.kind === "inbox" || data.kind === "import") {
          void loadFeedRef.current(0, false);
          void loadMetaRef.current();
          if (data.kind === "video" && data.video_id && data.video_id === selectedIdRef.current) {
            if (data.status === "deleted") {
              setSelected(null);
            } else {
              void api
                .get<VideoDetail>(`/api/videos/${data.video_id}`)
                .then((detail) => setSelected(detail))
                .catch(() => {
                  /* карточка могла быть удалена */
                });
            }
          }
        }
      } catch {
        /* не-json кадр (ping) */
      }
    };
    return () => source.close();
  }, [tokenReady, authError, tokenVersion, loadMeta]);

  const copyUrl = useCallback(
    (url: string) => {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(url).then(
          () => pushToast("Ссылка скопирована", { kind: "ok" }),
          () => pushToast("Не удалось скопировать ссылку", { kind: "error" }),
        );
      } else {
        pushToast("Буфер обмена недоступен", { kind: "error" });
      }
    },
    [pushToast],
  );

  const addLinkQuick = useCallback(
    async (url: string) => {
      try {
        const resp = await api.post<{ result: string; video_id: number | null }>("/api/inbox", {
          text: url,
          source: "web",
        });
        pushToast(
          resp.result === "exists"
            ? `Уже в библиотеке (#${resp.video_id}, счётчик +1)`
            : `Ссылка сохранена (#${resp.video_id})`,
          { kind: "ok" },
        );
        refreshAll();
      } catch (err) {
        pushToast(err instanceof Error ? err.message : "ошибка сохранения", { kind: "error" });
      }
    },
    [pushToast, refreshAll],
  );

  const handleQuickPatch = useCallback(
    async (id: number, body: Record<string, unknown>) => {
      setFeed((prev) => ({
        ...prev,
        items: prev.items.map((item) => (item.id === id ? { ...item, ...body } : item)),
      }));
      try {
        const updated = await api.patch<VideoDetail>(`/api/videos/${id}`, body);
        setFeed((prev) => ({
          ...prev,
          items: prev.items.map((item) => (item.id === id ? { ...item, ...updated } : item)),
        }));
        if ("folder_ids" in body) {
          pushToast("Папка обновлена", { kind: "ok" });
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : "ошибка обновления", { kind: "error" });
        void loadFeed(0, false);
      }
    },
    [loadFeed, pushToast],
  );

  const handleDeleteVideo = useCallback(
    async (id: number) => {
      try {
        await api.delete(`/api/videos/${id}`);
        setSelected((cur) => (cur?.id === id ? null : cur));
        setFeed((prev) => ({
          items: prev.items.filter((v) => v.id !== id),
          total: Math.max(0, prev.total - 1),
        }));
        pushToast("Видео перемещено в корзину", {
          kind: "info",
          actionLabel: "Отменить",
          onAction: () => {
            void api
              .post(`/api/videos/${id}/restore`, {})
              .then(() => {
                pushToast("Видео восстановлено", { kind: "ok" });
                refreshAll();
              })
              .catch(() => {
                pushToast("Не удалось восстановить", { kind: "error" });
              });
          },
        });
      } catch (err) {
        pushToast(err instanceof Error ? err.message : "ошибка удаления", { kind: "error" });
      }
    },
    [pushToast, refreshAll],
  );

  const handleImportFile = useCallback(
    async (file: File) => {
      const form = new FormData();
      form.append("file", file);
      try {
        const summary = await api.upload<{ added: number; duplicates: number; links_found: number }>(
          "/api/system/import/data-export",
          form,
        );
        pushToast(
          `Импорт: найдено ${summary.links_found}, новых ${summary.added}, дублей ${summary.duplicates}`,
          { kind: "ok", ms: 5000 },
        );
        refreshAll();
      } catch (err) {
        pushToast(err instanceof Error ? err.message : "ошибка импорта", { kind: "error" });
      }
    },
    [pushToast, refreshAll],
  );

  const handleExport = useCallback(async () => {
    try {
      const data = await api.get<Record<string, unknown>>("/api/system/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `toklib-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast("Экспорт сохранён в JSON", { kind: "ok" });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "ошибка экспорта", { kind: "error" });
    }
  }, [pushToast]);

  const openVideo = useCallback(async (id: number) => {
    try {
      const detail = await api.get<VideoDetail>(`/api/videos/${id}`);
      setSelected(detail);
      if (!detail.viewed) {
        const updated = await api.patch<VideoDetail>(`/api/videos/${id}`, { viewed: true });
        setSelected(updated);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setAuthError(error.message);
      } else {
        setFeedError(error instanceof Error ? error.message : "не удалось открыть карточку");
      }
    }
  }, []);

  // Global keyboard shortcuts & instant TikTok link paste
  useEffect(() => {
    if (!tokenReady || authError) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }

      if (selected || paletteOpen || shortcutsOpen) return;

      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "/") {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        inboxInputRef.current?.focus();
      } else if (e.key.toLowerCase() === "v") {
        e.preventDefault();
        cycleDensity();
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        refreshAll();
        pushToast("Лента обновлена", { kind: "info", ms: 1600 });
      } else if (e.key === "1") {
        setFilters(emptyFilters);
      } else if (e.key === "2") {
        setFilters((f) => ({ ...f, viewed: f.viewed === false ? null : false }));
      } else if (e.key === "3") {
        setFilters((f) => ({ ...f, favorite: f.favorite === true ? null : true }));
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (selected || paletteOpen) return;
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (typing) return;
      const text = e.clipboardData?.getData("text")?.trim() ?? "";
      if (text.includes("tiktok.com")) {
        e.preventDefault();
        void addLinkQuick(text);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("paste", onPaste);
    };
  }, [tokenReady, authError, selected, paletteOpen, shortcutsOpen, cycleDensity, refreshAll, pushToast, addLinkQuick]);

  const smartCollections = [...BUILTIN_SMART_COLLECTIONS, ...customSmart];

  const selectSmart = useCallback((col: SmartCollection) => {
    setFilters({ ...emptyFilters, ...col.filters, smartId: col.id });
  }, []);

  const deleteSmart = useCallback(
    (id: string) => {
      setCustomSmart((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (typeof window !== "undefined") {
          localStorage.setItem(SMART_STORAGE_KEY, JSON.stringify(next));
        }
        return next;
      });
      setFilters((cur) => (cur.smartId === id ? emptyFilters : cur));
      pushToast("Коллекция удалена", { kind: "info" });
    },
    [pushToast],
  );

  const saveCurrentSmart = (e: React.FormEvent) => {
    e.preventDefault();
    const name = smartName.trim();
    if (!name) return;
    const savedFilters: Partial<Filters> = {};
    if (filters.folderId !== null) savedFilters.folderId = filters.folderId;
    if (filters.tag) savedFilters.tag = filters.tag;
    if (filters.viewed !== null) savedFilters.viewed = filters.viewed;
    if (filters.favorite !== null) savedFilters.favorite = filters.favorite;
    if (filters.untagged !== null) savedFilters.untagged = filters.untagged;
    if (filters.minSaves !== null) savedFilters.minSaves = filters.minSaves;
    if (filters.needsAttention !== null) savedFilters.needsAttention = filters.needsAttention;
    if (filters.mediaMode !== null) savedFilters.mediaMode = filters.mediaMode;
    if (filters.q.trim()) savedFilters.q = filters.q.trim();
    savedFilters.sort = filters.sort;
    savedFilters.order = filters.order;

    const newCol: SmartCollection = {
      id: `custom-${Date.now()}`,
      name,
      icon: "custom",
      filters: savedFilters,
    };
    const next = [...customSmart, newCol];
    setCustomSmart(next);
    if (typeof window !== "undefined") {
      localStorage.setItem(SMART_STORAGE_KEY, JSON.stringify(next));
    }
    setFilters({ ...filters, smartId: newCol.id });
    setSmartName("");
    setSavingSmart(false);
    pushToast(`Коллекция «${name}» сохранена`, { kind: "ok" });
  };

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }, [installPrompt]);

  const activeFolder = folders.find((f) => f.id === filters.folderId) ?? null;
  const hasCustomFilter = Boolean(
    filters.q ||
      filters.folderId ||
      filters.tag ||
      filters.viewed !== null ||
      filters.favorite !== null ||
      filters.untagged !== null ||
      filters.minSaves !== null ||
      filters.needsAttention !== null ||
      filters.mediaMode !== null,
  );
  const canSaveSmart = hasCustomFilter && !filters.smartId;

  useEffect(() => {
    if (!tokenReady || authError || !pendingShare) return;
    const text = pendingShare;
    setPendingShare(null);
    void api
      .post<{ result: string; video_id: number | null }>("/api/inbox", {
        text,
        source: "share",
      })
      .then((resp) => {
        pushToast(
          resp.result === "exists"
            ? `Уже в библиотеке (#${resp.video_id}, счётчик +1)`
            : `Получено из Share (#${resp.video_id})`,
          { kind: "ok" },
        );
        refreshAll();
      })
      .catch((err) => {
        pushToast(err instanceof Error ? err.message : "ошибка сохранения share-ссылки", {
          kind: "error",
        });
      });
  }, [tokenReady, authError, pendingShare, pushToast, refreshAll]);
  const selectedIndex = selected ? feed.items.findIndex((v) => v.id === selected.id) : -1;
  const hasPrev = selectedIndex > 0;
  const hasNext = selectedIndex >= 0 && selectedIndex < feed.items.length - 1;

  if (tokenReady && authError) {
    return (
      <main className="token-gate">
        <div className="token-brand">
          <IconBrand size={28} />
          <h1>TokLib</h1>
        </div>
        <p className="muted">
          Введите токен доступа (<code>TOKLIB_TOKEN</code> сервера)
        </p>
        <p className="error-text">{authError}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setToken(tokenInput.trim());
            setTokenInput("");
            setAuthError(null);
            setFeedError(null);
            setTokenVersion((v) => v + 1);
          }}
        >
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="токен"
            autoFocus
          />
          <button type="submit" className="btn-primary">
            Войти
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="app">
      <Sidebar
        folders={folders}
        tags={tags}
        aiStatus={aiStatus}
        inbox={inbox}
        counts={counts}
        smartCollections={smartCollections}
        filters={filters}
        onFilters={setFilters}
        onSelectSmart={selectSmart}
        onDeleteSmart={deleteSmart}
        onChanged={refreshAll}
        onChangeToken={() => {
          clearToken();
          setFeed({ items: [], total: 0 });
          setAuthError("Введите новый токен доступа");
        }}
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onImportFile={(file) => void handleImportFile(file)}
        onExport={() => void handleExport()}
        canInstallPwa={Boolean(installPrompt)}
        onInstallPwa={() => void handleInstallPwa()}
        importInputRef={importInputRef}
      />
      <section className="content">
        <InboxForm
          inputRef={inboxInputRef}
          onAdded={(msg) => {
            if (msg) pushToast(msg, { kind: "ok" });
            refreshAll();
          }}
        />
        <div className="feed-header">
          <div className="feed-title">
            <h2>
              Библиотека <span className="feed-count mono">{feed.total}</span>
            </h2>
            {filters.q && (
              <button
                type="button"
                className="chip"
                onClick={() => setFilters({ ...filters, q: "" })}
              >
                <span>
                  поиск: {filters.q}
                  {searchMode ? ` (${searchMode})` : ""}
                </span>
                <IconX size={12} />
              </button>
            )}
            {activeFolder && (
              <button
                type="button"
                className="chip"
                onClick={() => setFilters({ ...filters, folderId: null })}
              >
                <span>папка: {activeFolder.name}</span>
                <IconX size={12} />
              </button>
            )}
            {filters.tag && (
              <button
                type="button"
                className="chip"
                onClick={() => setFilters({ ...filters, tag: null })}
              >
                <span>тег: {filters.tag}</span>
                <IconX size={12} />
              </button>
            )}
            {filters.viewed === false && (
              <button
                type="button"
                className="chip"
                onClick={() => setFilters({ ...filters, viewed: null })}
              >
                <span>непросмотренные</span>
                <IconX size={12} />
              </button>
            )}
            {filters.favorite === true && (
              <button
                type="button"
                className="chip"
                onClick={() => setFilters({ ...filters, favorite: null, smartId: null })}
              >
                <span>избранное</span>
                <IconX size={12} />
              </button>
            )}
            {filters.untagged === true && (
              <button
                type="button"
                className="chip"
                onClick={() => setFilters({ ...filters, untagged: null, smartId: null })}
              >
                <span>без тегов</span>
                <IconX size={12} />
              </button>
            )}
            {filters.minSaves !== null && (
              <button
                type="button"
                className="chip"
                onClick={() => setFilters({ ...filters, minSaves: null, smartId: null })}
              >
                <span>сохранено ×{filters.minSaves}+</span>
                <IconX size={12} />
              </button>
            )}
            {filters.needsAttention === true && (
              <button
                type="button"
                className="chip"
                onClick={() => setFilters({ ...filters, needsAttention: null, smartId: null })}
              >
                <span>требуют внимания</span>
                <IconX size={12} />
              </button>
            )}
            {filters.mediaMode && (
              <button
                type="button"
                className="chip"
                onClick={() => setFilters({ ...filters, mediaMode: null, smartId: null })}
              >
                <span>медиа: {filters.mediaMode}</span>
                <IconX size={12} />
              </button>
            )}
            {canSaveSmart && (
              <div className="save-collection-wrap">
                {savingSmart ? (
                  <form className="inline-tag-form" onSubmit={saveCurrentSmart}>
                    <input
                      value={smartName}
                      onChange={(e) => setSmartName(e.target.value)}
                      placeholder="Название коллекции"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setSavingSmart(false);
                      }}
                    />
                    <button type="submit" disabled={!smartName.trim()}>
                      OK
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="save-collection-btn"
                    onClick={() => {
                      const parts: string[] = [];
                      if (filters.favorite) parts.push("Избранное");
                      if (filters.viewed === false) parts.push("Новые");
                      if (filters.tag) parts.push(filters.tag);
                      if (activeFolder) parts.push(activeFolder.name);
                      if (filters.q) parts.push(filters.q);
                      setSmartName(parts.join(" · ") || "Моя коллекция");
                      setSavingSmart(true);
                    }}
                  >
                    <IconBookmark size={12} />
                    <span>Сохранить коллекцию</span>
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="feed-controls">
            <div className="density-switch" role="group" aria-label="Вид ленты">
              <button
                type="button"
                className={density === "gallery" ? "active" : ""}
                title="Галерея"
                aria-label="Галерея"
                onClick={() => changeDensity("gallery")}
              >
                <IconGrid size={14} />
              </button>
              <button
                type="button"
                className={density === "compact" ? "active" : ""}
                title="Компактная сетка"
                aria-label="Компактная сетка"
                onClick={() => changeDensity("compact")}
              >
                <IconLayoutCompact size={14} />
              </button>
              <button
                type="button"
                className={density === "list" ? "active" : ""}
                title="Список"
                aria-label="Список"
                onClick={() => changeDensity("list")}
              >
                <IconRows size={14} />
              </button>
            </div>
            {!filters.q && (
              <select
                className="sort-select"
                aria-label="Сортировка"
                value={filters.sort}
                onChange={(e) =>
                  setFilters({
                    ...filters,
                    sort: e.target.value as Filters["sort"],
                  })
                }
              >
                <option value="saved_at">По дате сохранения</option>
                <option value="published_at">По дате публикации</option>
                <option value="duration">По длительности</option>
                <option value="save_count">По числу сохранений</option>
              </select>
            )}
          </div>
        </div>

        {feedError && <p className="error-banner">Ошибка загрузки: {feedError}</p>}

        {loading && feed.items.length === 0 ? (
          <p className="muted empty">Загрузка…</p>
        ) : (
          <>
            <div className={`grid density-${density}`}>
              {feed.items.map((video) => (
                <VideoCard
                  key={video.id}
                  video={video}
                  density={density}
                  folders={folders}
                  onOpen={() => void openVideo(video.id)}
                  onQuickPatch={(id, body) => void handleQuickPatch(id, body)}
                  onCopyUrl={copyUrl}
                />
              ))}
            </div>
            {feed.items.length < feed.total && (
              <div className="load-more">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadFeed(feed.items.length, true)}
                >
                  {loadingMore ? "Загрузка…" : `Загрузить ещё (${feed.total - feed.items.length})`}
                </button>
              </div>
            )}
            {!feedError && feed.items.length === 0 && (
              <p className="muted empty">
                {hasCustomFilter
                  ? "По текущим фильтрам ничего не найдено"
                  : "Библиотека пуста. Нажмите N или вставьте ссылку TikTok — карточка появится здесь"}
              </p>
            )}
          </>
        )}
      </section>

      {selected && (
        <VideoModal
          video={selected}
          folders={folders}
          tags={tags}
          hasPrev={hasPrev}
          hasNext={hasNext}
          positionLabel={selectedIndex >= 0 ? `${selectedIndex + 1} / ${feed.items.length}` : undefined}
          onPrev={() => {
            if (hasPrev) void openVideo(feed.items[selectedIndex - 1].id);
          }}
          onNext={() => {
            if (hasNext) void openVideo(feed.items[selectedIndex + 1].id);
          }}
          onClose={() => {
            setSelected(null);
            refreshAll();
          }}
          onChanged={(detail) => setSelected(detail)}
          onDelete={handleDeleteVideo}
          onCopyUrl={copyUrl}
          onTagsUpdated={() => void loadMeta()}
        />
      )}

      {paletteOpen && (
        <CommandPalette
          folders={folders}
          tags={tags}
          smartCollections={smartCollections}
          filters={filters}
          onClose={() => setPaletteOpen(false)}
          onFilters={setFilters}
          onSelectSmart={selectSmart}
          onSearch={(q) => setFilters({ ...filters, q, smartId: null })}
          onAddLink={(url) => void addLinkQuick(url)}
          onFocusInbox={() => inboxInputRef.current?.focus()}
          onCycleDensity={cycleDensity}
          onRefresh={() => {
            refreshAll();
            pushToast("Лента обновлена", { kind: "info", ms: 1600 });
          }}
          onTriggerImport={() => importInputRef.current?.click()}
          onExport={() => void handleExport()}
          onChangeToken={() => {
            clearToken();
            setFeed({ items: [], total: 0 });
            setAuthError("Введите новый токен доступа");
          }}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          canInstallPwa={Boolean(installPrompt)}
          onInstallPwa={() => void handleInstallPwa()}
        />
      )}

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </main>
  );
}
