"use client";

import { useEffect } from "react";
import { IconX } from "./Icons";

const GLOBAL_SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["Ctrl", "K"], label: "Командная палитра" },
  { keys: ["/"], label: "Быстрый поиск и команды" },
  { keys: ["N"], label: "Добавить ссылку TikTok" },
  { keys: ["Ctrl", "V"], label: "Вставить ссылку из буфера" },
  { keys: ["1"], label: "Все видео" },
  { keys: ["2"], label: "Непросмотренные" },
  { keys: ["3"], label: "Избранное" },
  { keys: ["V"], label: "Переключить вид ленты" },
  { keys: ["R"], label: "Обновить библиотеку" },
  { keys: ["?"], label: "Эта справка" },
];

const MODAL_SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["←", "→"], label: "Предыдущее / следующее видео" },
  { keys: ["J", "K"], label: "Вперёд / назад по ленте" },
  { keys: ["F"], label: "Добавить в избранное" },
  { keys: ["E"], label: "Отметить просмотренным" },
  { keys: ["C"], label: "Копировать ссылку" },
  { keys: ["A"], label: "Запустить AI-анализ" },
  { keys: ["Del"], label: "Удалить в корзину с отменой" },
  { keys: ["Esc"], label: "Закрыть окно" },
];

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="shortcuts-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Горячие клавиши"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shortcuts-head">
          <h2>Горячие клавиши</h2>
          <button
            type="button"
            className="modal-close-inline"
            aria-label="Закрыть"
            onClick={onClose}
          >
            <IconX size={16} />
          </button>
        </div>
        <div className="shortcuts-grid">
          <section>
            <h3>Библиотека</h3>
            <ul>
              {GLOBAL_SHORTCUTS.map((row) => (
                <li key={row.label}>
                  <span>{row.label}</span>
                  <span className="kbd-group">
                    {row.keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3>Просмотр видео</h3>
            <ul>
              {MODAL_SHORTCUTS.map((row) => (
                <li key={row.label}>
                  <span>{row.label}</span>
                  <span className="kbd-group">
                    {row.keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
