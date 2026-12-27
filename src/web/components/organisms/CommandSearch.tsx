import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { useResource } from "@/hooks/use-resource";
import { useI18n } from "@/i18n";
import type { TranslationKey } from "@/i18n/en";
import {
  type AccountView,
  type BankView,
  type CardView,
  type CategoryView,
  type SettingItemView,
  type SubscriptionView,
  type TransactionRowView,
  api,
} from "@/lib/api";
import { useRefreshCount } from "@/lib/catalog-events";
import { HEADER_ACTION_IDS, focusAfterHeaderAction } from "@/lib/header-actions";
import { matchesSearch } from "@/lib/search";
import { cn } from "@/lib/utils";
import type { WebModule } from "@/modules/registry";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Command as CommandPrimitive } from "cmdk";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Building2,
  CreditCard,
  Landmark,
  Repeat,
  Search,
  Settings,
  Tag,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ComponentType, type ReactNode, useEffect, useState } from "react";

const OPEN_EASE = [0.2, 0.4, 0.2, 1] as const;
const OPEN_TRANSITION = { duration: 0.2, ease: OPEN_EASE };
const MOVEMENT_QUERY_MIN_LENGTH = 2;
const MOVEMENT_SEARCH_DELAY_MS = 200;
const RESULTS_PER_GROUP = 5;

const MOVEMENT_ICONS = {
  Income: ArrowDownLeft,
  RealExpense: ArrowUpRight,
  Transfer: ArrowLeftRight,
  ReconciliationAdjustment: ArrowLeftRight,
} as const;

export interface CommandSearchProps {
  modules: WebModule[];
  onOpenMovement: (transactionId: string) => void;
  onOpenSetting: (settingKey: string) => void;
}

export function CommandSearch({ modules, onOpenMovement, onOpenSetting }: CommandSearchProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  useToggleShortcut(setOpen);
  const shortcut = isApplePlatform() ? "⌘K" : "Ctrl K";

  const run = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <>
      <Button
        id={HEADER_ACTION_IDS.search}
        variant="outline"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K Meta+K"
        aria-haspopup="dialog"
        className="h-11 w-11 justify-start gap-2 px-2.5 font-normal text-muted-foreground md:h-10 md:w-10 @max-md/header:hidden @2xl/header:w-56 @2xl/header:px-3 @4xl/header:w-64"
      >
        <Search aria-hidden="true" />
        <span className="sr-only @2xl/header:not-sr-only">{t("search.trigger")}</span>
        <Kbd aria-hidden="true" className="ml-auto hidden @2xl/header:inline-flex">
          {shortcut}
        </Kbd>
      </Button>
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <AnimatePresence>
          {open && (
            <DialogPrimitive.Portal keepMounted>
              <DialogPrimitive.Backdrop
                className="fixed inset-0 isolate z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs"
                render={
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={OPEN_TRANSITION}
                  />
                }
              />
              <DialogPrimitive.Popup
                finalFocus={focusAfterHeaderAction}
                className="fixed inset-x-0 top-[20dvh] z-50 mx-auto w-[calc(100%-2rem)] max-w-lg overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-none"
                render={
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={OPEN_TRANSITION}
                  />
                }
              >
                <DialogPrimitive.Title className="sr-only">
                  {t("search.title")}
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="sr-only">
                  {t("search.description")}
                </DialogPrimitive.Description>
                <SearchPalette
                  modules={modules}
                  onNavigate={(hash) =>
                    run(() => {
                      window.location.hash = hash;
                    })
                  }
                  onOpenMovement={(id) => run(() => onOpenMovement(id))}
                  onOpenSetting={(key) => run(() => onOpenSetting(key))}
                />
              </DialogPrimitive.Popup>
            </DialogPrimitive.Portal>
          )}
        </AnimatePresence>
      </DialogPrimitive.Root>
    </>
  );
}

interface Catalog {
  accounts: AccountView[];
  banks: BankView[];
  cards: CardView[];
  subscriptions: SubscriptionView[];
  categories: CategoryView[];
  settings: SettingItemView[];
}

const EMPTY_CATALOG: Catalog = {
  accounts: [],
  banks: [],
  cards: [],
  subscriptions: [],
  categories: [],
  settings: [],
};

const itemsOrEmpty = <T,>(request: Promise<{ items: T[] }>) =>
  request.then(({ items }) => items).catch(() => [] as T[]);

async function fetchCatalog(): Promise<Catalog> {
  const [accounts, banks, cards, subscriptions, categories, settings] = await Promise.all([
    itemsOrEmpty(api.getAccounts()),
    itemsOrEmpty(api.getBanks()),
    itemsOrEmpty(api.getCards()),
    itemsOrEmpty(api.getSubscriptions()),
    itemsOrEmpty(api.getCategories()),
    itemsOrEmpty(api.getSettings()),
  ]);
  return { accounts, banks, cards, subscriptions, categories, settings };
}

function useCatalog() {
  return useResource(fetchCatalog, "").data ?? EMPTY_CATALOG;
}

function useMovementSearch(query: string) {
  const [movements, setMovements] = useState<TransactionRowView[]>([]);
  const [searching, setSearching] = useState(false);
  const trimmed = query.trim();
  const refreshCount = useRefreshCount();
  useEffect(() => {
    void refreshCount;
    if (trimmed.length < MOVEMENT_QUERY_MIN_LENGTH) {
      setMovements([]);
      setSearching(false);
      return;
    }
    let current = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      api
        .getTransactions({ q: trimmed, limit: RESULTS_PER_GROUP * 2 })
        .then(({ items }) => current && setMovements(onePerMovement(items, RESULTS_PER_GROUP)))
        .catch(() => current && setMovements([]))
        .finally(() => current && setSearching(false));
    }, MOVEMENT_SEARCH_DELAY_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [trimmed, refreshCount]);
  return { movements, searching };
}

function onePerMovement(rows: TransactionRowView[], limit: number) {
  const seenTransfers = new Set<string>();
  return rows
    .filter((row) => {
      if (!row.transferGroupId) return true;
      if (seenTransfers.has(row.transferGroupId)) return false;
      seenTransfers.add(row.transferGroupId);
      return true;
    })
    .slice(0, limit);
}

interface SearchResult {
  key: string;
  label: string;
  meta?: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>;
  onSelect: () => void;
}

interface SearchPaletteProps {
  modules: WebModule[];
  onNavigate: (hash: string) => void;
  onOpenMovement: (transactionId: string) => void;
  onOpenSetting: (settingKey: string) => void;
}

function SearchPalette({ modules, onNavigate, onOpenMovement, onOpenSetting }: SearchPaletteProps) {
  const { t, money, date, secret } = useI18n();
  const [query, setQuery] = useState("");
  const catalog = useCatalog();
  const { movements, searching } = useMovementSearch(query);
  const hasQuery = query.trim().length > 0;
  const movementsFilter = (filter: string, value: string) =>
    onNavigate(`#/movements?${new URLSearchParams({ [filter]: value })}`);

  const pick = (results: SearchResult[], texts: (result: SearchResult) => string[]) =>
    results
      .filter((result) => matchesSearch(texts(result), query))
      .slice(0, hasQuery ? RESULTS_PER_GROUP : undefined);

  const sections = pick(
    modules
      .flatMap((module) => [module, ...(module.children ?? [])])
      .map((module) => ({
        key: `section:${module.id}`,
        label: t(module.labelKey),
        icon: module.icon,
        onSelect: () => onNavigate(`#/${module.path}`),
      })),
    (result) => [result.label],
  );

  const groups: { heading: string; results: SearchResult[] }[] = hasQuery
    ? [
        {
          heading: t("nav.movements"),
          results: movements.map((movement) => ({
            key: `movement:${movement.id}`,
            label: secret(movement.description),
            meta: `${date(movement.occurredOn)}, ${money(movement.amountCents)}`,
            icon: MOVEMENT_ICONS[movement.type],
            onSelect: () => onOpenMovement(movement.id),
          })),
        },
        { heading: t("search.group.sections"), results: sections },
        {
          heading: t("nav.accounts"),
          results: pick(
            catalog.accounts.map((account) => ({
              key: `account:${account.id}`,
              label: secret(account.name),
              meta: [account.bank, account.accountNumber && `•• ${account.accountNumber.slice(-4)}`]
                .filter(Boolean)
                .join(", "),
              icon: Landmark,
              onSelect: () => movementsFilter("accountId", account.id),
            })),
            (result) => [result.label, result.meta ?? ""],
          ),
        },
        {
          heading: t("nav.banks"),
          results: pick(
            catalog.banks
              .filter((bank) => bank.isActive)
              .map((bank) => ({
                key: `bank:${bank.id}`,
                label: bank.name,
                icon: Building2,
                onSelect: () => movementsFilter("bank", bank.name),
              })),
            (result) => [result.label],
          ),
        },
        {
          heading: t("nav.cards"),
          results: pick(
            catalog.cards.map((card) => ({
              key: `card:${card.id}`,
              label: secret(card.label),
              meta: [card.bank, card.last4 && `•• ${card.last4}`].filter(Boolean).join(", "),
              icon: CreditCard,
              onSelect: () => movementsFilter("cardId", card.id),
            })),
            (result) => [result.label, result.meta ?? ""],
          ),
        },
        {
          heading: t("nav.subscriptions"),
          results: pick(
            catalog.subscriptions.map((subscription) => ({
              key: `subscription:${subscription.id}`,
              label: subscription.name,
              icon: Repeat,
              onSelect: () => movementsFilter("subscriptionId", subscription.id),
            })),
            (result) => [result.label],
          ),
        },
        {
          heading: t("nav.categories"),
          results: pick(
            catalog.categories
              .filter((category) => category.isActive)
              .map((category) => ({
                key: `category:${category.id}`,
                label: category.name,
                icon: Tag,
                onSelect: () => movementsFilter("category", category.name),
              })),
            (result) => [result.label],
          ),
        },
        {
          heading: t("settings.title"),
          results: pick(
            catalog.settings.map((setting) => ({
              key: `setting:${setting.key}`,
              label: t(`settings.item.${setting.key}` as TranslationKey),
              icon: Settings,
              onSelect: () => onOpenSetting(setting.key),
            })),
            (result) => [result.label],
          ),
        },
      ]
    : [{ heading: t("search.group.sections"), results: sections }];

  const visibleGroups = groups.filter((group) => group.results.length > 0);

  return (
    <Command
      label={t("search.title")}
      shouldFilter={false}
      loop
      className="rounded-none! bg-transparent p-0"
    >
      <div className="flex h-12 items-center gap-2.5 border-b px-4">
        <Search aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        <CommandPrimitive.Input
          value={query}
          onValueChange={setQuery}
          placeholder={t("search.placeholder")}
          className="h-full w-full bg-transparent text-sm outline-hidden placeholder:text-muted-foreground"
        />
        {searching && <Spinner aria-label={t("search.searching")} className="shrink-0" />}
      </div>
      <CommandEmpty className="py-8 text-muted-foreground">
        {searching ? t("search.searching") : t("search.empty")}
      </CommandEmpty>
      <CommandList className={cn("max-h-75 p-1", visibleGroups.length === 0 && "hidden")}>
        {visibleGroups.map((group, index) => (
          <ResultGroup key={group.heading} heading={group.heading} separated={index > 0}>
            {group.results.map((result) => (
              <CommandItem
                key={result.key}
                value={result.key}
                onSelect={result.onSelect}
                className="gap-2.5 rounded-md! px-2 py-1.5 data-selected:bg-accent data-selected:text-accent-foreground [&>svg:last-child]:hidden"
              >
                <result.icon aria-hidden="true" className="text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{result.label}</span>
                {result.meta && (
                  <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
                    {result.meta}
                  </span>
                )}
              </CommandItem>
            ))}
          </ResultGroup>
        ))}
      </CommandList>
      <PaletteFooter />
    </Command>
  );
}

function ResultGroup({
  heading,
  separated,
  children,
}: {
  heading: string;
  separated: boolean;
  children: ReactNode;
}) {
  return (
    <CommandGroup heading={heading} className={cn("p-0", separated && "mt-1 border-t pt-1")}>
      {children}
    </CommandGroup>
  );
}

function PaletteFooter() {
  const { t } = useI18n();
  return (
    <div
      aria-hidden="true"
      className="flex items-center gap-4 border-t px-3 py-2 text-muted-foreground text-xs pointer-coarse:hidden"
    >
      <span className="inline-flex items-center gap-1.5">
        <Kbd>↑</Kbd>
        <Kbd>↓</Kbd>
        {t("search.hint.move")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Kbd>↵</Kbd>
        {t("search.hint.open")}
      </span>
      <span className="ml-auto inline-flex items-center gap-1.5">
        <Kbd>Esc</Kbd>
        {t("search.hint.close")}
      </span>
    </div>
  );
}

function isApplePlatform() {
  return /Mac|iPhone|iPad/.test(navigator.userAgent);
}

function useToggleShortcut(setOpen: (update: (open: boolean) => boolean) => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      if (event.altKey || event.shiftKey) return;
      event.preventDefault();
      setOpen((open) => !open);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setOpen]);
}
