import type {
  BusinessPublicSettings,
  BusySlot,
  DayBreak,
  ServiceItem,
} from '../types/beautyAgenda';
import {
  minutesToTime,
  timeToMinutes,
  todayDateStr,
} from '../utils/formatters';

export interface TimeSlotOption {
  startMinutes: number;
  endMinutes: number;
  blockEndMinutes: number;
  startTime: string;
  endTime: string;
  available: boolean;
  reason?: string;
}

function normalizeCustomSlots(raw?: string[]): number[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const parsed = raw
    .map((t) => timeToMinutes(t))
    .filter((m) => Number.isFinite(m) && m >= 0 && m < 1440);
  return Array.from(new Set(parsed)).sort((a, b) => a - b);
}

export function getDayScheduleForDate(
  dateStr: string,
  settings: BusinessPublicSettings
): {
  enabled: boolean;
  startMinutes: number;
  endMinutes: number;
  breaks: DayBreak[];
  customSlots: number[];
  note?: string;
} {
  const special = settings.specialDates?.[dateStr];
  if (special) {
    if (special.closed) {
      return {
        enabled: false,
        startMinutes: 0,
        endMinutes: 0,
        breaks: [],
        customSlots: [],
        note: special.note || 'Día no disponible',
      };
    }
    const specialCustom = normalizeCustomSlots(special.customSlots);
    return {
      enabled: true,
      startMinutes: timeToMinutes(special.start || '09:00'),
      endMinutes: timeToMinutes(special.end || '18:00'),
      breaks: special.breaks || [],
      customSlots: specialCustom,
      note: special.note,
    };
  }

  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  const dayIndex = String(new Date(y, m - 1, d).getDay());
  const dayCfg = settings.weeklySchedule?.[dayIndex];
  if (!dayCfg || !dayCfg.enabled) {
    return {
      enabled: false,
      startMinutes: 0,
      endMinutes: 0,
      breaks: [],
      customSlots: [],
      note: 'Día sin atención',
    };
  }
  return {
    enabled: true,
    startMinutes: timeToMinutes(dayCfg.start),
    endMinutes: timeToMinutes(dayCfg.end),
    breaks: dayCfg.breaks || [],
    customSlots: normalizeCustomSlots(dayCfg.customSlots),
  };
}

export function isSlotActiveBusy(slot: BusySlot, nowMs: number): boolean {
  if (slot.status === 'released') return false;
  if (slot.status === 'hold' && slot.expiresAtMs && slot.expiresAtMs < nowMs) {
    return false;
  }
  return true;
}

export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd && aEnd > bStart;
}

export function computeAvailableSlotsForDate(params: {
  date: string;
  service: ServiceItem;
  settings: BusinessPublicSettings;
  busySlots: BusySlot[];
  ignoreAppointmentId?: string;
  stepMinutes?: number;
}): {
  dayEnabled: boolean;
  dayNote?: string;
  slots: TimeSlotOption[];
} {
  const {
    date,
    service,
    settings,
    busySlots,
    ignoreAppointmentId,
    stepMinutes = 30,
  } = params;

  const dayCfg = getDayScheduleForDate(date, settings);
  if (!dayCfg.enabled) {
    return { dayEnabled: false, dayNote: dayCfg.note, slots: [] };
  }

  const now = new Date();
  const nowMs = now.getTime();
  const isToday = date === todayDateStr();
  const currentMinutesWithLead = now.getHours() * 60 + now.getMinutes() + 15;

  const prepBuffer =
    typeof service.prepBufferMinutes === 'number'
      ? service.prepBufferMinutes
      : settings.defaultBufferMinutes;
  const serviceDuration = service.durationMinutes;
  const totalBlock = serviceDuration + prepBuffer;

  const activeBusy = busySlots.filter(
    (s) =>
      s.date === date &&
      s.appointmentId !== ignoreAppointmentId &&
      isSlotActiveBusy(s, nowMs)
  );

  const breakIntervals = dayCfg.breaks.map((b) => ({
    start: timeToMinutes(b.start),
    end: timeToMinutes(b.end),
  }));

  const slots: TimeSlotOption[] = [];

  const candidateStarts: number[] = [];
  if (dayCfg.customSlots.length > 0) {
    candidateStarts.push(...dayCfg.customSlots);
  } else {
    for (
      let start = dayCfg.startMinutes;
      start + serviceDuration <= dayCfg.endMinutes;
      start += stepMinutes
    ) {
      candidateStarts.push(start);
    }
  }

  for (const start of candidateStarts) {
    const end = start + serviceDuration;
    const blockEnd = Math.min(1440, start + totalBlock);

    if (isToday && start < currentMinutesWithLead) {
      continue;
    }

    // Service must finish by day closing time
    if (end > dayCfg.endMinutes) {
      continue;
    }

    const hitsBreak = breakIntervals.some((br) =>
      intervalsOverlap(start, end, br.start, br.end)
    );
    if (hitsBreak) {
      slots.push({
        startMinutes: start,
        endMinutes: end,
        blockEndMinutes: blockEnd,
        startTime: minutesToTime(start),
        endTime: minutesToTime(end),
        available: false,
        reason: 'Pausa / Descanso',
      });
      continue;
    }

    const hitsBusy = activeBusy.some((busy) =>
      intervalsOverlap(start, blockEnd, busy.startMinutes, busy.endMinutes)
    );

    slots.push({
      startMinutes: start,
      endMinutes: end,
      blockEndMinutes: blockEnd,
      startTime: minutesToTime(start),
      endTime: minutesToTime(end),
      available: !hitsBusy,
      reason: hitsBusy ? 'Ocupado' : undefined,
    });
  }

  return { dayEnabled: true, dayNote: dayCfg.note, slots };
}

export function getClaimMinutesList(
  startMinutes: number,
  endMinutes: number
): number[] {
  const step = 15;
  const firstCell = Math.floor(startMinutes / step) * step;
  const cells: number[] = [];
  for (let m = firstCell; m < endMinutes; m += step) {
    cells.push(m);
  }
  return cells;
}

export interface GeneralScheduleSlot {
  startMinutes: number;
  startTime: string;
  available: boolean;
  reason?: string;
}

export function computeGeneralSlotsForDate(params: {
  date: string;
  settings: BusinessPublicSettings;
  busySlots: BusySlot[];
  minDurationMinutes?: number;
  stepMinutes?: number;
}): {
  dayEnabled: boolean;
  dayNote?: string;
  slots: GeneralScheduleSlot[];
} {
  const {
    date,
    settings,
    busySlots,
    minDurationMinutes = 30,
    stepMinutes = 30,
  } = params;

  const dayCfg = getDayScheduleForDate(date, settings);
  if (!dayCfg.enabled) {
    return { dayEnabled: false, dayNote: dayCfg.note, slots: [] };
  }

  const now = new Date();
  const nowMs = now.getTime();
  const isToday = date === todayDateStr();
  const currentMinutesWithLead = now.getHours() * 60 + now.getMinutes() + 15;

  const activeBusy = busySlots.filter(
    (s) => s.date === date && isSlotActiveBusy(s, nowMs)
  );

  const breakIntervals = dayCfg.breaks.map((b) => ({
    start: timeToMinutes(b.start),
    end: timeToMinutes(b.end),
  }));

  const slots: GeneralScheduleSlot[] = [];

  if (dayCfg.customSlots.length > 0) {
    for (const start of dayCfg.customSlots) {
      if (isToday && start < currentMinutesWithLead) {
        continue;
      }

      const windowEnd = start + minDurationMinutes;
      const hitsBreak = breakIntervals.some((br) =>
        intervalsOverlap(start, windowEnd, br.start, br.end)
      );
      if (hitsBreak) {
        continue;
      }

      const hitsBusy = activeBusy.some((busy) =>
        intervalsOverlap(start, windowEnd, busy.startMinutes, busy.endMinutes)
      );

      slots.push({
        startMinutes: start,
        startTime: minutesToTime(start),
        available: !hitsBusy,
        reason: hitsBusy ? 'Ocupado' : undefined,
      });
    }
  } else {
    for (
      let start = dayCfg.startMinutes;
      start + minDurationMinutes <= dayCfg.endMinutes;
      start += stepMinutes
    ) {
      if (isToday && start < currentMinutesWithLead) {
        continue;
      }

      const windowEnd = start + stepMinutes;
      const hitsBreak = breakIntervals.some((br) =>
        intervalsOverlap(start, windowEnd, br.start, br.end)
      );
      if (hitsBreak) {
        continue;
      }

      const hitsBusy = activeBusy.some((busy) =>
        intervalsOverlap(start, start + minDurationMinutes, busy.startMinutes, busy.endMinutes)
      );

      slots.push({
        startMinutes: start,
        startTime: minutesToTime(start),
        available: !hitsBusy,
        reason: hitsBusy ? 'Ocupado' : undefined,
      });
    }
  }

  return { dayEnabled: true, dayNote: dayCfg.note, slots };
}

export function doesServiceFitAtSlot(params: {
  date: string;
  startMinutes: number;
  service: ServiceItem;
  settings: BusinessPublicSettings;
  busySlots: BusySlot[];
  ignoreAppointmentId?: string;
}): {
  fits: boolean;
  reason?: string;
  endMinutes: number;
  blockEndMinutes: number;
} {
  const {
    date,
    startMinutes,
    service,
    settings,
    busySlots,
    ignoreAppointmentId,
  } = params;

  const prepBuffer =
    typeof service.prepBufferMinutes === 'number'
      ? service.prepBufferMinutes
      : settings.defaultBufferMinutes;
  const serviceDuration = service.durationMinutes;
  const endMinutes = startMinutes + serviceDuration;
  const blockEndMinutes = Math.min(1440, startMinutes + serviceDuration + prepBuffer);

  const dayCfg = getDayScheduleForDate(date, settings);
  if (!dayCfg.enabled) {
    return {
      fits: false,
      reason: dayCfg.note || 'Día sin atención programada.',
      endMinutes,
      blockEndMinutes,
    };
  }

  if (startMinutes < dayCfg.startMinutes || endMinutes > dayCfg.endMinutes) {
    return {
      fits: false,
      reason: 'La duración de este servicio supera la hora de cierre.',
      endMinutes,
      blockEndMinutes,
    };
  }

  const now = new Date();
  const nowMs = now.getTime();
  const isToday = date === todayDateStr();
  const currentMinutesWithLead = now.getHours() * 60 + now.getMinutes() + 15;
  if (isToday && startMinutes < currentMinutesWithLead) {
    return {
      fits: false,
      reason: 'Este horario ya pasó.',
      endMinutes,
      blockEndMinutes,
    };
  }

  const breakIntervals = dayCfg.breaks.map((b) => ({
    start: timeToMinutes(b.start),
    end: timeToMinutes(b.end),
  }));
  const hitsBreak = breakIntervals.some((br) =>
    intervalsOverlap(startMinutes, endMinutes, br.start, br.end)
  );
  if (hitsBreak) {
    return {
      fits: false,
      reason: 'Coincide con una pausa de descanso del estudio.',
      endMinutes,
      blockEndMinutes,
    };
  }

  const activeBusy = busySlots.filter(
    (s) =>
      s.date === date &&
      s.appointmentId !== ignoreAppointmentId &&
      isSlotActiveBusy(s, nowMs)
  );
  const hitsBusy = activeBusy.some((busy) =>
    intervalsOverlap(startMinutes, blockEndMinutes, busy.startMinutes, busy.endMinutes)
  );
  if (hitsBusy) {
    return {
      fits: false,
      reason: 'Se cruza con otro turno ya reservado.',
      endMinutes,
      blockEndMinutes,
    };
  }

  return {
    fits: true,
    endMinutes,
    blockEndMinutes,
  };
}
