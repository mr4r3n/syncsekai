"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Search, FlaskConical, CornerDownLeft } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";
import { useModalA11y } from "./useModalA11y";
import { ScrobbleTesterModal } from "./ScrobbleTesterModal";
import { getNavItems } from "./Sidebar";

interface CommandPaletteProps {
  role: string;
  /** Pages the user may open (the demo only covers a few). */
  allowPage?: (href: string) => boolean;
  /** Goes to a page through the sidebar's navigation (asks first if there are unsaved changes). */
  navigate: (href: string) => void;
}

type Command = {
  id: string;
  label: string;
  hint?: string;
  icon: React.ElementType;
  run: () => void;
};

/** Ctrl+K / ⌘K from anywhere in the panel: jump to a page, search the catalog or test a title. */
export function CommandPalette({
  role,
  allowPage = () => true,
  navigate,
}: CommandPaletteProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [tester, setTester] = useState(false);
  const close = () => setOpen(false);
  const { dialogProps } = useModalA11y(open, close, "command-palette-title");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
    }
  }, [open]);

  const commands = useMemo<Command[]>(() => {
    const q = query.trim().toLowerCase();
    const pages: Command[] = getNavItems(t, role).flatMap((group) =>
      group.items
        .filter(
          (item) =>
            allowPage(item.href) &&
            (!q || item.label.toLowerCase().includes(q)),
        )
        .map((item) => ({
          id: item.href,
          label: item.label,
          hint: group.section,
          icon: item.icon,
          run: () => navigate(item.href),
        })),
    );
    const actions: Command[] = [];
    if (q) {
      actions.push({
        id: "search",
        label: t("commandPalette.searchCatalog", { query: query.trim() }),
        icon: Search,
        run: () => {
          navigate(`/catalog?q=${encodeURIComponent(query.trim())}`);
          // Already on the catalog: the page does not remount, so it is told directly.
          window.dispatchEvent(
            new CustomEvent("syncsekai:catalog-search", {
              detail: query.trim(),
            }),
          );
        },
      });
    }
    if (!q || t("commandPalette.testTitle").toLowerCase().includes(q)) {
      actions.push({
        id: "test",
        label: t("commandPalette.testTitle"),
        icon: FlaskConical,
        run: () => setTester(true),
      });
    }
    return [...actions, ...pages];
  }, [query, t, role, allowPage, navigate]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    close();
    c.run();
  };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = commands.length || 1;
      setActive((a) => (a + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(commands[active]);
    }
  };

  return (
    <>
      {open &&
        // On <body>: the announcement banner and the top bar would otherwise sit above it.
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-start justify-center p-4 pt-[12vh] bg-black/60 backdrop-blur-sm"
            onMouseDown={(e) => e.target === e.currentTarget && close()}
          >
            <div
              {...dialogProps}
              className="w-full max-w-lg rounded-[var(--radius-lg,10px)] border border-[var(--glass-border)] bg-[var(--bg-app)] shadow-[var(--glass-shadow-lg)] text-[var(--text-primary)] overflow-hidden outline-none"
            >
              <h2 id="command-palette-title" className="sr-only">
                {t("commandPalette.title")}
              </h2>
              <div className="flex items-center gap-2 px-4 border-b border-[var(--glass-border)]">
                <Search
                  className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                  aria-hidden="true"
                />
                <input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={onInputKey}
                  placeholder={t("commandPalette.placeholder")}
                  aria-label={t("commandPalette.placeholder")}
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="command-palette-list"
                  aria-activedescendant={
                    commands[active] ? `cmd-${commands[active].id}` : undefined
                  }
                  className="flex-1 bg-transparent py-3.5 text-sm outline-none placeholder:text-[var(--text-muted)]"
                />
                <kbd className="text-[10px] font-mono text-[var(--text-muted)] border border-[var(--glass-border)] rounded px-1.5 py-0.5">
                  Esc
                </kbd>
              </div>
              <ul
                id="command-palette-list"
                role="listbox"
                className="max-h-[50vh] overflow-y-auto p-1.5"
              >
                {commands.length === 0 && (
                  <li className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                    {t("commandPalette.empty")}
                  </li>
                )}
                {commands.map((c, i) => (
                  <li
                    key={c.id}
                    id={`cmd-${c.id}`}
                    role="option"
                    aria-selected={i === active}
                    onMouseMove={() => setActive(i)}
                    onClick={() => run(c)}
                    className={`flex items-center gap-3 px-3 py-2 rounded-[6px] text-sm cursor-pointer ${
                      i === active
                        ? "bg-[var(--nav-active-bg)] text-[var(--nav-active-text)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    <c.icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="flex-1 truncate">{c.label}</span>
                    {c.hint && (
                      <span className="text-[10px] font-mono uppercase text-[var(--text-muted)] truncate">
                        {c.hint}
                      </span>
                    )}
                    {i === active && (
                      <CornerDownLeft
                        className="w-3.5 h-3.5 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>,
          document.body,
        )}
      {tester && (
        <ScrobbleTesterModal
          isOpen={tester}
          onClose={() => setTester(false)}
          onSuccess={() => setTester(false)}
        />
      )}
    </>
  );
}
