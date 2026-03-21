import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import styled from "styled-components";
import {
  AVAILABILITY_SLOT_KEYS,
  getActivities,
  getAdminUsers,
  getAvailabilityGlobal,
  getVotesMe,
  normalizeAvailabilityEntry,
  putAvailability,
  type Activity,
  type AvailabilityEntry,
  type GlobalAvailabilityUser,
  type SlotKey,
  type SlotLevel,
} from "../api";

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function sortEntries(list: AvailabilityEntry[]): AvailabilityEntry[] {
  return [...list].sort((a, b) => a.date.localeCompare(b.date));
}

function serializeAvailability(list: AvailabilityEntry[]): string {
  return JSON.stringify(
    sortEntries(list).map((e) => ({
      date: e.date,
      slots: {
        morning: e.slots.morning,
        afternoon: e.slots.afternoon,
        evening: e.slots.evening,
      },
    })),
  );
}

const MAX_AVAILABILITY_DAYS = 60;
const AVAILABILITY_COUNT_HINT_THRESHOLD = 30;

/** Disponible → préféré → pas dispo → sans info → disponible… */
const SLOT_CYCLE: SlotLevel[] = [
  "available",
  "preferred",
  "unavailable",
  "unset",
];

function nextSlotLevel(current: SlotLevel): SlotLevel {
  const i = SLOT_CYCLE.indexOf(current);
  if (i === -1) return "available";
  return SLOT_CYCLE[(i + 1) % SLOT_CYCLE.length];
}

function allSlotsUnset(slots: Record<SlotKey, SlotLevel>): boolean {
  return AVAILABILITY_SLOT_KEYS.every((k) => slots[k] === "unset");
}

function mergeAvailability(
  prev: AvailabilityEntry[],
  ymd: string,
  slots: Record<SlotKey, SlotLevel>,
): AvailabilityEntry[] {
  if (allSlotsUnset(slots))
    return sortEntries(prev.filter((e) => e.date !== ymd));
  const idx = prev.findIndex((e) => e.date === ymd);
  if (idx === -1) return sortEntries([...prev, { date: ymd, slots }]);
  const next = [...prev];
  next[idx] = { ...next[idx], slots };
  return sortEntries(next);
}

function defaultSlots(): Record<SlotKey, SlotLevel> {
  return { morning: "available", afternoon: "available", evening: "available" };
}

/** Lundi = 0 … dimanche = 6 */
function mondayIndex(d: Date): number {
  return (d.getDay() + 6) % 7;
}

function buildMonthCells(viewMonth: Date): (Date | null)[] {
  const y = viewMonth.getFullYear();
  const mo = viewMonth.getMonth();
  const first = new Date(y, mo, 1);
  const lastDay = new Date(y, mo + 1, 0).getDate();
  const pad = mondayIndex(first);
  const cells: (Date | null)[] = [];
  for (let i = 0; i < pad; i++) cells.push(null);
  for (let day = 1; day <= lastDay; day++) cells.push(new Date(y, mo, day));
  while (cells.length % 7 !== 0) cells.push(null);
  while (cells.length < 42) cells.push(null);
  return cells;
}

const WEEKDAY_SHORT_FR: string[] = (() => {
  const fmt = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
  const out: string[] = [];
  for (let i = 0; i < 7; i++) {
    const x = new Date(2024, 0, 1 + i);
    out.push(fmt.format(x).replace(/\.$/, ""));
  }
  return out;
})();

const PageLayout = styled.div`
  width: 100%;
  max-width: 100%;
  min-width: 0;
`;

const TabRow = styled.div`
  display: flex;
  margin: 1rem 0 1.25rem;
  border-radius: 10px;
  padding: 3px;
  background: #252525;
  border: 1px solid #444;
`;

const TabBtn = styled.button<{ $active: boolean }>`
  flex: 1;
  padding: 0.55rem 0.75rem;
  font-size: 0.9rem;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  transition:
    background 0.15s,
    color 0.15s;
  ${(p) =>
    p.$active
      ? `
    background: #535bf2;
    color: #fff;
  `
      : `
    background: transparent;
    color: rgba(255, 255, 255, 0.65);
    &:hover {
      color: rgba(255, 255, 255, 0.9);
    }
  `}
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 1rem;
`;

const Fieldset = styled.fieldset`
  border: 1px solid #444;
  border-radius: 8px;
  padding: 1rem;
`;

const Legend = styled.legend`
  font-weight: 600;
`;

const Message = styled.p<{ $error?: boolean }>`
  margin: 0;
  font-size: 0.9rem;
  ${(p) => p.$error && "color: #e57373;"}
`;

const HelpRow = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 1rem;
  margin: 0 0 1rem;
`;

const HelpText = styled.p`
  margin: 0;
  color: rgba(255, 255, 255, 0.88);
  line-height: 1.45;
  flex: 1;
`;

const DayCountHint = styled.p<{ $limit?: boolean }>`
  margin: 0 0 0.65rem;
  font-size: 0.86rem;
  color: ${(p) => (p.$limit ? "#ffb3b3" : "rgba(255, 255, 255, 0.72)")};
`;

const GlobalIntro = styled.p`
  margin: 0 0 1rem;
  color: rgba(255, 255, 255, 0.7);
  font-size: 0.92rem;
`;

const GlobalUserCard = styled.div`
  border: 1px solid #444;
  border-radius: 8px;
  padding: 0.85rem 1rem;
  margin-bottom: 0.75rem;
  background: #1a1a1a;
`;

const GlobalUserTitle = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
  font-weight: 600;
`;

const YouBadge = styled.span`
  font-size: 0.7rem;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  background: rgba(46, 125, 50, 0.3);
  border: 1px solid #2e7d32;
  color: #c8e6c9;
  font-weight: 600;
`;

const GlobalMuted = styled.p`
  margin: 0;
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.45);
  font-style: italic;
`;

const GlobalDateTitle = styled.h3`
  margin: 0.75rem 0 0.5rem;
  font-size: 1rem;
`;

const GlobalFiltersRow = styled.div`
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.6rem;
  margin: 0 0 0.85rem;
  overflow: visible;
`;

const GlobalFiltersLeft = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-start;
`;

const GlobalFiltersRight = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-left: auto;
`;

const FilterDropdown = styled.details`
  position: relative;
  overflow: visible;
  border: 1px solid #444;
  border-radius: 8px;
  background: #1a1a1a;
  min-width: 9rem;
  z-index: 5;
`;

const FilterSummary = styled.summary`
  list-style: none;
  cursor: pointer;
  padding: 0.5rem 0.65rem;
  font-size: 0.86rem;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.9);
  &::-webkit-details-marker {
    display: none;
  }
`;

const FilterList = styled.div`
  position: absolute;
  top: calc(100% + 0.25rem);
  left: 0;
  right: 0;
  padding: 0.45rem 0.65rem 0.6rem;
  border: 1px solid #444;
  border-radius: 8px;
  background: #1a1a1a;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
  max-height: 15rem;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  z-index: 30;
`;

const FilterOptionLabel = styled.label`
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.84rem;
  color: rgba(255, 255, 255, 0.9);
  cursor: pointer;
`;

const ToggleAllUsersBtn = styled.button`
  font-size: 0.82rem;
  padding: 0.38rem 0.72rem;
  border: 1px solid #535bf2;
  color: #c8ccff;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  &:hover:not(:disabled) {
    background: rgba(83, 91, 242, 0.18);
  }
`;

const CalWrap = styled.div`
  min-height: clamp(22rem, calc(100dvh - 11rem), 56rem);
  display: flex;
  flex-direction: column;
  background: #1e1e1e;
  border: 1px solid #444;
  border-radius: 0;
  color: rgba(255, 255, 255, 0.92);
  font-family: inherit;
  padding: 0.35rem 0.35rem 0.5rem;
`;

const CalNav = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.5rem;
  flex-shrink: 0;
  flex-wrap: wrap;
`;

const CalNavCentered = styled(CalNav)`
  justify-content: center;
`;

const CalNavCenterGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 0.35rem;
`;

const CalNavArrow = styled.button`
  min-width: 2.75rem;
  min-height: 2.75rem;
  border: 1px solid #444;
  border-radius: 0;
  background: #2a2a2a;
  color: rgba(255, 255, 255, 0.9);
  font-size: 1.1rem;
  line-height: 1;
  cursor: pointer;
  &:hover:not(:disabled),
  &:focus-visible {
    background: #383838;
  }
`;

const CalTitle = styled.div`
  min-width: 10.5rem;
  text-align: center;
  font-size: 1rem;
  font-weight: 600;
  text-transform: capitalize;
  padding: 0.35rem 0.25rem;
  color: rgba(255, 255, 255, 0.92);
`;

const WeekdayRow = styled.div`
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 1px;
  text-align: center;
  font-size: 0.78rem;
  color: rgba(255, 255, 255, 0.55);
  padding: 0.25rem 0 0.4rem;
`;

const DaysGrid = styled.div`
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  grid-template-rows: repeat(6, 1fr);
  gap: 0;
  background: transparent;
`;

const DayCell = styled.div<{
  $inMonth: boolean;
  $isToday: boolean;
  $isSelected: boolean;
  $hasEntry: boolean;
  $showSelectionBorder?: boolean;
}>`
  background: ${(p) => {
    if (!p.$inMonth) return "#161616";
    if (p.$hasEntry) return "#272a36";
    return "#252525";
  }};
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  outline: ${(p) =>
    p.$showSelectionBorder && p.$isSelected
      ? "2px solid rgba(255, 255, 255, 0.9)"
      : "none"};
  outline-offset: -2px;
  z-index: ${(p) => (p.$isSelected ? 1 : 0)};
  box-shadow: none;
  filter: ${(p) =>
    p.$isSelected
      ? "brightness(1.12)"
      : p.$isToday
        ? "brightness(1.06)"
        : "none"};
  opacity: ${(p) => (p.$inMonth ? 1 : 0.4)};
`;

const DayTopBtn = styled.button`
  flex: 0 0 auto;
  border: none;
  border-top-left-radius: 8px;
  border-top-right-radius: 8px;
  outline: none;
  background: transparent;
  color: inherit;
  padding: 0.35rem 0.2rem 0.2rem;
  font-size: clamp(0.88rem, 1vw + 0.65rem, 1.05rem);
  font-weight: 600;
  cursor: pointer;
  width: 100%;
  &:hover,
  &:focus-visible {
    background: rgba(255, 255, 255, 0.07);
    outline: none;
    box-shadow: none;
  }
  &:focus {
    outline: none;
    box-shadow: none;
  }
`;

const SlotRow = styled.div`
  flex: 1;
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 0;
  min-height: 1.65rem;
`;

/** `null` = jour sans entrée : pas de couleur d’état (neutre). */
const SlotBtn = styled.button<{ $level: SlotLevel | null }>`
  border: none;
  border-radius: 0;
  margin: 0;
  padding: 0;
  min-height: 1.65rem;
  cursor: pointer;
  font-size: 0;
  line-height: 0;
  color: transparent;
  background: ${({ $level }) =>
    $level === null || $level === "unset"
      ? "transparent"
      : $level === "available"
        ? "rgba(74, 132, 255, 0.95)"
        : $level === "preferred"
          ? "rgba(39, 199, 125, 0.95)"
          : "rgba(244, 88, 88, 0.95)"};
  box-shadow: none;
  &:hover,
  &:focus-visible {
    filter: brightness(1.08);
  }
  &:first-child {
    border-bottom-left-radius: 8px;
  }
  &:last-child {
    border-bottom-right-radius: 8px;
  }
`;

const SlotBtnReadOnly = styled(SlotBtn)`
  cursor: default;
  pointer-events: none;
  &:hover,
  &:focus-visible {
    filter: none;
  }
`;

const StatusTagsRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
`;

const StatusTag = styled.span<{ $bg?: string; $outline?: boolean }>`
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.95);
  background: ${({ $bg }) => $bg ?? "rgba(255, 255, 255, 0.08)"};
  box-shadow: ${({ $outline }) =>
    $outline ? "inset 0 0 0 1px rgba(255, 255, 255, 0.35)" : "none"};
`;

const SaveBtn = styled.button`
  font-size: 0.85rem;
  padding: 0.4rem 0.8rem;
  border: 1px solid #535bf2;
  color: #d7dbff;
  background: rgba(83, 91, 242, 0.2);
  &:hover:not(:disabled) {
    background: rgba(83, 91, 242, 0.35);
    color: #ffffff;
    border-color: #6c74ff;
  }
  &:disabled {
    border-color: rgba(255, 255, 255, 0.2);
    color: rgba(255, 255, 255, 0.35);
    background: rgba(255, 255, 255, 0.05);
    cursor: not-allowed;
  }
`;

const CancelBtn = styled.button`
  font-size: 0.85rem;
  padding: 0.4rem 0.8rem;
  border: 1px solid #e57373;
  color: #ffc1c1;
  background: rgba(229, 115, 115, 0.18);
  &:hover:not(:disabled) {
    background: rgba(229, 115, 115, 0.3);
    border-color: #ff8f8f;
  }
  &:disabled {
    border-color: rgba(255, 255, 255, 0.2);
    color: rgba(255, 255, 255, 0.35);
    background: rgba(255, 255, 255, 0.05);
    cursor: not-allowed;
  }
`;

const SaveActionsRow = styled.div`
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.6rem;
`;

const SaveActionsTopRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-start;
  flex-wrap: wrap;
`;

const SaveButtonsGroup = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-left: auto;
`;

const SLOTS: { key: SlotKey; label: string }[] = [
  { key: "morning", label: "Matin" },
  { key: "afternoon", label: "Après-midi" },
  { key: "evening", label: "Soir" },
];

const PREF_LABEL: Record<SlotLevel, string> = {
  available: "Dispo",
  preferred: "Préféré",
  unavailable: "Pas dispo",
  unset: "Sans info",
};

const SLOT_LEVEL_BG: Record<Exclude<SlotLevel, "unset">, string> = {
  available: "rgba(74, 132, 255, 0.95)",
  preferred: "rgba(39, 199, 125, 0.95)",
  unavailable: "rgba(244, 88, 88, 0.95)",
};

function getVisibleSlots(slots: Record<SlotKey, SlotLevel>) {
  return SLOTS.filter((s) => slots[s.key] !== "unset").map((s) => ({
    key: s.key,
    label: s.label,
    level: slots[s.key] as Exclude<SlotLevel, "unset">,
  }));
}

function aggregateGlobalSlotLevel(
  list: { slots: Record<SlotKey, SlotLevel> }[],
  slot: SlotKey,
): SlotLevel | null {
  let hasPreferred = false;
  let hasAvailable = false;
  for (const item of list) {
    const level = item.slots[slot];
    if (level === "unavailable") return "unavailable";
    if (level === "preferred") hasPreferred = true;
    else if (level === "available") hasAvailable = true;
  }
  if (hasPreferred) return "preferred";
  if (hasAvailable) return "available";
  return null;
}

function isToday(d: Date): boolean {
  const t = new Date();
  return (
    d.getDate() === t.getDate() &&
    d.getMonth() === t.getMonth() &&
    d.getFullYear() === t.getFullYear()
  );
}

type TabId = "mine" | "global";

export const Availability = () => {
  const [tab, setTab] = useState<TabId>("mine");
  const [entries, setEntries] = useState<AvailabilityEntry[]>([]);
  const [initialEntries, setInitialEntries] = useState<AvailabilityEntry[]>([]);
  const [initialEntriesSnapshot, setInitialEntriesSnapshot] = useState("[]");
  const [selectedYmd, setSelectedYmd] = useState<string | null>(null);
  const [viewMonth, setViewMonth] = useState(() => {
    const t = new Date();
    return new Date(t.getFullYear(), t.getMonth(), 1);
  });
  const [mineLoading, setMineLoading] = useState(true);
  const [mineError, setMineError] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState("");

  const [globalUsers, setGlobalUsers] = useState<GlobalAvailabilityUser[]>([]);
  const [globalActivities, setGlobalActivities] = useState<Activity[]>([]);
  const [globalVotesByUserId, setGlobalVotesByUserId] = useState<
    Record<number, string[]>
  >({});
  const [globalActivityFilterReady, setGlobalActivityFilterReady] =
    useState(false);
  const [globalSelectedUserIds, setGlobalSelectedUserIds] = useState<number[]>(
    [],
  );
  const [globalSelectedActivityIds, setGlobalSelectedActivityIds] = useState<
    string[]
  >([]);
  const [globalLoading, setGlobalLoading] = useState(false);
  const [globalError, setGlobalError] = useState("");
  const [globalSelectedYmd, setGlobalSelectedYmd] = useState<string | null>(
    null,
  );

  const currentUserName = localStorage.getItem("tact_name");

  const byDate = useMemo(
    () => new Map(entries.map((e) => [e.date, e])),
    [entries],
  );

  const monthCells = useMemo(() => buildMonthCells(viewMonth), [viewMonth]);

  const filteredGlobalUsers = useMemo(() => {
    const selectedUserSet = new Set(globalSelectedUserIds);
    const selectedActivitySet = new Set(globalSelectedActivityIds);
    return globalUsers.filter((u) => {
      if (!selectedUserSet.has(u.id)) return false;
      if (selectedActivitySet.size === 0) return true;
      const votedIds = globalVotesByUserId[u.id] ?? [];
      return votedIds.some((id) => selectedActivitySet.has(id));
    });
  }, [
    globalUsers,
    globalSelectedUserIds,
    globalSelectedActivityIds,
    globalVotesByUserId,
  ]);

  const globalByDate = useMemo(() => {
    const out = new Map<
      string,
      { userId: number; userName: string; slots: Record<SlotKey, SlotLevel> }[]
    >();
    for (const u of filteredGlobalUsers) {
      for (const e of u.availability) {
        const arr = out.get(e.date) ?? [];
        arr.push({ userId: u.id, userName: u.name, slots: e.slots });
        out.set(e.date, arr);
      }
    }
    return out;
  }, [filteredGlobalUsers]);

  useEffect(() => {
    getVotesMe()
      .then((v) => {
        const normalized = sortEntries(
          (v.availability ?? []).map(normalizeAvailabilityEntry),
        );
        setEntries(normalized);
        setInitialEntries(normalized);
        setInitialEntriesSnapshot(serializeAvailability(normalized));
      })
      .catch((e) => setMineError(e instanceof Error ? e.message : "Erreur"))
      .finally(() => setMineLoading(false));
  }, []);

  useEffect(() => {
    if (tab !== "global") return;
    let cancelled = false;
    setGlobalLoading(true);
    setGlobalError("");
    Promise.all([
      getAvailabilityGlobal(),
      getActivities().catch(() => [] as Activity[]),
      getAdminUsers().catch(() => null),
    ])
      .then(([availabilityData, activitiesData, adminUsersData]) => {
        if (cancelled) return;
        const normalizedUsers = availabilityData.users.map((u) => ({
          ...u,
          availability: u.availability.map(normalizeAvailabilityEntry),
        }));
        setGlobalUsers(normalizedUsers);
        setGlobalActivities(activitiesData);
        setGlobalSelectedUserIds(normalizedUsers.map((u) => u.id));
        setGlobalSelectedActivityIds([]);
        const votesByUser: Record<number, string[]> = {};
        if (adminUsersData) {
          for (const u of adminUsersData.users) {
            const ids = new Set<string>();
            if (u.votes?.primary?.id) ids.add(u.votes.primary.id);
            for (const s of u.votes?.secondaries ?? []) ids.add(s.id);
            votesByUser[u.id] = [...ids];
          }
          setGlobalActivityFilterReady(true);
        } else {
          setGlobalActivityFilterReady(false);
        }
        setGlobalVotesByUserId(votesByUser);
      })
      .catch((e) => {
        if (!cancelled)
          setGlobalError(e instanceof Error ? e.message : "Erreur");
      })
      .finally(() => {
        if (!cancelled) setGlobalLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab]);

  useEffect(() => {
    const onDocPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        target instanceof Element &&
        target.closest("details[data-filter-dropdown='true']")
      ) {
        return;
      }
      document
        .querySelectorAll("details[data-filter-dropdown='true'][open]")
        .forEach((el) => el.removeAttribute("open"));
    };
    document.addEventListener("mousedown", onDocPointerDown);
    return () => {
      document.removeEventListener("mousedown", onDocPointerDown);
    };
  }, []);

  const upsertEntrySlots = useCallback(
    (ymd: string, slots: Record<SlotKey, SlotLevel>) => {
      setEntries((prev) => mergeAvailability(prev, ymd, slots));
      if (allSlotsUnset(slots)) setSelectedYmd((c) => (c === ymd ? null : c));
      else setSelectedYmd(ymd);
    },
    [],
  );

  const onDayTopClick = useCallback(
    (ymd: string) => {
      const entry = byDate.get(ymd);
      if (!entry) {
        if (entries.length >= MAX_AVAILABILITY_DAYS) {
          toast.error(`Limite atteinte : ${MAX_AVAILABILITY_DAYS} jours maximum.`);
          return;
        }
        upsertEntrySlots(ymd, defaultSlots());
        return;
      }
      const { morning: m, afternoon: a, evening: e } = entry.slots;
      if (m === a && a === e) {
        const n = nextSlotLevel(m);
        upsertEntrySlots(ymd, { morning: n, afternoon: n, evening: n });
      } else {
        upsertEntrySlots(ymd, {
          morning: "available",
          afternoon: "available",
          evening: "available",
        });
      }
    },
    [byDate, entries.length, upsertEntrySlots],
  );

  const onSlotClick = useCallback(
    (ymd: string, slot: SlotKey) => {
      const entry = byDate.get(ymd);
      if (!entry) {
        if (entries.length >= MAX_AVAILABILITY_DAYS) {
          toast.error(`Limite atteinte : ${MAX_AVAILABILITY_DAYS} jours maximum.`);
          return;
        }
        const slots: Record<SlotKey, SlotLevel> = {
          morning: "unset",
          afternoon: "unset",
          evening: "unset",
        };
        slots[slot] = nextSlotLevel("unset");
        upsertEntrySlots(ymd, slots);
        return;
      }
      upsertEntrySlots(ymd, {
        ...entry.slots,
        [slot]: nextSlotLevel(entry.slots[slot]),
      });
    },
    [byDate, entries.length, upsertEntrySlots],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    setSaveError("");
    try {
      await putAvailability(entries);
      toast.success("Disponibilités enregistrées.");
      setMessage("Disponibilités enregistrées.");
      setInitialEntries(entries);
      setInitialEntriesSnapshot(serializeAvailability(entries));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erreur";
      setSaveError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const monthTitle = useMemo(
    () =>
      viewMonth.toLocaleDateString("fr-FR", {
        month: "long",
        year: "numeric",
      }),
    [viewMonth],
  );

  const goPrevMonth = () => {
    setViewMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  };

  const goNextMonth = () => {
    setViewMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));
  };

  const hasChanges = useMemo(
    () => serializeAvailability(entries) !== initialEntriesSnapshot,
    [entries, initialEntriesSnapshot],
  );
  const dayCount = entries.length;

  const globalSelectedUsers = useMemo(
    () =>
      globalSelectedYmd ? (globalByDate.get(globalSelectedYmd) ?? []) : [],
    [globalByDate, globalSelectedYmd],
  );

  const allUsersSelected =
    globalUsers.length > 0 &&
    globalSelectedUserIds.length === globalUsers.length;

  const toggleGlobalUser = (userId: number) => {
    setGlobalSelectedUserIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  };

  const toggleGlobalActivity = (activityId: string) => {
    setGlobalSelectedActivityIds((prev) =>
      prev.includes(activityId)
        ? prev.filter((id) => id !== activityId)
        : [...prev, activityId],
    );
  };

  const cancelAvailabilityChanges = () => {
    setEntries(initialEntries);
    setSelectedYmd((curr) =>
      curr && initialEntries.some((e) => e.date === curr) ? curr : null,
    );
    setMessage("");
    setSaveError("");
  };

  return (
    <PageLayout>
      <h1>Disponibilités</h1>

      <TabRow role="tablist" aria-label="Sections disponibilités">
        <TabBtn
          type="button"
          role="tab"
          aria-selected={tab === "mine"}
          $active={tab === "mine"}
          onClick={() => setTab("mine")}
        >
          Mes dispos
        </TabBtn>
        <TabBtn
          type="button"
          role="tab"
          aria-selected={tab === "global"}
          $active={tab === "global"}
          onClick={() => setTab("global")}
        >
          Dispos globales
        </TabBtn>
      </TabRow>

      {tab === "mine" && (
        <>
          {mineLoading ? (
            <p>Chargement…</p>
          ) : mineError ? (
            <Message $error>{mineError}</Message>
          ) : (
            <>
              <HelpRow>
                <HelpText>
                  Clique sur un jour pour changer son état. Le{" "}
                  <strong>numéro</strong> modifie toute la journée, et les{" "}
                  <strong>3 colonnes</strong> permettent de régler séparément{" "}
                  matin, après-midi et soir.
                </HelpText>
              </HelpRow>
              <Form onSubmit={handleSubmit}>
                <SaveActionsRow>
                  <SaveActionsTopRow>
                    <StatusTagsRow>
                      <StatusTag $bg="rgba(74, 132, 255, 0.95)">Dispo</StatusTag>
                      <StatusTag $bg="rgba(244, 88, 88, 0.95)">Pas dispo</StatusTag>
                      <StatusTag $bg="rgba(39, 199, 125, 0.95)">Préféré</StatusTag>
                      {selectedYmd && (
                        <StatusTag $outline>Jour: {selectedYmd}</StatusTag>
                      )}
                    </StatusTagsRow>
                  </SaveActionsTopRow>
                  <SaveButtonsGroup>
                    <CancelBtn
                      type="button"
                      onClick={cancelAvailabilityChanges}
                      disabled={saving || !hasChanges}
                    >
                      Annuler les changements
                    </CancelBtn>
                    <SaveBtn type="submit" disabled={saving || !hasChanges}>
                      {saving
                        ? "Enregistrement…"
                        : "Enregistrer les disponibilités"}
                    </SaveBtn>
                  </SaveButtonsGroup>
                </SaveActionsRow>
                {dayCount >= AVAILABILITY_COUNT_HINT_THRESHOLD && (
                  <DayCountHint $limit={dayCount >= MAX_AVAILABILITY_DAYS}>
                    Jours renseignés : <strong>{dayCount}/{MAX_AVAILABILITY_DAYS}</strong>
                    {dayCount >= MAX_AVAILABILITY_DAYS ? " - limite atteinte" : ""}
                  </DayCountHint>
                )}
                <Fieldset>
                  <Legend>Calendrier</Legend>
                  <CalWrap>
                    <CalNavCentered>
                      <CalNavCenterGroup>
                        <CalNavArrow
                          type="button"
                          onClick={goPrevMonth}
                          aria-label="Mois précédent"
                        >
                          ‹
                        </CalNavArrow>
                        <CalTitle>{monthTitle}</CalTitle>
                        <CalNavArrow
                          type="button"
                          onClick={goNextMonth}
                          aria-label="Mois suivant"
                        >
                          ›
                        </CalNavArrow>
                      </CalNavCenterGroup>
                    </CalNavCentered>
                    <WeekdayRow>
                      {WEEKDAY_SHORT_FR.map((w) => (
                        <div key={w}>{w}</div>
                      ))}
                    </WeekdayRow>
                    <DaysGrid>
                      {monthCells.map((d, i) => {
                        if (!d) {
                          return (
                            <DayCell
                              key={`e-${i}`}
                              $inMonth={false}
                              $isToday={false}
                              $isSelected={false}
                              $hasEntry={false}
                              $showSelectionBorder={false}
                            />
                          );
                        }
                        const ymd = toYmd(d);
                        const entry = byDate.get(ymd);
                        const inMonth = d.getMonth() === viewMonth.getMonth();
                        return (
                          <DayCell
                            key={ymd}
                            $inMonth={inMonth}
                            $isToday={isToday(d)}
                            $isSelected={selectedYmd === ymd}
                            $hasEntry={!!entry}
                            $showSelectionBorder={false}
                          >
                            <DayTopBtn
                              type="button"
                              onClick={() => onDayTopClick(ymd)}
                              aria-label={`Jour ${ymd}, règler tout le jour`}
                            >
                              {d.getDate()}
                            </DayTopBtn>
                            <SlotRow>
                              {SLOTS.map(({ key, label }) => {
                                const level: SlotLevel | null = entry
                                  ? entry.slots[key]
                                  : null;
                                const stateLabel =
                                  level === null
                                    ? "non renseigné"
                                    : `${PREF_LABEL[level]} (${label})`;
                                return (
                                  <SlotBtn
                                    key={key}
                                    type="button"
                                    $level={level}
                                    title={
                                      level === null
                                        ? `${label} — jour non renseigné`
                                        : `${label} : ${PREF_LABEL[level]}`
                                    }
                                    aria-label={`${ymd} ${stateLabel}, cliquer pour changer`}
                                    onClick={() => onSlotClick(ymd, key)}
                                  />
                                );
                              })}
                            </SlotRow>
                          </DayCell>
                        );
                      })}
                    </DaysGrid>
                  </CalWrap>
                </Fieldset>

                {message && <Message>{message}</Message>}
                {saveError && <Message $error>{saveError}</Message>}
              </Form>
            </>
          )}
        </>
      )}

      {tab === "global" && (
        <>
          <GlobalIntro>
            Calendrier global en lecture seule. Clique sur une date pour voir
            les disponibilités de chaque personne l’ayant renseignée.
          </GlobalIntro>
          {globalLoading ? (
            <p>Chargement…</p>
          ) : globalError ? (
            <Message $error>{globalError}</Message>
          ) : globalUsers.length === 0 ? (
            <GlobalMuted>Aucun compte pour l’instant.</GlobalMuted>
          ) : (
            <>
              <GlobalFiltersRow>
                <GlobalFiltersLeft>
                  <StatusTagsRow>
                    <StatusTag $bg="rgba(74, 132, 255, 0.95)">Dispo</StatusTag>
                    <StatusTag $bg="rgba(244, 88, 88, 0.95)">Pas dispo</StatusTag>
                    <StatusTag $bg="rgba(39, 199, 125, 0.95)">Préféré</StatusTag>
                    {globalSelectedYmd && (
                      <StatusTag $outline>Jour: {globalSelectedYmd}</StatusTag>
                    )}
                  </StatusTagsRow>
                </GlobalFiltersLeft>
                <GlobalFiltersRight>
                  <FilterDropdown data-filter-dropdown="true">
                    <FilterSummary>
                      Activités{" "}
                      {globalSelectedActivityIds.length > 0
                        ? `(${globalSelectedActivityIds.length} sélection)`
                        : "(toutes)"}
                    </FilterSummary>
                    <FilterList>
                      {!globalActivityFilterReady ? (
                        <GlobalMuted>
                          Filtre activité indisponible sur ce compte.
                        </GlobalMuted>
                      ) : globalActivities.length === 0 ? (
                        <GlobalMuted>Aucune activité.</GlobalMuted>
                      ) : (
                        globalActivities.map((a) => (
                          <FilterOptionLabel key={`filter-activity-${a.id}`}>
                            <input
                              type="checkbox"
                              checked={globalSelectedActivityIds.includes(a.id)}
                              onChange={() => toggleGlobalActivity(a.id)}
                            />
                            <span>{a.title}</span>
                          </FilterOptionLabel>
                        ))
                      )}
                    </FilterList>
                  </FilterDropdown>

                  <FilterDropdown data-filter-dropdown="true">
                    <FilterSummary>
                      Personnes ({globalSelectedUserIds.length}/
                      {globalUsers.length})
                    </FilterSummary>
                    <FilterList>
                      {globalUsers.map((u) => (
                        <FilterOptionLabel key={`filter-user-${u.id}`}>
                          <input
                            type="checkbox"
                            checked={globalSelectedUserIds.includes(u.id)}
                            onChange={() => toggleGlobalUser(u.id)}
                          />
                          <span>{u.name}</span>
                        </FilterOptionLabel>
                      ))}
                    </FilterList>
                  </FilterDropdown>

                  <ToggleAllUsersBtn
                    type="button"
                    onClick={() =>
                      setGlobalSelectedUserIds(
                        allUsersSelected ? [] : globalUsers.map((u) => u.id),
                      )
                    }
                  >
                    {allUsersSelected
                      ? "Désélectionner tout le monde"
                      : "Sélectionner tout le monde"}
                  </ToggleAllUsersBtn>
                </GlobalFiltersRight>
              </GlobalFiltersRow>

              <Fieldset>
                <Legend>Calendrier global</Legend>
                <CalWrap>
                  <CalNavCentered>
                    <CalNavCenterGroup>
                      <CalNavArrow
                        type="button"
                        onClick={goPrevMonth}
                        aria-label="Mois précédent"
                      >
                        ‹
                      </CalNavArrow>
                      <CalTitle>{monthTitle}</CalTitle>
                      <CalNavArrow
                        type="button"
                        onClick={goNextMonth}
                        aria-label="Mois suivant"
                      >
                        ›
                      </CalNavArrow>
                    </CalNavCenterGroup>
                  </CalNavCentered>
                  <WeekdayRow>
                    {WEEKDAY_SHORT_FR.map((w) => (
                      <div key={`g-${w}`}>{w}</div>
                    ))}
                  </WeekdayRow>
                  <DaysGrid>
                    {monthCells.map((d, i) => {
                      if (!d) {
                        return (
                          <DayCell
                            key={`g-e-${i}`}
                            $inMonth={false}
                            $isToday={false}
                            $isSelected={false}
                            $hasEntry={false}
                            $showSelectionBorder
                          />
                        );
                      }
                      const ymd = toYmd(d);
                      const dayEntries = globalByDate.get(ymd) ?? [];
                      const inMonth = d.getMonth() === viewMonth.getMonth();
                      const hasEntry = dayEntries.length > 0;
                      return (
                        <DayCell
                          key={`g-${ymd}`}
                          $inMonth={inMonth}
                          $isToday={isToday(d)}
                          $isSelected={globalSelectedYmd === ymd}
                          $hasEntry={hasEntry}
                          $showSelectionBorder
                          role="button"
                          tabIndex={0}
                          onClick={() => setGlobalSelectedYmd(ymd)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setGlobalSelectedYmd(ymd);
                            }
                          }}
                        >
                          <DayTopBtn
                            type="button"
                            onClick={() => setGlobalSelectedYmd(ymd)}
                            aria-label={`Jour ${ymd}, voir les disponibilités`}
                          >
                            {d.getDate()}
                          </DayTopBtn>
                          <SlotRow>
                            {SLOTS.map(({ key, label }) => {
                              const level = aggregateGlobalSlotLevel(
                                dayEntries,
                                key,
                              );
                              return (
                                <SlotBtnReadOnly
                                  key={`g-${ymd}-${key}`}
                                  type="button"
                                  $level={level}
                                  title={
                                    hasEntry
                                      ? `${label} : cliquer pour voir le détail`
                                      : `${label} : aucune disponibilité renseignée`
                                  }
                                  aria-label={`${ymd} ${label}, lecture seule`}
                                />
                              );
                            })}
                          </SlotRow>
                        </DayCell>
                      );
                    })}
                  </DaysGrid>
                </CalWrap>
              </Fieldset>
              {globalSelectedYmd && (
                <>
                  <GlobalDateTitle>
                    Disponibilités du {globalSelectedYmd}
                  </GlobalDateTitle>
                  {globalSelectedUsers.length === 0 ? (
                    <GlobalMuted>
                      Aucune disponibilité renseignée à cette date.
                    </GlobalMuted>
                  ) : (
                    globalSelectedUsers.map((u) => (
                      <GlobalUserCard key={`${u.userId}-${globalSelectedYmd}`}>
                        <GlobalUserTitle>
                          <span>{u.userName}</span>
                          {currentUserName != null &&
                            u.userName === currentUserName && (
                              <YouBadge>vous</YouBadge>
                            )}
                        </GlobalUserTitle>
                        {getVisibleSlots(u.slots).length === 0 ? (
                          <GlobalMuted>Aucun créneau renseigné.</GlobalMuted>
                        ) : (
                          <StatusTagsRow>
                            {getVisibleSlots(u.slots).map((slot) => (
                              <StatusTag
                                key={`${u.userId}-${globalSelectedYmd}-${slot.key}`}
                                $bg={SLOT_LEVEL_BG[slot.level]}
                              >
                                {slot.label}: {PREF_LABEL[slot.level]}
                              </StatusTag>
                            ))}
                          </StatusTagsRow>
                        )}
                      </GlobalUserCard>
                    ))
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </PageLayout>
  );
};
