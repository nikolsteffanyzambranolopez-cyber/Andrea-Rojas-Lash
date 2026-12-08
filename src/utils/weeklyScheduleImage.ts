import { getDayScheduleForDate, intervalsOverlap, isSlotActiveBusy } from '../services/availabilityEngine';
import type {
  Appointment,
  BusinessPublicSettings,
  BusySlot,
} from '../types/beautyAgenda';
import {
  formatShortDateEs,
  formatTime12h,
  getWeekMonToSatDates,
  timeToMinutes,
  todayDateStr,
} from './formatters';

export type ScheduleSlotState = 'available' | 'busy' | 'past';

export interface WeeklyScheduleDaySlot {
  startMinutes: number;
  timeLabel: string;
  state: ScheduleSlotState;
}

export interface WeeklyScheduleDayColumn {
  dateStr: string;
  weekdayUpper: string;
  shortDate: string;
  enabled: boolean;
  hoursLabel: string;
  slots: WeeklyScheduleDaySlot[];
}

export interface WeeklyScheduleData {
  weekMonday: string;
  weekStartLabel: string;
  weekEndLabel: string;
  yearLabel: string;
  days: WeeklyScheduleDayColumn[];
}

const WEEKDAYS_UPPER = ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];

export function buildWeeklyScheduleData(params: {
  weekMonday: string;
  settings: BusinessPublicSettings;
  busySlots: BusySlot[];
  appointments: Appointment[];
  slotStepMinutes?: 30 | 60;
  includeOccupied?: boolean;
  includeAvailable?: boolean;
}): WeeklyScheduleData {
  const {
    weekMonday,
    settings,
    busySlots,
    appointments,
    slotStepMinutes = 60,
    includeOccupied = true,
    includeAvailable = true,
  } = params;

  const weekDates = getWeekMonToSatDates(weekMonday);
  const now = new Date();
  const nowMs = now.getTime();
  const today = todayDateStr();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const days: WeeklyScheduleDayColumn[] = weekDates.map((dateStr, idx) => {
    const dayCfg = getDayScheduleForDate(dateStr, settings);
    const shortDate = formatShortDateEs(dateStr);

    if (!dayCfg.enabled) {
      return {
        dateStr,
        weekdayUpper: WEEKDAYS_UPPER[idx] || 'DÍA',
        shortDate,
        enabled: false,
        hoursLabel: 'Sin atención',
        slots: [],
      };
    }

    // Collect strictly anonymous busy intervals from both busy_slots and active appointments
    const occupiedIntervals: Array<{ start: number; end: number }> = [];

    for (const slot of busySlots) {
      if (slot.date === dateStr && isSlotActiveBusy(slot, nowMs)) {
        occupiedIntervals.push({ start: slot.startMinutes, end: slot.endMinutes });
      }
    }

    for (const apt of appointments) {
      if (
        apt.date === dateStr &&
        !['cancelada', 'no_asistio', 'vencida'].includes(apt.appointmentStatus)
      ) {
        const totalEnd = Math.max(
          apt.endMinutes,
          apt.startMinutes + (apt.serviceDurationMinutes || 60) + (apt.prepBufferMinutes || 0)
        );
        occupiedIntervals.push({ start: apt.startMinutes, end: totalEnd });
      }
    }

    const breakIntervals = dayCfg.breaks.map((b) => ({
      start: timeToMinutes(b.start),
      end: timeToMinutes(b.end),
    }));

    const candidateStarts: number[] = [];
    const checkWindow = dayCfg.customSlots.length > 0 ? 45 : slotStepMinutes;

    if (dayCfg.customSlots.length > 0) {
      candidateStarts.push(...dayCfg.customSlots);
    } else {
      for (
        let start = dayCfg.startMinutes;
        start + slotStepMinutes <= dayCfg.endMinutes;
        start += slotStepMinutes
      ) {
        candidateStarts.push(start);
      }
    }

    const slots: WeeklyScheduleDaySlot[] = [];
    for (const start of candidateStarts) {
      const end = start + checkWindow;

      // Skip breaks (lunch / rest windows) so they never appear as bookable
      const hitsBreak = breakIntervals.some((br) =>
        intervalsOverlap(start, end, br.start, br.end)
      );
      if (hitsBreak) continue;

      const isOccupied = occupiedIntervals.some((occ) =>
        intervalsOverlap(start, end, occ.start, occ.end)
      );

      const isPastSlot = dateStr < today || (dateStr === today && start <= nowMinutes);

      let state: ScheduleSlotState;
      if (isOccupied) {
        state = 'busy';
      } else if (isPastSlot) {
        state = 'past';
      } else {
        state = 'available';
      }

      if (state === 'busy' && !includeOccupied) continue;
      if (state === 'available' && !includeAvailable) continue;
      if (state === 'past' && !includeAvailable) continue;

      slots.push({
        startMinutes: start,
        timeLabel: formatTime12h(start),
        state,
      });
    }

    const hoursLabel =
      dayCfg.customSlots.length > 0
        ? `${dayCfg.customSlots.length} turnos · ${formatTime12h(dayCfg.customSlots[0])} – ${formatTime12h(dayCfg.customSlots[dayCfg.customSlots.length - 1])}`
        : `${formatTime12h(dayCfg.startMinutes)} – ${formatTime12h(dayCfg.endMinutes)}`;

    return {
      dateStr,
      weekdayUpper: WEEKDAYS_UPPER[idx] || 'DÍA',
      shortDate,
      enabled: true,
      hoursLabel,
      slots,
    };
  });

  return {
    weekMonday,
    weekStartLabel: formatShortDateEs(weekDates[0]),
    weekEndLabel: formatShortDateEs(weekDates[weekDates.length - 1]),
    yearLabel: weekDates[0].slice(0, 4),
    days,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export async function renderWeeklySchedulePng(params: {
  schedule: WeeklyScheduleData;
  professionalDisplayName?: string;
  businessName?: string;
  whatsappPhone?: string;
  address?: string;
}): Promise<{ dataUrl: string; blob: Blob; filename: string }> {
  const {
    schedule,
    professionalDisplayName = 'Andrea Rojas',
    businessName = 'Andrea Rojas · Lash Studio',
    whatsappPhone = '+57 321 527 8069',
    address = 'Indianápolis, Mz 3 Casa 22 · Popayán',
  } = params;

  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts if font loading fails
    }
  }

  const width = 1080;
  const padX = 48;
  const gapX = 24;
  const gapY = 24;
  const cardWidth = (width - padX * 2 - gapX) / 2;

  const headerHeight = 250;
  const footerHeight = 128;
  const cardHeaderHeight = 76;
  const rowHeight = 42;
  const cardPaddingBottom = 18;

  // Compute row height per 2-column row pair (Mon/Tue, Wed/Thu, Fri/Sat)
  const rowHeights: number[] = [];
  for (let r = 0; r < 3; r++) {
    const leftDay = schedule.days[r * 2];
    const rightDay = schedule.days[r * 2 + 1];
    const maxSlots = Math.max(
      leftDay?.enabled ? Math.max(1, leftDay.slots.length) : 2,
      rightDay?.enabled ? Math.max(1, rightDay.slots.length) : 2
    );
    rowHeights.push(cardHeaderHeight + maxSlots * rowHeight + cardPaddingBottom);
  }

  const gridTotalHeight = rowHeights.reduce((sum, h) => sum + h, 0) + gapY * 2;
  const totalHeight = Math.max(1280, headerHeight + gridTotalHeight + footerHeight + 36);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No fue posible inicializar el generador de imagen.');
  }

  // Background
  ctx.fillStyle = '#FAF8F6';
  ctx.fillRect(0, 0, width, totalHeight);

  // Subtle top brand stripe
  ctx.fillStyle = '#9D5C63';
  ctx.fillRect(0, 0, width, 10);

  // Header Card
  drawRoundedRect(ctx, padX, 34, width - padX * 2, 198, 22);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E8E2DC';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Eyebrow
  ctx.fillStyle = '#9D5C63';
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(businessName.toUpperCase(), padX + 34, 78);

  // Main Title: Agenda semanal
  ctx.fillStyle = '#1F1B1A';
  ctx.font = '600 54px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('Agenda semanal', padX + 34, 134);

  // Professional + Week Range
  ctx.fillStyle = '#6E6560';
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${professionalDisplayName}  ·  Lunes ${schedule.weekStartLabel} – Sábado ${schedule.weekEndLabel} (${schedule.yearLabel})`,
    padX + 34,
    172
  );

  // Legend badges on top-right / bottom-left of header
  const drawLegendChip = (
    x: number,
    y: number,
    label: string,
    bg: string,
    border: string,
    dot: string,
    textCol: string
  ): number => {
    ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
    const textW = ctx.measureText(label).width;
    const chipW = textW + 44;
    drawRoundedRect(ctx, x, y, chipW, 32, 8);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x + 16, y + 16, 5, 0, Math.PI * 2);
    ctx.fillStyle = dot;
    ctx.fill();

    ctx.fillStyle = textCol;
    ctx.fillText(label, x + 28, y + 22);
    return chipW;
  };

  const chip1W = drawLegendChip(
    padX + 34,
    188,
    'DISPONIBLE',
    '#ECFDF5',
    '#A7F3D0',
    '#047857',
    '#065F46'
  );
  drawLegendChip(
    padX + 34 + chip1W + 12,
    188,
    'OCUPADO',
    '#F7ECEE',
    '#DFC5C8',
    '#9D5C63',
    '#7E454B'
  );

  // Day cards (2 cols x 3 rows)
  let currentY = headerHeight;
  for (let row = 0; row < 3; row++) {
    const cardH = rowHeights[row];
    for (let col = 0; col < 2; col++) {
      const day = schedule.days[row * 2 + col];
      if (!day) continue;
      const cardX = padX + col * (cardWidth + gapX);

      // Card container
      drawRoundedRect(ctx, cardX, currentY, cardWidth, cardH, 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#E8E2DC';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Card header bar
      ctx.save();
      drawRoundedRect(ctx, cardX, currentY, cardWidth, cardHeaderHeight, 18);
      ctx.clip();
      ctx.fillStyle = day.enabled ? '#F7ECEE' : '#F3EFEA';
      ctx.fillRect(cardX, currentY, cardWidth, cardHeaderHeight);
      ctx.restore();

      // Divider line under card header
      ctx.beginPath();
      ctx.moveTo(cardX, currentY + cardHeaderHeight);
      ctx.lineTo(cardX + cardWidth, currentY + cardHeaderHeight);
      ctx.strokeStyle = '#E8E2DC';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Day Title + Short Date
      ctx.fillStyle = '#1F1B1A';
      ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(day.weekdayUpper, cardX + 22, currentY + 34);

      ctx.fillStyle = '#9D5C63';
      ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
      const dateW = ctx.measureText(day.shortDate).width;
      ctx.fillText(day.shortDate, cardX + cardWidth - 22 - dateW, currentY + 34);

      // Attention hours
      ctx.fillStyle = '#6E6560';
      ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(day.hoursLabel, cardX + 22, currentY + 58);

      // Slots list
      const bodyStartY = currentY + cardHeaderHeight + 10;
      if (!day.enabled) {
        ctx.fillStyle = '#8A807A';
        ctx.font = '500 17px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText('Día sin atención programada', cardX + 22, bodyStartY + 38);
      } else if (day.slots.length === 0) {
        ctx.fillStyle = '#8A807A';
        ctx.font = '500 17px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText('Sin espacios por mostrar', cardX + 22, bodyStartY + 38);
      } else {
        day.slots.forEach((slot, sIdx) => {
          const rowY = bodyStartY + sIdx * rowHeight;
          const centerY = rowY + rowHeight / 2;

          if (sIdx > 0) {
            ctx.beginPath();
            ctx.moveTo(cardX + 18, rowY);
            ctx.lineTo(cardX + cardWidth - 18, rowY);
            ctx.strokeStyle = '#F1ECE8';
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          // Time label (strictly no client PII)
          ctx.fillStyle = slot.state === 'past' ? '#9C928C' : '#1F1B1A';
          ctx.font = '600 18px "JetBrains Mono", "Plus Jakarta Sans", monospace';
          ctx.fillText(slot.timeLabel, cardX + 22, centerY + 6);

          // Status badge
          let badgeText = 'DISPONIBLE';
          let badgeBg = '#ECFDF5';
          let badgeBorder = '#A7F3D0';
          let badgeColor = '#065F46';

          if (slot.state === 'busy') {
            badgeText = 'OCUPADO';
            badgeBg = '#F7ECEE';
            badgeBorder = '#DFC5C8';
            badgeColor = '#7E454B';
          } else if (slot.state === 'past') {
            badgeText = 'CERRADO';
            badgeBg = '#F3EFEA';
            badgeBorder = '#E8E2DC';
            badgeColor = '#8A807A';
          }

          ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
          const textW = ctx.measureText(badgeText).width;
          const badgeW = textW + 24;
          const badgeH = 26;
          const badgeX = cardX + cardWidth - 20 - badgeW;
          const badgeY = centerY - badgeH / 2;

          drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 6);
          ctx.fillStyle = badgeBg;
          ctx.fill();
          ctx.strokeStyle = badgeBorder;
          ctx.lineWidth = 1.2;
          ctx.stroke();

          ctx.fillStyle = badgeColor;
          ctx.fillText(badgeText, badgeX + 12, centerY + 5);
        });
      }
    }

    currentY += cardH + gapY;
  }

  // Footer Card
  const footerY = totalHeight - footerHeight - 24;
  drawRoundedRect(ctx, padX, footerY, width - padX * 2, footerHeight - 10, 18);
  ctx.fillStyle = '#1F1B1A';
  ctx.fill();

  ctx.fillStyle = '#D9A7AD';
  ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('AGENDA EN LÍNEA: andrea-rojas-lash.vercel.app', padX + 30, footerY + 42);

  ctx.fillStyle = '#FAF8F6';
  ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${professionalDisplayName}  ·  WhatsApp ${whatsappPhone}`,
    padX + 30,
    footerY + 76
  );

  ctx.fillStyle = '#CFC6C0';
  ctx.font = '400 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(address, padX + 30, footerY + 102);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('No fue posible exportar la imagen PNG.'));
    }, 'image/png');
  });

  const dataUrl = canvas.toDataURL('image/png');
  const filename = `agenda-semanal-andrea-rojas-${schedule.weekMonday}.png`;

  return { dataUrl, blob, filename };
}
