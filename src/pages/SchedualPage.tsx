import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import ScrollToTop from "@/helpers/ScrollToTop";
import { Link, useNavigate } from "react-router-dom";
import {
  fetchSchedulesWithClasses,
  getThemeFromClass,
  getScheduleDuration,
  getThemeColors,
  getSpecialNote,
  getInlineSpecialNote,
  STUDIO_ROOMS,
  DAYS_OF_WEEK,
  TIME_SLOTS,
  THEMES,
  type ScheduleWithClass,
} from "../services/scheduleServices";
import { Calendar, Clock, User, MapPin, Users, ArrowRight, Printer, InfoIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

// Utskrift: én liggende A4-side (297x210 mm minus 8 mm marg = ca. 1062x733 px)
const PRINT_SLOT_PX = 24;
const PRINT_PAGE_WIDTH_PX = 1062;
const PRINT_PAGE_HEIGHT_PX = 720; // litt luft under, så den aldri sklir over på side 2

// Skalerer utskriften ned hvis den er for stor for én side (f.eks. hvis fredag tas med)
const fitPrintableScheduleToPage = () => {
  const el = document.getElementById("printable-schedule");
  if (!el) return;
  el.style.zoom = "";
  el.style.width = "";
  // Mål i en usynlig kopi med sidebredde
  const prev = el.getAttribute("style") ?? "";
  el.setAttribute(
    "style",
    `${prev};display:block;position:fixed;left:-10000px;top:0;width:${PRINT_PAGE_WIDTH_PX}px`,
  );
  const { scrollWidth, scrollHeight } = el;
  el.setAttribute("style", prev);
  const scale = Math.min(1, PRINT_PAGE_HEIGHT_PX / scrollHeight, PRINT_PAGE_WIDTH_PX / scrollWidth);
  if (scale < 1) {
    el.style.zoom = String(scale);
    el.style.width = `${100 / scale}%`;
  }
};

const resetPrintableScheduleFit = () => {
  const el = document.getElementById("printable-schedule");
  if (!el) return;
  el.style.zoom = "";
  el.style.width = "";
};

const LEVEL_GUIDE = [
  { level: "Nivå 1", text: "nybegynner/litt øvet" },
  { level: "Nivå 2", text: "øvet" },
  { level: "Nivå 3", text: "viderekommen" },
];

// forPrint: uten dark-mode-farger, så teksten alltid er mørk på hvitt papir
const LevelGuide = ({ className = "", forPrint = false }: { className?: string; forPrint?: boolean }) => (
  <div
    className={`font-montserrat text-xs text-gray-600 ${forPrint ? "" : "dark:text-gray-300"} ${className}`}
  >
    <ul className="flex flex-wrap justify-center gap-x-6 gap-y-1" aria-label="Forklaring av nivåer">
      {LEVEL_GUIDE.map(({ level, text }) => (
        <li key={level}>
          <span className={`font-semibold text-gray-900 ${forPrint ? "" : "dark:text-white"}`}>
            {level}
          </span> = {text}
        </li>
      ))}
    </ul>
  </div>
);

const normalizeForCompare = (value: string): string =>
  value.toLowerCase().replace(/[\s\-–—]/g, "");

// Anbefalt alder og nivå på én linje, f.eks. "Anbefalt fra 5 år · Nybegynner".
// Verdier som allerede står i klassenavnet (f.eks. "Barnedans 3 - 6 år") utelates.
// Aldersfelt uten tall (f.eks. "(lukket)") er ikke en alder og vises uten etikett.
const getAgeLevel = (
  danceClass?: { name?: string; age?: string; level?: string },
  ageLabel = "Anbefalt",
): string => {
  const name = normalizeForCompare(danceClass?.name ?? "");
  const isNew = (v?: string): v is string => !!v && !name.includes(normalizeForCompare(v));
  const age = danceClass?.age?.trim();
  const level = danceClass?.level?.trim();
  return [
    isNew(age) ? (/\d/.test(age) ? `${ageLabel} ${age}` : age) : null,
    isNew(level) ? level : null,
  ]
    .filter(Boolean)
    .join(" · ");
};

export default function SchedualPage() {
  const navigate = useNavigate();

  // Mobile controls
  const [selectedDay, setSelectedDay] = useState<string>(DAYS_OF_WEEK[0] ?? "Mandag");
  const [selectedRoom, setSelectedRoom] = useState<string>(STUDIO_ROOMS[0] ?? "Sal 1");

  // Theme filter
  const [themeFilter, setThemeFilter] = useState<string | null>(null);
  //modal state
  const [selectedSchedule, setSelectedSchedule] = useState<ScheduleWithClass | null>(null);
  // Desktop room filter
  const [selectedRooms, setSelectedRooms] = useState<string[]>(STUDIO_ROOMS);

  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [schedules, setSchedules] = useState<ScheduleWithClass[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const handleSignUp = () => {
    navigate("/registration");
  };

  // OPPDATERT: Print handler
  const handlePrintTimeplan = () => {
    window.print();
  };

  // Gjelder også når man skriver ut med Cmd/Ctrl+P
  useEffect(() => {
    window.addEventListener("beforeprint", fitPrintableScheduleToPage);
    window.addEventListener("afterprint", resetPrintableScheduleFit);
    return () => {
      window.removeEventListener("beforeprint", fitPrintableScheduleToPage);
      window.removeEventListener("afterprint", resetPrintableScheduleFit);
    };
  }, []);

  const handleDownloadTimeplan = () => {
    setIsPrinting(true);
    handlePrintTimeplan();
    setTimeout(() => setIsPrinting(false), 500);
  };

  const fetchSchedules = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSchedulesWithClasses();
      setSchedules(data);
    } catch (err) {
      console.error("Error fetching schedules:", err);
      setError("Kunne ikke laste timeplan fra databasen.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSchedules();
  }, []);

  const visibleDays = useMemo(() => {
    const daysInData = new Set(schedules.map((s) => s.day).filter(Boolean));
    const ordered = DAYS_OF_WEEK.filter((day) => daysInData.has(day));
    return ordered.length ? ordered : DAYS_OF_WEEK;
  }, [schedules]);

  useEffect(() => {
    if (!visibleDays.length) return;
    setSelectedDay((prev) => (visibleDays.includes(prev) ? prev : visibleDays[0]!));
  }, [visibleDays]);

  const filteredSchedules = useMemo(() => {
    if (!schedules.length) return [];
    return schedules.filter((schedule) => {
      if (!schedule?.dance_class) return false;
      const dayMatch = schedule.day === selectedDay;
      const themeMatch = !themeFilter || getThemeFromClass(schedule.dance_class) === themeFilter;
      return dayMatch && themeMatch;
    });
  }, [schedules, selectedDay, themeFilter]);

  const scheduleIndex = useMemo(() => {
    const map: Record<string, Record<string, ScheduleWithClass>> = {};
    filteredSchedules.forEach((schedule) => {
      if (!map[schedule.room]) map[schedule.room] = {};
      map[schedule.room]![schedule.start_time] = schedule;
    });
    return map;
  }, [filteredSchedules]);

  const fullScheduleIndex = useMemo(() => {
    const allSchedules = schedules.filter((schedule) => {
      const themeMatch = !themeFilter || getThemeFromClass(schedule.dance_class) === themeFilter;
      return themeMatch;
    });

    const map: Record<string, Record<string, Record<string, ScheduleWithClass>>> = {};

    allSchedules.forEach((schedule) => {
      if (!map[schedule.day]) map[schedule.day] = {};
      if (!map[schedule.day]![schedule.room]) map[schedule.day]![schedule.room] = {};
      map[schedule.day]![schedule.room]![schedule.start_time] = schedule;
    });

    return map;
  }, [schedules, themeFilter]);

  const isTimeSlotOccupied = (room: string, time: string, day?: string): boolean => {
    const timeIndex = TIME_SLOTS.indexOf(time);
    if (timeIndex <= 0) return false;

    for (let i = timeIndex - 1; i >= 0; i--) {
      const previousTime = TIME_SLOTS[i]!;
      const schedule = day
        ? fullScheduleIndex[day]?.[room]?.[previousTime]
        : scheduleIndex[room]?.[previousTime];

      if (schedule) {
        const duration = getScheduleDuration(schedule);
        const endSlotIndex = i + duration;
        if (endSlotIndex > timeIndex) return true;
      }
    }
    return false;
  };

  const renderSchedule = (room: string, time: string, isDesktop = false, day?: string) => {
    const schedule =
      isDesktop && day ? fullScheduleIndex[day]?.[room]?.[time] : scheduleIndex[room]?.[time];

    if (!schedule) return null;

    const duration = getScheduleDuration(schedule);
    const theme = getThemeFromClass(schedule.dance_class);
    const themeColors = getThemeColors(theme as keyof typeof THEMES);

    const instructor = schedule.substitute_instructor || schedule.dance_class?.instructor;

    // special_notes: kortversjon i blokka, full tekst i tooltip
    const inlineNote = getInlineSpecialNote(schedule);
    const fullNote = getSpecialNote(schedule);

    const heightInPx = isDesktop
      ? duration * 28 + (duration - 1) * 1
      : duration * 24 + (duration - 1) * 1;

    return (
      <motion.div
        key={schedule.$id}
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        whileHover={{ scale: 1.03, boxShadow: "0 8px 16px rgba(0,0,0,0.15)" }}
        whileTap={{ scale: 0.96 }}
        transition={{ duration: 0.3 }}
        role="button"
        tabIndex={0}
        onClick={() => setSelectedSchedule(schedule)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setSelectedSchedule(schedule);
          }
        }}
        className={`absolute inset-0 ${isDesktop ? "rounded-lg px-1 py-0.5" : "rounded px-1 py-0.5"} font-montserrat schedule-block cursor-pointer overflow-hidden
          ${themeColors.color} ${themeColors.textColor} shadow-md z-10 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-1`}
        style={{ height: `${heightInPx}px` }}
        title={`${schedule.dance_class.name} - ${schedule.start_time} til ${schedule.end_time}${
          fullNote ? ` · ${fullNote}` : ""
        }`}
      >
        <div
          className={`font-bold ${isDesktop ? "text-xs" : "text-xs"} leading-tight ${
            isDesktop ? "mb-0.5" : "mb-0"
          }`}
        >
          <div
            className={`font-bold text-xs leading-tight mb-0.5 ${
              inlineNote ? "line-clamp-2" : "line-clamp-3"
            }`}
          >
            {schedule.dance_class.name}
          </div>
        </div>

        {inlineNote && (
          <div className="mb-0.5 inline-flex max-w-full items-center rounded-sm bg-black/10 px-1 text-[10px] font-semibold uppercase leading-tight tracking-wide dark:bg-white/20">
            <span className="truncate">{inlineNote}</span>
          </div>
        )}

        {getAgeLevel(schedule.dance_class) && (
          <div className="text-[10px] font-medium mb-0.5 truncate leading-tight">
            {getAgeLevel(schedule.dance_class, isDesktop ? "Anbefalt" : "Anbefalt alder:")}
          </div>
        )}

        {instructor && (
          <div className="text-xs opacity-80 mb-0.5 truncate leading-tight">
            {instructor}
            {schedule.substitute_instructor && <span className="text-xs opacity-75"> (V)</span>}
          </div>
        )}

        <div className={`${isDesktop ? "text-xs" : "text-xs"} font-medium leading-tight`}>
          {isDesktop
            ? `${schedule.start_time.substring(0, 5)}-${schedule.end_time.substring(0, 5)}`
            : `${schedule.start_time.substring(0, 5)} - ${schedule.end_time.substring(0, 5)}`}
        </div>

        {isDesktop && schedule.maxStudents && schedule.maxStudents > 0 && duration > 1 && (
          <div className="text-xs mt-0.5 font-medium text-gray-900 dark:text-white leading-tight">
            {schedule.currentStudents || 0}/{schedule.maxStudents}
          </div>
        )}
        <InfoIcon className="absolute bottom-0.5 right-0.5 h-2.5 w-2.5 opacity-50" />
      </motion.div>
    );
  };

  // Dedikert print-komponent (alltid desktop layout)
  const PrintableSchedule = () => {
    const printScheduleIndex = useMemo(() => {
      const map: Record<string, Record<string, Record<string, ScheduleWithClass>>> = {};

      schedules.forEach((schedule) => {
        if (!map[schedule.day]) map[schedule.day] = {};
        if (!map[schedule.day]![schedule.room]) map[schedule.day]![schedule.room] = {};
        map[schedule.day]![schedule.room]![schedule.start_time] = schedule;
      });

      return map;
    }, [schedules]);

    const isPrintTimeSlotOccupied = (room: string, time: string, day: string): boolean => {
      const timeIndex = TIME_SLOTS.indexOf(time);
      if (timeIndex <= 0) return false;

      for (let i = timeIndex - 1; i >= 0; i--) {
        const previousTime = TIME_SLOTS[i]!;
        const schedule = printScheduleIndex[day]?.[room]?.[previousTime];

        if (schedule) {
          const duration = getScheduleDuration(schedule);
          const endSlotIndex = i + duration;
          if (endSlotIndex > timeIndex) return true;
        }
      }
      return false;
    };

    const renderPrintSchedule = (room: string, time: string, day: string) => {
      const schedule = printScheduleIndex[day]?.[room]?.[time];
      if (!schedule) return null;

      const duration = getScheduleDuration(schedule);
      const theme = getThemeFromClass(schedule.dance_class);
      const themeColors = getThemeColors(theme as keyof typeof THEMES);
      const instructor = schedule.substitute_instructor || schedule.dance_class?.instructor;

      // special_notes i utskriften
      const printNote = getInlineSpecialNote(schedule);

      const heightInPx = duration * PRINT_SLOT_PX + (duration - 1) * 1;

      return (
        <div
          key={schedule.$id}
          className={`absolute inset-0 rounded-lg px-1 py-0.5 font-montserrat schedule-block overflow-hidden
            ${themeColors.color} ${themeColors.textColor} shadow-md print:shadow-none z-10`}
          style={{ height: `${heightInPx}px` }}
        >
          <div
            className={`font-bold text-xs leading-tight mb-0.5 ${
              printNote ? "line-clamp-2" : "line-clamp-3"
            }`}
          >
            {schedule.dance_class.name}
          </div>

          {printNote && (
            <div className="mb-0.5 inline-flex max-w-full items-center rounded-sm bg-black/10 px-1 text-[10px] font-semibold uppercase leading-tight tracking-wide">
              <span className="truncate">{printNote}</span>
            </div>
          )}

          {getAgeLevel(schedule.dance_class) && (
            <div className="text-[10px] font-medium mb-0.5 truncate leading-tight">
              {getAgeLevel(schedule.dance_class)}
            </div>
          )}

          {instructor && (
            <div className="text-xs opacity-80 mb-0.5 truncate leading-tight">
              {instructor}
              {schedule.substitute_instructor && <span className="text-xs opacity-75"> (V)</span>}
            </div>
          )}

          <div className="text-xs font-medium leading-tight">
            {`${schedule.start_time.substring(0, 5)}-${schedule.end_time.substring(0, 5)}`}
          </div>

          {schedule.maxStudents && schedule.maxStudents > 0 && duration > 1 && (
            <div className="text-xs mt-0.5 font-medium text-gray-900 dark:text-white leading-tight">
              {schedule.currentStudents || 0}/{schedule.maxStudents}
            </div>
          )}
        </div>
      );
    };

    return (
      <div
        id="printable-schedule"
        className="hidden print:block bg-white border border-gray-200 overflow-hidden"
      >
        <div className="bg-brand-50 py-2 border-b border-brand-200">
          <h3 className="font-bebas text-lg font-semibold text-center text-gray-900">
            Urban Studios - Timeplan vår 2027
          </h3>
        </div>

        <div className="overflow-x-auto">
          <div
            className="grid gap-px bg-gray-200 min-w-max"
            style={{
              gridTemplateColumns: `60px repeat(${visibleDays.length * STUDIO_ROOMS.length}, minmax(90px, 1fr))`,
            }}
          >
            {/* Header row */}
            <div className="bg-gray-100 font-montserrat font-medium text-center py-1 text-gray-700 text-xs flex items-center justify-center">
              Tid
            </div>

            {visibleDays.map((day) =>
              STUDIO_ROOMS.map((room) => (
                <div
                  key={`header-${day}-${room}`}
                  className="bg-gray-100 font-montserrat font-medium text-center py-1 text-gray-700 text-xs"
                >
                  <div className="font-semibold text-xs truncate">{day}</div>
                  <div className="text-xs opacity-75 truncate">{room}</div>
                </div>
              )),
            )}

            {/* Time slots - JUSTERT HØYDE */}
            {TIME_SLOTS.map((time) => (
              <React.Fragment key={`print-row-${time}`}>
                <div
                  className="bg-gray-50 text-[11px] text-center font-montserrat text-gray-600 flex items-center justify-center"
                  style={{ height: PRINT_SLOT_PX }}
                >
                  {time}
                </div>

                {visibleDays.map((day) =>
                  STUDIO_ROOMS.map((room) => (
                    <div
                      key={`cell-${day}-${room}-${time}`}
                      className="relative bg-white"
                      style={{ height: PRINT_SLOT_PX }}
                    >
                      {!isPrintTimeSlotOccupied(room, time, day) &&
                        renderPrintSchedule(room, time, day)}
                    </div>
                  )),
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
        <LevelGuide forPrint className="py-2 border-t border-gray-200" />
      </div>
    );
  };

  const RoomSelector = () => (
    <div className="hidden lg:flex justify-center mb-6">
      <div className="flex flex-wrap justify-center gap-3 max-w-4xl mx-auto px-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2 }}
        >
          <Button
            onClick={() => setSelectedRooms(STUDIO_ROOMS)}
            className={`h-10 font-montserrat font-medium rounded-full transition-all duration-200 text-xs sm:text-sm px-4 py-2 ${
              selectedRooms.length === STUDIO_ROOMS.length
                ? "bg-brand-500 text-white shadow-brand"
                : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
            }`}
          >
            <span className="whitespace-nowrap">Alle saler</span>
          </Button>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2, delay: 0.05 }}
        >
          <Button
            onClick={() => setSelectedRooms([])}
            className={`h-10 font-montserrat font-medium rounded-full transition-all duration-200 text-xs sm:text-sm px-4 py-2 ${
              selectedRooms.length === 0
                ? "bg-coral-500 text-white shadow-lg shadow-coral-500/25"
                : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
            }`}
          >
            <span className="whitespace-nowrap">Fjern alle</span>
          </Button>
        </motion.div>

        {STUDIO_ROOMS.map((room, index) => (
          <motion.div
            key={room}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.2, delay: (index + 2) * 0.05 }}
          >
            <Button
              onClick={() => {
                setSelectedRooms((prev) => {
                  const isSelected = prev.includes(room);
                  return isSelected ? prev.filter((r) => r !== room) : [...prev, room];
                });
              }}
              className={`h-10 font-montserrat font-medium rounded-full transition-all duration-200 text-xs sm:text-sm px-4 py-2 ${
                selectedRooms.includes(room)
                  ? "bg-magenta-500 text-white shadow-lg shadow-magenta-500/25"
                  : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
              }`}
            >
              <span className="whitespace-nowrap">{room}</span>
            </Button>
          </motion.div>
        ))}
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-white dark:bg-surface-dark flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-500 mx-auto mb-4" />
          <p className="text-gray-600 dark:text-gray-300 font-montserrat">Laster timeplan...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-white dark:bg-surface-dark flex items-center justify-center">
        <div className="text-center max-w-md mx-auto px-4">
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-6">
            <h2 className="font-bebas text-bebas-lg text-red-800 dark:text-red-200 mb-2">
              Kunne ikke laste timeplan
            </h2>
            <p className="text-red-600 dark:text-red-300 font-montserrat mb-4">{error}</p>
            <Button
              onClick={fetchSchedules}
              className="font-semibold bg-red-600 hover:bg-red-700 text-white"
            >
              Prøv igjen
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!schedules.length) {
    return (
      <div className="min-h-screen bg-white dark:bg-surface-dark">
        <ScrollToTop />
        <div className="max-w-2xl mx-auto px-4 pt-24 pb-16 text-center">
          <h1 className="font-bebas text-bebas-xl text-gray-900 dark:text-white">Timeplan</h1>
          <p className="mt-4 text-gray-600 dark:text-gray-300 font-montserrat">
            Det finnes ingen aktive timer i databasen akkurat nå.
          </p>
          <div className="mt-6">
            <Button onClick={fetchSchedules} className="bg-brand-500 hover:bg-brand-600 text-white">
              Last på nytt
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-surface-dark">
      <ScrollToTop />

      {/* Print-komponent: legges rett i <body>, så resten av siden kan fjernes helt ved utskrift */}
      {createPortal(<PrintableSchedule />, document.body)}

      {/* Desktop: top bar */}
      <div className="hidden lg:block print:hidden">
        <div className="bg-gradient-to-r from-brand-500/90 to-magenta-500/90 backdrop-blur text-white">
          <div className="max-w-6xl mx-auto px-4 py-2 flex justify-end items-center">
            <button
              onClick={handleSignUp}
              className="bg-white/20 hover:bg-white/30 text-white font-medium py-1.5 px-4 rounded-full transition-colors text-sm font-montserrat"
            >
              Meld deg på
            </button>
          </div>
        </div>
      </div>

      {/* Mobile: bottom bar */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/10 dark:bg-surface-dark/10 backdrop-blur border-t border-brand-200 dark:border-brand-700 shadow-xl print:hidden">
        <div className="px-4 py-3 flex justify-center items-center">
          <button
            onClick={handleSignUp}
            className="bg-brand-500 hover:bg-brand-600 dark:bg-brand-600 dark:hover:bg-brand-700 text-white font-medium py-2 px-6 rounded-full transition-colors font-montserrat"
          >
            Meld deg på
          </button>
        </div>
      </div>

      {/* Hero */}
      <section className="bg-gradient-to-br from-brand-50/80 to-surface-muted dark:from-brand-900/10 dark:to-surface-dark-muted pt-24 pb-4 relative overflow-hidden print:hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-magenta-400/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-brand-400/10 rounded-full blur-3xl" />

        <div className="container mx-auto px-4 md:px-6 relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
            className="text-center max-w-4xl mx-auto"
          >
            <h1 className="text-xl font-medium text-brand-600 dark:text-brand-400 uppercase tracking-wider mb-3">
              Timeplan
            </h1>
            <h2 className="font-bebas font-semibold text-bebas-xl md:text-bebas-2xl mb-6 text-gray-900 dark:text-white">
              Våre dansetimer
            </h2>
            <p className="text-lg text-gray-600 dark:text-gray-300 font-montserrat leading-relaxed">
              Se når dine favorittklasser går og finn den perfekte tiden for deg.
            </p>
            <p className="mt-4 text-base text-gray-600 dark:text-gray-300 font-montserrat leading-relaxed">
              <span className="font-semibold text-gray-900 dark:text-white">NB!</span> Alle våre
              klasser har veiledende alder; elever holdes ikke tilbake men flyttes opp når de er
              klare. Snakk med din instruktør eller ledelsen i studio hvis du ønsker veiledning, vi
              er tilgjengelige i Spond.
            </p>
            <p className="mt-4 text-lg text-gray-600 dark:text-gray-300 font-montserrat leading-relaxed">
              Når du er påmeldt kan du finne oss i spond:{" "}
              <span className="text-magenta-500 font-semibold">COGZO</span>
            </p>
          </motion.div>
        </div>
      </section>

      {/* Timeplan */}
      <section className="py-4 pb-8 px-4 bg-gradient-to-br from-brand-50/80 to-surface-muted dark:from-brand-900/10 dark:to-surface-dark-muted lg:pb-8 print:hidden">
        <div className="container mx-auto px-4 md:px-6">
          {/* Controls */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="mb-8 space-y-6"
          >
            {/* Day selector - mobile */}
            <div className="lg:hidden">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-4xl mx-auto">
                {visibleDays.map((day, index) => (
                  <motion.div
                    key={day}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.3, delay: index * 0.05 }}
                  >
                    <Button
                      onClick={() => setSelectedDay(day)}
                      className={`w-full h-12 font-montserrat font-medium rounded-full transition-all duration-200 text-xs sm:text-sm px-3 py-2 ${
                        selectedDay === day
                          ? "bg-brand-500 hover:bg-brand-600 text-white shadow-brand"
                          : "bg-white dark:bg-surface-dark border-2 border-brand-300 dark:border-brand-700 text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/30"
                      }`}
                    >
                      <span className="truncate">{day}</span>
                    </Button>
                  </motion.div>
                ))}
              </div>
            </div>

            {/* Theme filter */}
            <div className="flex flex-col items-center space-y-4">
              {/* Desktop theme buttons */}
              <div className="hidden lg:grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 max-w-4xl mx-auto">
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.2 }}
                >
                  <Button
                    onClick={() => setThemeFilter(null)}
                    className={`w-full h-10 font-montserrat font-medium rounded-full transition-all duration-200 text-xs sm:text-sm px-3 py-2 ${
                      !themeFilter
                        ? "bg-gray-800 dark:bg-white text-white dark:text-gray-900"
                        : "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600"
                    }`}
                  >
                    <span className="truncate">Alle kurs</span>
                  </Button>
                </motion.div>

                {Object.entries(THEMES).map(([theme, colors], index) => (
                  <motion.div
                    key={theme}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.2, delay: (index + 1) * 0.05 }}
                  >
                    <Button
                      onClick={() => setThemeFilter(theme)}
                      className={`w-full h-10 font-montserrat font-medium rounded-full transition-all duration-200 text-xs sm:text-sm px-3 py-2 ${
                        themeFilter === theme
                          ? `${colors.color} ${colors.textColor} shadow-brand`
                          : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
                      }`}
                    >
                      <span className="truncate">{theme}</span>
                    </Button>
                  </motion.div>
                ))}
              </div>

              {/* Mobile filters */}
              <div className="lg:hidden w-full max-w-sm space-y-4 mx-auto">
                <select
                  className="w-full bg-white dark:bg-surface-dark border-2 border-brand-300 dark:border-brand-700 text-brand-600 dark:text-brand-400 px-4 py-3 rounded-xl font-montserrat text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-all"
                  value={themeFilter ?? ""}
                  onChange={(e) => setThemeFilter(e.target.value || null)}
                >
                  <option value="">Alle kurs</option>
                  {Object.keys(THEMES).map((theme) => (
                    <option key={theme} value={theme}>
                      {theme}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-3">
                  {STUDIO_ROOMS.map((room) => (
                    <motion.div
                      key={room}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.2 }}
                    >
                      <Button
                        onClick={() => setSelectedRoom(room)}
                        className={`w-full h-10 font-montserrat font-medium rounded-full transition-all duration-200 text-xs sm:text-sm px-3 py-2 ${
                          selectedRoom === room
                            ? "bg-magenta-500 text-white shadow-lg shadow-magenta-500/25"
                            : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
                        }`}
                      >
                        <span className="truncate">{room}</span>
                      </Button>
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>

          {/* Desktop RoomSelector */}
          <RoomSelector />

          {/* Grid */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="bg-white dark:bg-surface-dark rounded-2xl shadow-brand-lg border border-brand-100/50 dark:border-brand-700/30 overflow-hidden"
          >
            {/* Mobile view */}
            <div className="lg:hidden">
              <div className="bg-brand-50 dark:bg-brand-900/20 p-3 border-b border-brand-200 dark:border-brand-700">
                <h3 className="font-bebas text-bebas-base font-semibold text-center text-gray-900 dark:text-white">
                  {selectedRoom} - {selectedDay}
                </h3>
              </div>

              <div className="schedule-grid grid grid-cols-[50px_1fr] gap-px bg-gray-200 dark:bg-gray-800">
                <div className="bg-gray-100 dark:bg-gray-700 font-montserrat font-medium text-center py-1 text-xs text-gray-700 dark:text-gray-200">
                  Tid
                </div>
                <div className="bg-gray-100 dark:bg-gray-700 font-montserrat font-medium text-center py-1 text-xs text-gray-700 dark:text-gray-200">
                  Klasse
                </div>

                {TIME_SLOTS.map((time) => (
                  <React.Fragment key={`mobile-${time}`}>
                    <div className="bg-gray-50 dark:bg-gray-600 text-xs text-center py-1 font-montserrat text-gray-600 dark:text-gray-300">
                      {time.substring(0, 5)}
                    </div>
                    <div className="relative h-6 bg-white dark:bg-gray-900">
                      {!isTimeSlotOccupied(selectedRoom, time) && renderSchedule(selectedRoom, time)}
                    </div>
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* Desktop view */}
            <div className="hidden lg:block">
              <div className="bg-brand-50 dark:bg-brand-900/20 p-4 border-b border-brand-200 dark:border-brand-700">
                <h3 className="font-bebas text-bebas-base font-semibold text-center text-gray-900 dark:text-white">
                  Timeplan -{" "}
                  {selectedRooms.length > 0 ? selectedRooms.join(" og ") : "Ingen saler valgt"}
                </h3>
              </div>

              {selectedRooms.length === 0 ? (
                <div className="p-8 text-center text-gray-500 dark:text-gray-400">
                  <p className="font-montserrat">Velg minst en sal for å vise timeplanen</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <div
                    className="grid gap-px bg-gray-200 dark:bg-gray-800 min-w-max"
                    style={{
                      gridTemplateColumns: `60px repeat(${visibleDays.length * selectedRooms.length}, minmax(90px, 1fr))`,
                    }}
                  >
                    {/* Header row */}
                    <div className="bg-gray-100 dark:bg-gray-700 font-montserrat font-medium text-center py-3 text-gray-700 dark:text-gray-200 text-xs">
                      Tid
                    </div>

                    {visibleDays.map((day) =>
                      selectedRooms.map((room) => (
                        <div
                          key={`header-${day}-${room}`}
                          className="bg-gray-100 dark:bg-gray-700 font-montserrat font-medium text-center py-1.5 text-gray-700 dark:text-gray-200 text-xs"
                        >
                          <div className="font-semibold text-xs truncate">{day}</div>
                          <div className="text-xs opacity-75 truncate">{room}</div>
                        </div>
                      )),
                    )}

                    {/* Time slots */}
                    {TIME_SLOTS.map((time) => (
                      <React.Fragment key={`desktop-week-row-${time}`}>
                        <div className="bg-gray-50 dark:bg-gray-600 text-xs text-center py-1.5 font-montserrat text-gray-600 dark:text-gray-300 flex items-center justify-center">
                          {time}
                        </div>

                        {visibleDays.map((day) =>
                          selectedRooms.map((room) => (
                            <div
                              key={`cell-${day}-${room}-${time}`}
                              className="relative h-7 bg-white dark:bg-gray-900"
                            >
                              {!isTimeSlotOccupied(room, time, day) &&
                                renderSchedule(room, time, true, day)}
                            </div>
                          )),
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>

        {/* Tips, utskrift og nivåforklaring */}
        <div>
          <p className="mt-6 text-center text-sm text-gray-500 dark:text-gray-400 font-montserrat italic">
            Trykk på en time i timeplanen for å se mer informasjon om kurset
          </p>
          <div className="mt-5 flex justify-center">
            <Button
              onClick={handleDownloadTimeplan}
              disabled={isPrinting}
              className="min-h-[44px] rounded-full bg-brand-500 hover:bg-brand-600 px-6 font-montserrat text-sm font-medium text-white transition-colors disabled:opacity-50"
            >
              <Printer className="mr-2 h-4 w-4" aria-hidden="true" />
              {isPrinting ? "Forbereder..." : "Last ned / skriv ut timeplan (PDF)"}
            </Button>
          </div>
          <LevelGuide className="mt-6" />

          <div className="text-center mt-4 text-gray-500 dark:text-gray-400 font-montserrat text-xs">
            Timeplanen er sist oppdatert 16. desember 2026. Forbehold om endringer.
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 bg-white dark:bg-surface-dark print:hidden">
        <div className="container mx-auto px-4 md:px-6">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-center max-w-3xl mx-auto"
          >
            <h3 className="font-montserrat text-3xl md:text-4xl font-medium mb-6 text-gray-900 dark:text-white">
              Ikke sikker på hvilket kurs som passer deg?
            </h3>
            <p className="text-gray-600 dark:text-gray-300 font-montserrat mb-8 text-lg">
              Kontakt oss på kontakt@urbanstudios.no eller benytt vårt kontaktskjema, så hjelper vi
              deg med å finne det perfekte kurset basert på dine behov!
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
              <Link to="/kontakt" className="w-full sm:w-auto">
                <Button
                  variant="outline"
                  className="font-semibold rounded-full bg-white/80 border-brand-300 text-brand-700 hover:bg-brand-50 hover:text-brand-800 dark:bg-transparent dark:border-brand-700 dark:text-brand-400 dark:hover:bg-brand-900/30 dark:hover:text-brand-300"
                >
                  Kontakt oss
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      <Dialog
        open={!!selectedSchedule}
        onOpenChange={(open) => {
          if (!open) setSelectedSchedule(null);
        }}
      >
        {selectedSchedule &&
          (() => {
            const theme = getThemeFromClass(selectedSchedule.dance_class);
            const themeColors = getThemeColors(theme as keyof typeof THEMES);
            const instructor =
              selectedSchedule.substitute_instructor || selectedSchedule.dance_class?.instructor;
            const isFull =
              !!selectedSchedule.maxStudents &&
              (selectedSchedule.currentStudents || 0) >= selectedSchedule.maxStudents;

            // Full notat-tekst i modalen
            const specialNote = getSpecialNote(selectedSchedule);

            return (
              <DialogContent className="w-[95vw] max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-surface-dark mx-auto my-2 sm:my-8 p-4 sm:p-6">
                <DialogHeader className="space-y-2">
                  <DialogTitle className="text-xl sm:text-2xl font-bebas text-gray-900 dark:text-white pr-8">
                    {selectedSchedule.dance_class.name}
                  </DialogTitle>
                  {selectedSchedule.dance_class.description && (
                    <DialogDescription className="text-sm sm:text-base text-start font-montserrat text-gray-600 dark:text-gray-300">
                      {selectedSchedule.dance_class.description}
                    </DialogDescription>
                  )}
                </DialogHeader>

                <div className="space-y-4 mt-2">
                  <div
                    className={`p-4 rounded-lg border ${themeColors.color} ${themeColors.textColor} ${themeColors.borderColor}`}
                  >
                    <div className="flex items-center gap-2 font-montserrat font-semibold">
                      <Calendar className="h-4 w-4" />
                      {selectedSchedule.day}
                    </div>
                    <div className="flex items-center gap-2 mt-1 font-montserrat">
                      <Clock className="h-4 w-4" />
                      {selectedSchedule.start_time.substring(0, 5)} -{" "}
                      {selectedSchedule.end_time.substring(0, 5)}
                    </div>
                    <div className="flex items-center gap-2 mt-1 font-montserrat">
                      <MapPin className="h-4 w-4" />
                      {selectedSchedule.room}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-surface-dark-muted rounded-lg border border-brand-100/50 dark:border-brand-700/30">
                      <User className="h-4 w-4 text-brand-500 flex-shrink-0" />
                      <div className="min-w-0">
                        <div className="font-montserrat font-semibold text-gray-900 dark:text-white text-sm">
                          Instruktør
                        </div>
                        <div className="text-xs text-gray-600 dark:text-gray-300 font-montserrat truncate">
                          {instructor}
                          {selectedSchedule.substitute_instructor && (
                            <span className="opacity-70"> (vikar)</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-surface-dark-muted rounded-lg border border-brand-100/50 dark:border-brand-700/30">
                      <Users className="h-4 w-4 text-brand-500 flex-shrink-0" />
                      <div className="min-w-0">
                        <div className="font-montserrat font-semibold text-gray-900 dark:text-white text-sm">
                          Anbefalt alder
                        </div>
                        <div className="text-xs text-gray-600 dark:text-gray-300 font-montserrat">
                          {selectedSchedule.dance_class.age}
                        </div>
                      </div>
                    </div>
                  </div>

                  {!!selectedSchedule.maxStudents && selectedSchedule.maxStudents > 0 && (
                    <div className="p-3 bg-gray-50 dark:bg-surface-dark-muted rounded-lg border border-brand-100/50 dark:border-brand-700/30">
                      <div className="flex justify-between text-sm font-montserrat mb-1">
                        <span className="text-gray-700 dark:text-gray-200">Påmeldte</span>
                        <span
                          className={
                            isFull ? "text-red-600 font-semibold" : "text-gray-700 dark:text-gray-200"
                          }
                        >
                          {selectedSchedule.currentStudents || 0}/{selectedSchedule.maxStudents}
                          {isFull && " (fullt)"}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${isFull ? "bg-red-500" : "bg-brand-500"}`}
                          style={{
                            width: `${Math.min(
                              100,
                              ((selectedSchedule.currentStudents || 0) /
                                selectedSchedule.maxStudents) *
                                100,
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {specialNote && (
                    <div className="p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg text-sm font-montserrat text-amber-800 dark:text-amber-200">
                      <div className="mb-1 font-semibold">Merk</div>
                      {specialNote}
                    </div>
                  )}
                </div>

                <DialogFooter className="mt-6 flex-col gap-2 sm:flex-row">
                  <Link to="/registration" className="w-full">
                    <Button
                      className="w-full bg-brand-500 hover:bg-brand-600 text-white font-medium"
                      onClick={() => setSelectedSchedule(null)}
                    >
                      Meld deg på
                    </Button>
                  </Link>
                  <Button
                    variant="outline"
                    className="w-full font-medium border-2 border-brand-300 text-brand-600 hover:bg-brand-50 dark:border-brand-700 dark:text-brand-400 dark:hover:bg-brand-900/30"
                    onClick={() => setSelectedSchedule(null)}
                  >
                    Lukk
                  </Button>
                </DialogFooter>
              </DialogContent>
            );
          })()}
      </Dialog>
    </div>
  );
}