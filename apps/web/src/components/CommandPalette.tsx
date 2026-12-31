"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Filters, Folder, SmartCollection, Tag } from "@/lib/types";
import {
  IconAlert,
  IconBookmark,
  IconDownload,
  IconEyeOff,
  IconFolder,
  IconGrid,
  IconHardDrive,
  IconInbox,
  IconKey,
  IconKeyboard,
  IconLayers,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSmartphone,
  IconStar,
  IconTag,
  IconUpload,
} from "./Icons";

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette({
  folders,
  tags,
  smartCollections,
  filters,
  onClose,
  onFilters,
  onSelectSmart,
  onSearch,
  onAddLink,
  onFocusInbox,
  onCycleDensity,
  onRefresh,
  onTriggerImport,
  onExport,
  onChangeToken,
  onOpenShortcuts,
  canInstallPwa = false,
  onInstallPwa,
}: {
  folders: Folder[];
  tags: Tag[];
  smartCollections: SmartCollection[];
  filters: Filters;
  onClose: () => void;
  onFilters: (f: Filters) => void;
  onSelectSmart: (col: SmartCollection) => void;
  onSearch: (q: string) => void;
  onAddLink: (url: string) => void;
  onFocusInbox: () => void;
  onCycleDensity: () => void;
  onRefresh: () => void;
  onTriggerImport: () => void;
  onExport: () => void;
  onChangeToken: () => void;
  onOpenShortcuts: () => void;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const folderLabelMap = useMemo(() => {
    const byId = new Map<number, Folder>();
    for (const f of folders) byId.set(f.id, f);
    const out = new Map<number, string>();
    for (const f of folders) {
      const parent = f.parent_id != null ? byId.get(f.parent_id) : undefined;
      out.set(f.id, parent ? `${parent.name} / ${f.name}` : f.name);
    }
    return out;
  }, [folders]);

  const items = useMemo<PaletteItem[]>(() => {
    const trimmed = query.trim();
    const lowered = trimmed.toLowerCase();
    const list: PaletteItem[] = [];

    if (trimmed.includes("tiktok.com")) {
      list.push({
        id: "add-url",
        group: "Быстрое действие",
        label: `Сохранить ссылку в библиотеку`,
        hint: trimmed,
        shortcut: "Enter",
        icon: <IconPlus size={15} />,
        run: () => onAddLink(trimmed),
      });
    }

    if (trimmed) {
      list.push({
        id: "search-query",
        group: "Поиск",
        label: `Искать «${trimmed}»`,
        hint: "FTS / гибрид",
        shortcut: "Enter",
        icon: <IconSearch size={15} />,
        run: () => onSearch(trimmed),
      });
    }

    const baseItems: PaletteItem[] = [
      {
        id: "nav-all",
        group: "Навигация",
        label: "Все видео",
        shortcut: "1",
        icon: <IconInbox size={15} />,
        run: () =>
          onFilters({
            ...filters,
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
          }),
      },
      {
        id: "nav-unread",
        group: "Навигация",
        label: "Непросмотренные",
        shortcut: "2",
        icon: <IconEyeOff size={15} />,
        run: () => onFilters({ ...filters, viewed: false }),
      },
      {
        id: "nav-fav",
        group: "Навигация",
        label: "Избранное",
        shortcut: "3",
        icon: <IconStar size={15} />,
        run: () => onFilters({ ...filters, favorite: true }),
      },
      {
        id: "act-add",
        group: "Действия",
        label: "Добавить ссылку TikTok",
        shortcut: "N",
        icon: <IconPlus size={15} />,
        run: onFocusInbox,
      },
      {
        id: "act-density",
        group: "Действия",
        label: "Переключить вид ленты",
        shortcut: "V",
        icon: <IconGrid size={15} />,
        run: onCycleDensity,
      },
      {
        id: "act-refresh",
        group: "Действия",
        label: "Обновить библиотеку",
        shortcut: "R",
        icon: <IconRefresh size={15} />,
        run: onRefresh,
      },
      {
        id: "act-import",
        group: "Действия",
        label: "Импорт архива TikTok (JSON/TXT)",
        icon: <IconUpload size={15} />,
        run: onTriggerImport,
      },
      {
        id: "act-export",
        group: "Действия",
        label: "Экспорт библиотеки (JSON)",
        icon: <IconDownload size={15} />,
        run: onExport,
      },
      {
        id: "act-shortcuts",
        group: "Действия",
        label: "Горячие клавиши",
        shortcut: "?",
        icon: <IconKeyboard size={15} />,
        run: onOpenShortcuts,
      },
      {
        id: "act-token",
        group: "Действия",
        label: "Сменить токен доступа",
        icon: <IconKey size={15} />,
        run: onChangeToken,
      },
    ];

    for (const col of smartCollections) {
      const icon =
        col.icon === "repeat" ? (
          <IconLayers size={15} />
        ) : col.icon === "untagged" ? (
          <IconTag size={15} />
        ) : col.icon === "attention" ? (
          <IconAlert size={15} />
        ) : col.icon === "file" ? (
          <IconHardDrive size={15} />
        ) : (
          <IconBookmark size={15} />
        );
      baseItems.push({
        id: `smart-${col.id}`,
        group: "Умные коллекции",
        label: col.name,
        icon,
        run: () => onSelectSmart(col),
      });
    }

    if (canInstallPwa && onInstallPwa) {
      baseItems.push({
        id: "act-pwa-install",
        group: "Действия",
        label: "Установить приложение (PWA)",
        icon: <IconSmartphone size={15} />,
        run: onInstallPwa,
      });
    }

    for (const folder of folders) {
      baseItems.push({
        id: `folder-${folder.id}`,
        group: "Папки",
        label: folderLabelMap.get(folder.id) ?? folder.name,
        icon: <IconFolder size={15} />,
        run: () => onFilters({ ...filters, folderId: folder.id }),
      });
    }

    for (const tag of tags.slice(0, 20)) {
      baseItems.push({
        id: `tag-${tag.id}`,
        group: "Теги",
        label: tag.name,
        hint: tag.video_count ? `${tag.video_count}` : undefined,
        icon: <IconTag size={15} />,
        run: () => onFilters({ ...filters, tag: tag.name }),
      });
    }

    const filtered = lowered
      ? baseItems.filter(
          (item) =>
            item.label.toLowerCase().includes(lowered) ||
            item.group.toLowerCase().includes(lowered),
        )
      : baseItems;

    return [...list, ...filtered];
  }, [
    query,
    folders,
    tags,
    smartCollections,
    filters,
    folderLabelMap,
    onFilters,
    onSelectSmart,
    onSearch,
    onAddLink,
    onFocusInbox,
    onCycleDensity,
    onRefresh,
    onTriggerImport,
    onExport,
    onOpenShortcuts,
    onChangeToken,
    canInstallPwa,
    onInstallPwa,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const execute = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, items.length - 1)));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      execute(items[activeIndex]);
    }
  };

  const grouped = useMemo(() => {
    const map = new Map<string, { item: PaletteItem; index: number }[]>();
    items.forEach((item, index) => {
      const bucket = map.get(item.group) ?? [];
      bucket.push({ item, index });
      map.set(item.group, bucket);
    });
    return Array.from(map.entries());
  }, [items]);

  return (
    <div className="modal-backdrop palette-backdrop" onClick={onClose}>
      <div
        className="cmd-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Командная палитра"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="cmd-input-row">
          <IconSearch size={16} className="cmd-search-icon" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск, команда, папка или ссылка TikTok"
          />
          <kbd>Esc</kbd>
        </div>
        <div className="cmd-list">
          {grouped.map(([group, entries]) => (
            <div key={group} className="cmd-group">
              <div className="cmd-group-title">{group}</div>
              {entries.map(({ item, index }) => (
                <button
                  type="button"
                  key={item.id}
                  className={`cmd-item ${index === activeIndex ? "active" : ""}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => execute(item)}
                >
                  <span className="cmd-item-icon">{item.icon}</span>
                  <span className="cmd-item-label">{item.label}</span>
                  {item.hint && <span className="cmd-item-hint">{item.hint}</span>}
                  {item.shortcut && <kbd>{item.shortcut}</kbd>}
                </button>
              ))}
            </div>
          ))}
          {items.length === 0 && <p className="cmd-empty">Ничего не найдено</p>}
        </div>
      </div>
    </div>
  );
}
