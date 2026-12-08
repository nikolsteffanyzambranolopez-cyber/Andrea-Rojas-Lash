import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  Appointment,
  AppointmentHistoryEntry,
  AppointmentSource,
  AppointmentStatus,
  BusinessPaymentSettings,
  BusinessPublicSettings,
  ClientProfile,
  DepositCalculation,
  DepositType,
  NotificationType,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PublicBooking,
  ServiceItem,
  WaitlistEntry,
  WhatsAppVerification,
  WhatsAppVerificationAppointmentSummary,
} from '../types/beautyAgenda';
import {
  calculateDepositAmount,
  computeClientNameHash,
  generateDocId,
  generateSecureCode,
  minutesToTime,
  normalizePhoneKey,
} from '../utils/formatters';
import { getClaimMinutesList } from './availabilityEngine';
import {
  DEFAULT_LASH_SERVICES,
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PUBLIC_SETTINGS,
} from './defaultData';

function claimDocId(date: string, minute: number): string {
  return `${date}_${minute}`;
}

function nowHistory(
  actor: AppointmentHistoryEntry['actor'],
  action: string,
  detail: string
): AppointmentHistoryEntry {
  return {
    at: new Date().toISOString(),
    actor,
    action,
    detail,
  };
}

export async function ensureAdminAndInitialData(): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  try {
    const adminRef = doc(db, 'admins', user.uid);
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      const admData = adminSnap.data();
      const needsEmailSync = user.email && admData.email !== user.email;
      const needsNameSync =
        typeof admData.displayName === 'string' && admData.displayName.includes('Diamante');
      if (needsEmailSync || needsNameSync) {
        await updateDoc(adminRef, {
          ...(needsEmailSync ? { email: user.email } : {}),
          ...(needsNameSync ? { displayName: 'Andrea Rojas' } : {}),
        });
      }
    }

    const publicRef = doc(db, 'business_settings', 'public');
    const publicSnap = await getDoc(publicRef);
    if (!publicSnap.exists()) {
      await setDoc(publicRef, {
        ...DEFAULT_PUBLIC_SETTINGS,
        updatedAt: serverTimestamp(),
      });
    } else {
      const pubData = publicSnap.data() as BusinessPublicSettings;
      const needsBrandSync =
        (pubData.whatsappNumber === '573001234567' &&
          (pubData.businessName === 'Atelier Lumière Lash Studio' ||
            pubData.professionalName?.includes('Camila Mendoza'))) ||
        pubData.professionalName?.includes('Diamante');
      const isPlaceholderAddress =
        !pubData.address ||
        pubData.address.trim() === '' ||
        pubData.address === 'Atención con cita previa · Estudio privado';
      const needsMapsSync = !pubData.googleMapsUrl || pubData.googleMapsUrl.trim() === '';
      const needsAvatarSync =
        !pubData.avatarUrl ||
        pubData.avatarUrl.trim() === '' ||
        pubData.avatarUrl === '/src/assets/images/pro_avatar_lashista_1796343856974.jpg';

      const needsNewTurnSchedule = !Array.isArray(pubData.weeklySchedule?.['1']?.customSlots);

      if (needsNewTurnSchedule) {
        await clearAllBookingsAndTurnsAdmin({ clearClients: true });
      }

      if (
        needsBrandSync ||
        isPlaceholderAddress ||
        needsMapsSync ||
        needsAvatarSync ||
        needsNewTurnSchedule
      ) {
        await updateDoc(publicRef, {
          ...(needsBrandSync
            ? {
                businessName: DEFAULT_PUBLIC_SETTINGS.businessName,
                professionalName: DEFAULT_PUBLIC_SETTINGS.professionalName,
                tagline: pubData.tagline || DEFAULT_PUBLIC_SETTINGS.tagline,
                whatsappNumber: DEFAULT_PUBLIC_SETTINGS.whatsappNumber,
                instagramHandle: pubData.instagramHandle || DEFAULT_PUBLIC_SETTINGS.instagramHandle,
                bookingSlug: DEFAULT_PUBLIC_SETTINGS.bookingSlug,
              }
            : {}),
          ...(isPlaceholderAddress ? { address: DEFAULT_PUBLIC_SETTINGS.address } : {}),
          ...(needsMapsSync ? { googleMapsUrl: DEFAULT_PUBLIC_SETTINGS.googleMapsUrl } : {}),
          ...(needsAvatarSync ? { avatarUrl: DEFAULT_PUBLIC_SETTINGS.avatarUrl } : {}),
          ...(needsNewTurnSchedule
            ? {
                weeklySchedule: DEFAULT_PUBLIC_SETTINGS.weeklySchedule,
                specialDates: {},
              }
            : {}),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const paymentRef = doc(db, 'business_settings', 'payment_methods');
    const paymentSnap = await getDoc(paymentRef);
    if (!paymentSnap.exists()) {
      await setDoc(paymentRef, {
        ...DEFAULT_PAYMENT_SETTINGS,
        updatedAt: serverTimestamp(),
      });
    } else {
      const payData = paymentSnap.data() as BusinessPaymentSettings;
      if (
        (payData.nequiNumber === '300 123 4567' && payData.accountHolder === 'Camila Mendoza') ||
        payData.accountHolder?.includes('Diamante')
      ) {
        await updateDoc(paymentRef, {
          accountHolder: DEFAULT_PAYMENT_SETTINGS.accountHolder,
          nequiNumber: DEFAULT_PAYMENT_SETTINGS.nequiNumber,
          daviplataNumber: DEFAULT_PAYMENT_SETTINGS.daviplataNumber,
          updatedAt: serverTimestamp(),
        });
      }
    }

    const servicesSnap = await getDocs(collection(db, 'services'));
    if (servicesSnap.empty) {
      const batch = writeBatch(db);
      for (const srv of DEFAULT_LASH_SERVICES) {
        const { id: srvId, ...srvData } = srv;
        batch.set(doc(db, 'services', srvId), {
          ...srvData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } else {
      const pestaninaDoc = servicesSnap.docs.find((d) => d.id === 'srv_pestanina');
      const megaDoc = servicesSnap.docs.find((d) => d.id === 'srv_mega_7d');
      const retoqueDoc = servicesSnap.docs.find((d) => d.id === 'srv_retoque');
      if (
        pestaninaDoc &&
        megaDoc &&
        pestaninaDoc.data().price === 105000 &&
        megaDoc.data().price === 195000
      ) {
        const updateBatch = writeBatch(db);
        for (const srv of DEFAULT_LASH_SERVICES) {
          const { id: srvId, ...srvData } = srv;
          updateBatch.set(doc(db, 'services', srvId), {
            ...srvData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await updateBatch.commit();
      } else if (
        retoqueDoc &&
        pestaninaDoc &&
        retoqueDoc.data().displayOrder === 10 &&
        pestaninaDoc.data().displayOrder === 1
      ) {
        // Put Retoque o mantenimiento first without altering Andrea's custom prices/descriptions
        const orderBatch = writeBatch(db);
        for (const srv of DEFAULT_LASH_SERVICES) {
          const existing = servicesSnap.docs.find((d) => d.id === srv.id);
          if (existing) {
            orderBatch.update(existing.ref, {
              displayOrder: srv.displayOrder,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await orderBatch.commit();
      }
    }

    // Backfill clientIndex & client_phone_index (phoneKey + non-reversible nameHash) for existing clients
    try {
      const [clientsSnap, newIndexSnap, legacyIndexSnap] = await Promise.all([
        getDocs(collection(db, 'clients')),
        getDocs(collection(db, 'clientIndex')),
        getDocs(collection(db, 'client_phone_index')),
      ]);
      const newIndexMap = new Map(newIndexSnap.docs.map((d) => [d.id, d.data()]));
      const legacyIndexMap = new Map(legacyIndexSnap.docs.map((d) => [d.id, d.data()]));
      const backfillBatch = writeBatch(db);
      let backfillCount = 0;
      for (const cDoc of clientsSnap.docs) {
        const cData = cDoc.data() as ClientProfile;
        const phoneKey = normalizePhoneKey(cData.phoneKey || cData.phone || '');
        if (phoneKey.length >= 7 && phoneKey.length <= 15) {
          const existingNewIdx = newIndexMap.get(phoneKey);
          const existingLegacyIdx = legacyIndexMap.get(phoneKey);
          const expectedHash = await computeClientNameHash(phoneKey, cData.fullName || '');
          const resolvedCid =
            (existingNewIdx?.clientId as string) ||
            (existingLegacyIdx?.clientId as string) ||
            cDoc.id;

          if (!existingNewIdx || existingNewIdx.nameHash !== expectedHash) {
            backfillBatch.set(doc(db, 'clientIndex', phoneKey), {
              phoneKey,
              clientId: resolvedCid,
              nameHash: expectedHash,
              updatedAt: serverTimestamp(),
            });
            newIndexMap.set(phoneKey, { phoneKey, clientId: resolvedCid, nameHash: expectedHash });
            backfillCount++;
          }
          if (!existingLegacyIdx || existingLegacyIdx.nameHash !== expectedHash) {
            backfillBatch.set(doc(db, 'client_phone_index', phoneKey), {
              phoneKey,
              clientId: resolvedCid,
              nameHash: expectedHash,
              updatedAt: serverTimestamp(),
            });
            legacyIndexMap.set(phoneKey, { phoneKey, clientId: resolvedCid, nameHash: expectedHash });
            backfillCount++;
          }
          if (cData.phoneKey !== phoneKey) {
            backfillBatch.update(cDoc.ref, {
              phoneKey,
              updatedAt: serverTimestamp(),
            });
            backfillCount++;
          }
        }
      }
      if (backfillCount > 0) {
        await backfillBatch.commit();
      }
    } catch (syncErr) {
      console.warn('Client phone index backfill skipped:', syncErr);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'initial_seed');
  }
}

export interface PhoneLookupResult {
  valid: boolean;
  exists: boolean;
  phoneKey: string;
  clientId?: string;
  nameHash?: string;
}

export async function lookupClientPhoneIndex(phone: string): Promise<PhoneLookupResult> {
  const phoneKey = normalizePhoneKey(phone);
  if (phoneKey.length < 7 || phoneKey.length > 15) {
    return { valid: false, exists: false, phoneKey };
  }
  const legacyKey =
    phoneKey.length === 12 && phoneKey.startsWith('57') && phoneKey[2] === '3'
      ? phoneKey.slice(2)
      : null;

  try {
    const reads = [
      getDoc(doc(db, 'clientIndex', phoneKey)),
      getDoc(doc(db, 'client_phone_index', phoneKey)),
    ];
    if (legacyKey) {
      reads.push(getDoc(doc(db, 'client_phone_index', legacyKey)));
    }
    const snaps = await Promise.all(reads);
    const matched = snaps.find((s) => s.exists());
    if (!matched) {
      return { valid: true, exists: false, phoneKey };
    }
    const data = matched.data();
    return {
      valid: true,
      exists: true,
      phoneKey,
      clientId: typeof data.clientId === 'string' ? data.clientId : phoneKey,
      nameHash: typeof data.nameHash === 'string' ? data.nameHash : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `clientIndex/${phoneKey}`);
  }
}

export interface CreateOnlineBookingInput {
  service: ServiceItem;
  settings: BusinessPublicSettings;
  date: string;
  startMinutes: number;
  clientName?: string;
  clientPhone: string;
  notes?: string;
}

export async function createOnlineBooking(
  input: CreateOnlineBookingInput
): Promise<{
  appointmentId: string;
  trackingCode: string;
  holdExpiresAtMs?: number;
  isNewClient: boolean;
}> {
  const { service, settings, date, startMinutes, clientName = '', clientPhone, notes } =
    input;
  const phoneKey = normalizePhoneKey(clientPhone);
  if (phoneKey.length < 7 || phoneKey.length > 15) {
    throw new Error('INVALID_PHONE');
  }

  const prepBuffer =
    typeof service.prepBufferMinutes === 'number'
      ? service.prepBufferMinutes
      : settings.defaultBufferMinutes;
  const totalBlock = service.durationMinutes + prepBuffer;
  const endMinutes = Math.min(1440, startMinutes + totalBlock);
  const serviceEndMinutes = Math.min(1440, startMinutes + service.durationMinutes);
  const startTime = minutesToTime(startMinutes);
  const endTime = minutesToTime(serviceEndMinutes);

  const depositType = settings.defaultDepositType;
  const depositCalc = settings.defaultDepositCalculation;
  const depositVal = settings.defaultDepositValue;
  const depositRequiredAmount = calculateDepositAmount(
    service.price,
    depositType,
    depositCalc,
    depositVal
  );

  const appointmentStatus: AppointmentStatus = 'solicitud_recibida';

  const paymentStatus: PaymentStatus =
    depositType === 'sin_anticipo'
      ? 'no_requiere_anticipo'
      : depositType === 'anticipo_opcional'
      ? 'anticipo_opcional'
      : 'anticipo_pendiente';

  const nowMs = Date.now();
  const holdExpiresAtMs: number | undefined = undefined;

  const slotStatus: 'hold' | 'confirmed' = 'confirmed';

  const appointmentId = generateDocId('apt');
  const trackingCode = generateSecureCode('BA', 14);
  const notifId = generateDocId('ntf');
  const claimMinutes = getClaimMinutesList(startMinutes, endMinutes);

  const trimmedNamePre = clientName.trim().slice(0, 120);
  const preparedNameHash =
    trimmedNamePre.length >= 2
      ? await computeClientNameHash(phoneKey, trimmedNamePre)
      : '';

  let isNewClient = false;

  try {
    await runTransaction(db, async (tx) => {
      // 1. Read all deterministic 15-min slot_claims AND phone indexes atomically
      const claimRefs = claimMinutes.map((m) =>
        doc(db, 'slot_claims', claimDocId(date, m))
      );
      const clientIndexRef = doc(db, 'clientIndex', phoneKey);
      const legacyIndexRef = doc(db, 'client_phone_index', phoneKey);
      const legacy10DigitRef =
        phoneKey.length === 12 && phoneKey.startsWith('57') && phoneKey[2] === '3'
          ? doc(db, 'client_phone_index', phoneKey.slice(2))
          : null;

      const [claimSnaps, clientIndexSnap, legacyIndexSnap, legacy10Snap] = await Promise.all([
        Promise.all(claimRefs.map((ref) => tx.get(ref))),
        tx.get(clientIndexRef),
        tx.get(legacyIndexRef),
        legacy10DigitRef ? tx.get(legacy10DigitRef) : Promise.resolve(null),
      ]);

      for (const snap of claimSnaps) {
        if (snap.exists()) {
          const data = snap.data();
          const expiredHold =
            data.status === 'hold' &&
            typeof data.expiresAtMs === 'number' &&
            data.expiresAtMs < nowMs;
          if (data.status !== 'released' && !expiredHold) {
            throw new Error('SLOT_UNAVAILABLE');
          }
        }
      }

      let resolvedClientId = '';
      let effectiveClientName = 'Clienta registrada';
      let effectiveFirstName = 'Clienta';

      const existingIndexSnap = clientIndexSnap.exists()
        ? clientIndexSnap
        : legacyIndexSnap.exists()
        ? legacyIndexSnap
        : legacy10Snap && legacy10Snap.exists()
        ? legacy10Snap
        : null;

      if (existingIndexSnap) {
        const idxData = existingIndexSnap.data();
        resolvedClientId = String(idxData.clientId || phoneKey);
        isNewClient = false;
      } else {
        const trimmedName = clientName.trim();
        if (trimmedName.length < 2) {
          throw new Error('CLIENT_NAME_REQUIRED');
        }
        resolvedClientId = phoneKey;
        isNewClient = true;
        effectiveClientName = trimmedName.slice(0, 120);
        effectiveFirstName = (trimmedName.split(/\s+/)[0] || 'Clienta').slice(0, 80);
      }

      // 2. Write atomic claims
      claimRefs.forEach((ref, idx) => {
        const claimPayload: Record<string, unknown> = {
          date,
          minute: claimMinutes[idx],
          appointmentId,
          status: slotStatus,
          updatedAt: serverTimestamp(),
        };
        if (holdExpiresAtMs !== undefined) {
          claimPayload.expiresAtMs = holdExpiresAtMs;
        }
        tx.set(ref, claimPayload);
      });

      // 3. Write busy_slot (non-PII)
      const busyPayload: Record<string, unknown> = {
        appointmentId,
        date,
        startMinutes,
        endMinutes,
        status: slotStatus,
        updatedAt: serverTimestamp(),
      };
      if (holdExpiresAtMs !== undefined) {
        busyPayload.expiresAtMs = holdExpiresAtMs;
      }
      tx.set(doc(db, 'busy_slots', appointmentId), busyPayload);

      // 4. Create permanent client profile + unique phone index ONLY on first booking (ID = phoneKey)
      if (isNewClient) {
        tx.set(doc(db, 'clients', resolvedClientId), {
          fullName: effectiveClientName,
          phone: clientPhone.trim().slice(0, 30),
          phoneKey,
          email: '',
          notes: '',
          preferences: '',
          totalAppointments: 1,
          completedAppointments: 0,
          cancelledAppointments: 0,
          noShowCount: 0,
          totalPaid: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.set(clientIndexRef, {
          phoneKey,
          clientId: resolvedClientId,
          ...(preparedNameHash ? { nameHash: preparedNameHash } : {}),
          updatedAt: serverTimestamp(),
        });
        tx.set(legacyIndexRef, {
          phoneKey,
          clientId: resolvedClientId,
          ...(preparedNameHash ? { nameHash: preparedNameHash } : {}),
          updatedAt: serverTimestamp(),
        });
      }

      // 5. Write full appointment
      const appointmentPayload: Record<string, unknown> = {
        trackingCode,
        clientId: resolvedClientId,
        clientName: effectiveClientName,
        clientPhone: clientPhone.trim().slice(0, 30),
        clientEmail: '',
        notes: (notes || '').trim().slice(0, 1000),
        serviceId: service.id,
        serviceName: service.name,
        servicePrice: service.price,
        serviceDurationMinutes: service.durationMinutes,
        prepBufferMinutes: prepBuffer,
        totalBlockMinutes: totalBlock,
        date,
        startMinutes,
        endMinutes,
        startTime,
        endTime,
        source: 'online' satisfies AppointmentSource,
        appointmentStatus,
        depositType,
        depositCalculation: depositCalc,
        depositValue: depositVal,
        depositRequiredAmount,
        paidAmount: 0,
        balanceDue: service.price,
        paymentStatus,
        history: [
          nowHistory(
            'clienta',
            'Solicitud creada en línea',
            `${service.name} · ${date} ${startTime}`
          ),
        ],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (holdExpiresAtMs !== undefined) {
        appointmentPayload.holdExpiresAtMs = holdExpiresAtMs;
      }
      tx.set(doc(db, 'appointments', appointmentId), appointmentPayload);

      // 6. Write private-link public_booking
      const publicPayload: Record<string, unknown> = {
        trackingCode,
        appointmentId,
        clientFirstName: effectiveFirstName,
        serviceId: service.id,
        serviceName: service.name,
        servicePrice: service.price,
        serviceDurationMinutes: service.durationMinutes,
        date,
        startMinutes,
        endMinutes,
        startTime,
        endTime,
        appointmentStatus,
        depositType,
        depositRequiredAmount,
        paidAmount: 0,
        balanceDue: service.price,
        paymentStatus,
        statusNote: 'Tu solicitud fue recibida. Andrea Rojas confirmará tu cita pronto.',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (holdExpiresAtMs !== undefined) {
        publicPayload.holdExpiresAtMs = holdExpiresAtMs;
      }
      tx.set(doc(db, 'public_bookings', trackingCode), publicPayload);

      // 7. Notify professional
      const notifActor = isNewClient
        ? effectiveClientName
        : `Clienta registrada (•••${phoneKey.slice(-4)})`;
      tx.set(doc(db, 'notifications', notifId), {
        type: 'nueva_solicitud' satisfies NotificationType,
        title: 'Nueva solicitud de reserva',
        message: `${notifActor} solicitó ${service.name} el ${date} a las ${startTime}.`,
        appointmentId,
        read: false,
        createdAt: serverTimestamp(),
      });
    });

    return { appointmentId, trackingCode, holdExpiresAtMs, isNewClient };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'SLOT_UNAVAILABLE' ||
        error.message === 'INVALID_PHONE' ||
        error.message === 'CLIENT_NAME_REQUIRED')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'appointments/online_create');
  }
}

export interface CreateManualAppointmentInput {
  service: ServiceItem;
  settings: BusinessPublicSettings;
  date: string;
  startMinutes: number;
  clientId?: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  notes?: string;
  source: AppointmentSource;
  appointmentStatus: AppointmentStatus;
  depositType: DepositType;
  depositCalculation: DepositCalculation;
  depositValue: number;
  initialPaidAmount?: number;
  initialPaymentMethod?: PaymentMethod;
  initialPaymentRef?: string;
}

export async function createManualAppointment(
  input: CreateManualAppointmentInput
): Promise<{ appointmentId: string; trackingCode: string }> {
  const {
    service,
    settings,
    date,
    startMinutes,
    clientName,
    clientPhone,
    clientEmail,
    notes,
    source,
    appointmentStatus,
    depositType,
    depositCalculation,
    depositValue,
    initialPaidAmount = 0,
    initialPaymentMethod = 'efectivo',
    initialPaymentRef = '',
  } = input;

  let resolvedClientId = input.clientId || '';
  if (!resolvedClientId) {
    resolvedClientId = await upsertClientProfile({
      fullName: clientName,
      phone: clientPhone,
      email: clientEmail,
    });
  }

  const prepBuffer =
    typeof service.prepBufferMinutes === 'number'
      ? service.prepBufferMinutes
      : settings.defaultBufferMinutes;
  const totalBlock = service.durationMinutes + prepBuffer;
  const endMinutes = Math.min(1440, startMinutes + totalBlock);
  const serviceEndMinutes = Math.min(1440, startMinutes + service.durationMinutes);
  const startTime = minutesToTime(startMinutes);
  const endTime = minutesToTime(serviceEndMinutes);

  const depositRequiredAmount = calculateDepositAmount(
    service.price,
    depositType,
    depositCalculation,
    depositValue
  );

  const paidAmount = Math.max(0, Math.min(service.price, Math.round(initialPaidAmount)));
  const balanceDue = Math.max(0, service.price - paidAmount);

  let paymentStatus: PaymentStatus = 'no_requiere_anticipo';
  if (paidAmount >= service.price && service.price > 0) {
    paymentStatus = 'pagado_completamente';
  } else if (paidAmount > 0) {
    paymentStatus =
      depositRequiredAmount > 0 && paidAmount >= depositRequiredAmount
        ? 'anticipo_confirmado'
        : 'pago_parcial';
  } else if (depositType === 'anticipo_obligatorio') {
    paymentStatus = 'anticipo_pendiente';
  } else if (depositType === 'anticipo_opcional') {
    paymentStatus = 'anticipo_opcional';
  }

  const nowMs = Date.now();
  const holdExpiresAtMs =
    depositType === 'anticipo_obligatorio' && paidAmount === 0
      ? nowMs + (settings.paymentHoldMinutes || 20) * 60 * 1000
      : undefined;

  const slotStatus: 'hold' | 'confirmed' =
    appointmentStatus === 'pendiente_anticipo' && holdExpiresAtMs ? 'hold' : 'confirmed';

  const appointmentId = generateDocId('apt');
  const trackingCode = generateSecureCode('BA', 14);
  const claimMinutes = getClaimMinutesList(startMinutes, endMinutes);

  try {
    await runTransaction(db, async (tx) => {
      const claimRefs = claimMinutes.map((m) =>
        doc(db, 'slot_claims', claimDocId(date, m))
      );
      const claimSnaps = await Promise.all(claimRefs.map((ref) => tx.get(ref)));

      for (const snap of claimSnaps) {
        if (snap.exists()) {
          const data = snap.data();
          const expiredHold =
            data.status === 'hold' &&
            typeof data.expiresAtMs === 'number' &&
            data.expiresAtMs < nowMs;
          if (data.status !== 'released' && !expiredHold) {
            throw new Error('SLOT_UNAVAILABLE');
          }
        }
      }

      claimRefs.forEach((ref, idx) => {
        const payload: Record<string, unknown> = {
          date,
          minute: claimMinutes[idx],
          appointmentId,
          status: slotStatus,
          updatedAt: serverTimestamp(),
        };
        if (holdExpiresAtMs !== undefined) payload.expiresAtMs = holdExpiresAtMs;
        tx.set(ref, payload);
      });

      const busyPayload: Record<string, unknown> = {
        appointmentId,
        date,
        startMinutes,
        endMinutes,
        status: slotStatus,
        updatedAt: serverTimestamp(),
      };
      if (holdExpiresAtMs !== undefined) busyPayload.expiresAtMs = holdExpiresAtMs;
      tx.set(doc(db, 'busy_slots', appointmentId), busyPayload);

      const aptPayload: Record<string, unknown> = {
        trackingCode,
        clientId: resolvedClientId,
        clientName: clientName.trim().slice(0, 120),
        clientPhone: clientPhone.trim().slice(0, 30),
        clientEmail: (clientEmail || '').trim().slice(0, 160),
        notes: (notes || '').trim().slice(0, 1000),
        serviceId: service.id,
        serviceName: service.name,
        servicePrice: service.price,
        serviceDurationMinutes: service.durationMinutes,
        prepBufferMinutes: prepBuffer,
        totalBlockMinutes: totalBlock,
        date,
        startMinutes,
        endMinutes,
        startTime,
        endTime,
        source,
        appointmentStatus,
        depositType,
        depositCalculation,
        depositValue,
        depositRequiredAmount,
        paidAmount,
        balanceDue,
        paymentStatus,
        history: [
          nowHistory(
            'profesional',
            'Cita registrada manualmente',
            `${service.name} · ${date} ${startTime}`
          ),
        ],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (holdExpiresAtMs !== undefined) aptPayload.holdExpiresAtMs = holdExpiresAtMs;
      tx.set(doc(db, 'appointments', appointmentId), aptPayload);

      const firstName = clientName.trim().split(/\s+/)[0] || 'Clienta';
      const pubPayload: Record<string, unknown> = {
        trackingCode,
        appointmentId,
        clientFirstName: firstName.slice(0, 80),
        serviceId: service.id,
        serviceName: service.name,
        servicePrice: service.price,
        serviceDurationMinutes: service.durationMinutes,
        date,
        startMinutes,
        endMinutes,
        startTime,
        endTime,
        appointmentStatus,
        depositType,
        depositRequiredAmount,
        paidAmount,
        balanceDue,
        paymentStatus,
        statusNote: 'Cita registrada por el estudio.',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (holdExpiresAtMs !== undefined) pubPayload.holdExpiresAtMs = holdExpiresAtMs;
      tx.set(doc(db, 'public_bookings', trackingCode), pubPayload);

      if (paidAmount > 0) {
        const payId = generateDocId('pay');
        tx.set(doc(db, 'payments', payId), {
          appointmentId,
          trackingCode,
          clientName: clientName.trim().slice(0, 120),
          amount: paidAmount,
          method: initialPaymentMethod,
          reference: initialPaymentRef.trim().slice(0, 80),
          notes: 'Abono inicial registrado al agendar cita manual.',
          verificationStatus: 'confirmado',
          paidAt: new Date().toISOString(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    // Update client counters
    const clientRef = doc(db, 'clients', resolvedClientId);
    const cSnap = await getDoc(clientRef);
    if (cSnap.exists()) {
      const c = cSnap.data() as ClientProfile;
      await updateDoc(clientRef, {
        totalAppointments: (c.totalAppointments || 0) + 1,
        totalPaid: (c.totalPaid || 0) + paidAmount,
        updatedAt: serverTimestamp(),
      });
    }

    return { appointmentId, trackingCode };
  } catch (error) {
    if (error instanceof Error && error.message === 'SLOT_UNAVAILABLE') {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'appointments/manual_create');
  }
}

export async function upsertClientProfile(input: {
  fullName: string;
  phone: string;
  email?: string;
}): Promise<string> {
  const norm = normalizePhoneKey(input.phone);
  try {
    if (norm.length >= 7 && norm.length <= 15) {
      const [newIdxSnap, legacyIdxSnap] = await Promise.all([
        getDoc(doc(db, 'clientIndex', norm)),
        getDoc(doc(db, 'client_phone_index', norm)),
      ]);
      const matchedIdx = newIdxSnap.exists()
        ? newIdxSnap
        : legacyIdxSnap.exists()
        ? legacyIdxSnap
        : null;
      if (matchedIdx && typeof matchedIdx.data().clientId === 'string') {
        const existingId = matchedIdx.data().clientId as string;
        const cSnap = await getDoc(doc(db, 'clients', existingId));
        if (cSnap.exists()) {
          return existingId;
        }
      }
    }

    const existingSnap = await getDocs(collection(db, 'clients'));
    const match = existingSnap.docs.find(
      (d) =>
        norm.length >= 7 &&
        normalizePhoneKey((d.data() as ClientProfile).phoneKey || (d.data() as ClientProfile).phone) === norm
    );
    if (match) {
      if (norm.length >= 7 && norm.length <= 15) {
        const existingData = match.data() as ClientProfile;
        const nameHash = await computeClientNameHash(norm, existingData.fullName || input.fullName);
        const batch = writeBatch(db);
        batch.set(doc(db, 'clientIndex', norm), {
          phoneKey: norm,
          clientId: match.id,
          nameHash,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'client_phone_index', norm), {
          phoneKey: norm,
          clientId: match.id,
          nameHash,
          updatedAt: serverTimestamp(),
        });
        batch.update(match.ref, {
          phoneKey: norm,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      }
      return match.id;
    }

    const clientId = norm.length >= 7 && norm.length <= 15 ? norm : generateDocId('cli');
    const batch = writeBatch(db);
    const cleanFullName = input.fullName.trim().slice(0, 120);
    const clientPayload: Record<string, unknown> = {
      fullName: cleanFullName,
      phone: input.phone.trim().slice(0, 30),
      email: (input.email || '').trim().slice(0, 160),
      notes: '',
      preferences: '',
      totalAppointments: 0,
      completedAppointments: 0,
      cancelledAppointments: 0,
      noShowCount: 0,
      totalPaid: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (norm.length >= 7 && norm.length <= 15) {
      const nameHash = await computeClientNameHash(norm, cleanFullName);
      clientPayload.phoneKey = norm;
      batch.set(doc(db, 'clientIndex', norm), {
        phoneKey: norm,
        clientId,
        nameHash,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'client_phone_index', norm), {
        phoneKey: norm,
        clientId,
        nameHash,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'clients', clientId), clientPayload);
    await batch.commit();
    return clientId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'clients');
  }
}

export async function submitClientReceipt(input: {
  booking: PublicBooking;
  method: PaymentMethod;
  reference: string;
  receiptImageUrl: string;
  amount: number;
}): Promise<void> {
  const { booking, method, reference, receiptImageUrl, amount } = input;
  const paymentId = generateDocId('pay');
  const notifId = generateDocId('ntf');

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'public_bookings', booking.trackingCode), {
      receiptImageUrl,
      receiptMethod: method,
      receiptReference: reference.trim().slice(0, 80),
      paymentStatus: 'comprobante_enviado',
      statusNote: 'Comprobante enviado. En espera de verificación manual por el estudio.',
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'payments', paymentId), {
      appointmentId: booking.appointmentId,
      trackingCode: booking.trackingCode,
      clientName: booking.clientFirstName,
      amount: Math.max(1, Math.round(amount)),
      method,
      reference: reference.trim().slice(0, 80),
      receiptImageUrl,
      notes: 'Comprobante adjuntado por la clienta desde su enlace privado.',
      verificationStatus: 'en_verificacion',
      paidAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', notifId), {
      type: 'comprobante_enviado' satisfies NotificationType,
      title: 'Comprobante pendiente de verificar',
      message: `${booking.clientFirstName} adjuntó un comprobante para su cita del ${booking.date} (${booking.startTime}).`,
      appointmentId: booking.appointmentId,
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `public_bookings/${booking.trackingCode}`);
  }
}

export async function cancelClientBooking(booking: PublicBooking, reason?: string): Promise<void> {
  const claimMinutes = getClaimMinutesList(booking.startMinutes, booking.endMinutes);
  const notifId = generateDocId('ntf');

  try {
    await runTransaction(db, async (tx) => {
      const claimRefs = claimMinutes.map((m) =>
        doc(db, 'slot_claims', claimDocId(booking.date, m))
      );
      const claimSnaps = await Promise.all(claimRefs.map((r) => tx.get(r)));
      const busyRef = doc(db, 'busy_slots', booking.appointmentId);
      const busySnap = await tx.get(busyRef);

      tx.update(doc(db, 'public_bookings', booking.trackingCode), {
        appointmentStatus: 'cancelada',
        statusNote: reason?.trim() || 'Cita cancelada por la clienta.',
        updatedAt: serverTimestamp(),
      });

      if (busySnap.exists() && busySnap.data().appointmentId === booking.appointmentId) {
        tx.update(busyRef, {
          status: 'released',
          releaseToken: booking.trackingCode,
          updatedAt: serverTimestamp(),
        });
      }

      claimSnaps.forEach((snap, idx) => {
        if (snap.exists() && snap.data().appointmentId === booking.appointmentId) {
          tx.update(claimRefs[idx], {
            status: 'released',
            releaseToken: booking.trackingCode,
            updatedAt: serverTimestamp(),
          });
        }
      });

      tx.set(doc(db, 'notifications', notifId), {
        type: 'cita_cancelada' satisfies NotificationType,
        title: 'Cita cancelada por clienta',
        message: `${booking.clientFirstName} canceló su reserva del ${booking.date} (${booking.startTime}). El horario quedó libre.`,
        appointmentId: booking.appointmentId,
        read: false,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `public_bookings/${booking.trackingCode}`);
  }
}

export async function updateAppointmentStatusAdmin(params: {
  appointment: Appointment;
  newStatus: AppointmentStatus;
  note?: string;
}): Promise<void> {
  const { appointment, newStatus, note } = params;
  const shouldRelease = newStatus === 'cancelada' || newStatus === 'vencida';
  const claimMinutes = getClaimMinutesList(appointment.startMinutes, appointment.endMinutes);

  const history = [
    ...(appointment.history || []).slice(-35),
    nowHistory('profesional', `Estado -> ${newStatus}`, note || 'Actualizado desde el panel'),
  ];

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'appointments', appointment.id), {
      appointmentStatus: newStatus,
      history,
      updatedAt: serverTimestamp(),
    });

    const publicRef = doc(db, 'public_bookings', appointment.trackingCode);
    const pubSnap = await getDoc(publicRef);
    if (pubSnap.exists()) {
      batch.update(publicRef, {
        appointmentStatus: newStatus,
        statusNote:
          note ||
          (newStatus === 'confirmada'
            ? 'Tu cita ha sido confirmada. ¡Te esperamos!'
            : newStatus === 'cancelada'
            ? 'Esta cita ha sido cancelada.'
            : newStatus === 'vencida'
            ? 'El plazo para confirmar el anticipo venció y el horario fue liberado.'
            : 'Estado de tu cita actualizado.'),
        updatedAt: serverTimestamp(),
      });
    }

    const busyStatus = shouldRelease ? 'released' : 'confirmed';
    batch.set(doc(db, 'busy_slots', appointment.id), {
      appointmentId: appointment.id,
      date: appointment.date,
      startMinutes: appointment.startMinutes,
      endMinutes: appointment.endMinutes,
      status: busyStatus,
      updatedAt: serverTimestamp(),
    });

    for (const m of claimMinutes) {
      batch.set(doc(db, 'slot_claims', claimDocId(appointment.date, m)), {
        date: appointment.date,
        minute: m,
        appointmentId: appointment.id,
        status: busyStatus,
        updatedAt: serverTimestamp(),
      });
    }

    if (shouldRelease) {
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        type: 'horario_liberado' satisfies NotificationType,
        title: 'Horario liberado',
        message: `El espacio del ${appointment.date} a las ${appointment.startTime} volvió a quedar disponible.`,
        appointmentId: appointment.id,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();

    if (appointment.clientId) {
      const cRef = doc(db, 'clients', appointment.clientId);
      const cSnap = await getDoc(cRef);
      if (cSnap.exists()) {
        const c = cSnap.data() as ClientProfile;
        await updateDoc(cRef, {
          completedAppointments:
            newStatus === 'realizada'
              ? (c.completedAppointments || 0) + 1
              : c.completedAppointments || 0,
          cancelledAppointments:
            newStatus === 'cancelada'
              ? (c.cancelledAppointments || 0) + 1
              : c.cancelledAppointments || 0,
          noShowCount:
            newStatus === 'no_asistio' ? (c.noShowCount || 0) + 1 : c.noShowCount || 0,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `appointments/${appointment.id}`);
  }
}

export async function rescheduleAppointmentAdmin(params: {
  appointment: Appointment;
  newDate: string;
  newStartMinutes: number;
}): Promise<void> {
  const { appointment, newDate, newStartMinutes } = params;
  const oldClaims = getClaimMinutesList(appointment.startMinutes, appointment.endMinutes);
  const newEndMinutes = Math.min(1440, newStartMinutes + appointment.totalBlockMinutes);
  const newServiceEndMinutes = Math.min(
    1440,
    newStartMinutes + appointment.serviceDurationMinutes
  );
  const newStartTime = minutesToTime(newStartMinutes);
  const newEndTime = minutesToTime(newServiceEndMinutes);
  const newClaims = getClaimMinutesList(newStartMinutes, newEndMinutes);
  const nowMs = Date.now();

  try {
    await runTransaction(db, async (tx) => {
      const newClaimRefs = newClaims.map((m) =>
        doc(db, 'slot_claims', claimDocId(newDate, m))
      );
      const newClaimSnaps = await Promise.all(newClaimRefs.map((r) => tx.get(r)));

      for (const snap of newClaimSnaps) {
        if (snap.exists()) {
          const d = snap.data();
          const sameApt = d.appointmentId === appointment.id;
          const expired =
            d.status === 'hold' && typeof d.expiresAtMs === 'number' && d.expiresAtMs < nowMs;
          if (!sameApt && d.status !== 'released' && !expired) {
            throw new Error('SLOT_UNAVAILABLE');
          }
        }
      }

      // Release old claims
      for (const m of oldClaims) {
        tx.set(doc(db, 'slot_claims', claimDocId(appointment.date, m)), {
          date: appointment.date,
          minute: m,
          appointmentId: appointment.id,
          status: 'released',
          updatedAt: serverTimestamp(),
        });
      }

      // Acquire new claims
      newClaimRefs.forEach((ref, idx) => {
        tx.set(ref, {
          date: newDate,
          minute: newClaims[idx],
          appointmentId: appointment.id,
          status: 'confirmed',
          updatedAt: serverTimestamp(),
        });
      });

      tx.set(doc(db, 'busy_slots', appointment.id), {
        appointmentId: appointment.id,
        date: newDate,
        startMinutes: newStartMinutes,
        endMinutes: newEndMinutes,
        status: 'confirmed',
        updatedAt: serverTimestamp(),
      });

      const history = [
        ...(appointment.history || []).slice(-35),
        nowHistory(
          'profesional',
          'Cita reprogramada',
          `De ${appointment.date} ${appointment.startTime} a ${newDate} ${newStartTime}`
        ),
      ];

      tx.update(doc(db, 'appointments', appointment.id), {
        date: newDate,
        startMinutes: newStartMinutes,
        endMinutes: newEndMinutes,
        startTime: newStartTime,
        endTime: newEndTime,
        appointmentStatus: 'reprogramada',
        history,
        updatedAt: serverTimestamp(),
      });

      tx.update(doc(db, 'public_bookings', appointment.trackingCode), {
        date: newDate,
        startMinutes: newStartMinutes,
        endMinutes: newEndMinutes,
        startTime: newStartTime,
        endTime: newEndTime,
        appointmentStatus: 'reprogramada',
        statusNote: `Tu cita fue reprogramada para el ${newDate} a las ${newStartTime}.`,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'SLOT_UNAVAILABLE') {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `appointments/${appointment.id}`);
  }
}

export async function updateAppointmentDetailsAdmin(params: {
  appointment: Appointment;
  notes: string;
  depositType: DepositType;
  depositCalculation: DepositCalculation;
  depositValue: number;
  holdMinutes: number;
}): Promise<void> {
  const {
    appointment,
    notes,
    depositType,
    depositCalculation,
    depositValue,
    holdMinutes,
  } = params;

  const depositRequiredAmount = calculateDepositAmount(
    appointment.servicePrice,
    depositType,
    depositCalculation,
    depositValue
  );

  let paymentStatus: PaymentStatus = appointment.paymentStatus;
  if (appointment.paidAmount >= appointment.servicePrice && appointment.servicePrice > 0) {
    paymentStatus = 'pagado_completamente';
  } else if (appointment.paidAmount > 0) {
    paymentStatus =
      depositRequiredAmount > 0 && appointment.paidAmount >= depositRequiredAmount
        ? 'anticipo_confirmado'
        : 'pago_parcial';
  } else {
    paymentStatus =
      depositType === 'sin_anticipo'
        ? 'no_requiere_anticipo'
        : depositType === 'anticipo_opcional'
        ? 'anticipo_opcional'
        : 'anticipo_pendiente';
  }

  const holdExpiresAtMs =
    depositType === 'anticipo_obligatorio' && appointment.paidAmount === 0
      ? Date.now() + holdMinutes * 60 * 1000
      : appointment.holdExpiresAtMs;

  const history = [
    ...(appointment.history || []).slice(-35),
    nowHistory(
      'profesional',
      'Condiciones actualizadas',
      `Anticipo: ${depositType} (${depositRequiredAmount} COP)`
    ),
  ];

  try {
    const batch = writeBatch(db);
    const aptUpdate: Record<string, unknown> = {
      notes: notes.trim().slice(0, 1000),
      depositType,
      depositCalculation,
      depositValue,
      depositRequiredAmount,
      paymentStatus,
      history,
      updatedAt: serverTimestamp(),
    };
    if (holdExpiresAtMs !== undefined) aptUpdate.holdExpiresAtMs = holdExpiresAtMs;

    batch.update(doc(db, 'appointments', appointment.id), aptUpdate);

    const pubUpdate: Record<string, unknown> = {
      depositType,
      depositRequiredAmount,
      paymentStatus,
      updatedAt: serverTimestamp(),
    };
    if (holdExpiresAtMs !== undefined) pubUpdate.holdExpiresAtMs = holdExpiresAtMs;
    batch.update(doc(db, 'public_bookings', appointment.trackingCode), pubUpdate);

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `appointments/${appointment.id}`);
  }
}

export async function registerManualPaymentAdmin(params: {
  appointment: Appointment;
  amount: number;
  method: PaymentMethod;
  reference: string;
  notes: string;
}): Promise<void> {
  const { appointment, amount, method, reference, notes } = params;
  const cleanAmount = Math.max(1, Math.round(amount));
  const newPaid = Math.min(appointment.servicePrice, appointment.paidAmount + cleanAmount);
  const newBalance = Math.max(0, appointment.servicePrice - newPaid);

  let newPaymentStatus: PaymentStatus = 'pago_parcial';
  if (newBalance === 0) {
    newPaymentStatus = 'pagado_completamente';
  } else if (
    appointment.depositRequiredAmount > 0 &&
    newPaid >= appointment.depositRequiredAmount
  ) {
    newPaymentStatus = 'anticipo_confirmado';
  }

  const nextAptStatus: AppointmentStatus =
    appointment.appointmentStatus === 'pendiente_anticipo' ||
    appointment.appointmentStatus === 'solicitud_recibida' ||
    appointment.appointmentStatus === 'pendiente_aprobacion'
      ? 'confirmada'
      : appointment.appointmentStatus;

  const payId = generateDocId('pay');
  const history = [
    ...(appointment.history || []).slice(-35),
    nowHistory('profesional', 'Pago registrado', `${cleanAmount} COP · ${method}`),
  ];

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'payments', payId), {
      appointmentId: appointment.id,
      trackingCode: appointment.trackingCode,
      clientName: appointment.clientName,
      amount: cleanAmount,
      method,
      reference: reference.trim().slice(0, 80),
      notes: notes.trim().slice(0, 600),
      verificationStatus: 'confirmado',
      paidAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'appointments', appointment.id), {
      paidAmount: newPaid,
      balanceDue: newBalance,
      paymentStatus: newPaymentStatus,
      appointmentStatus: nextAptStatus,
      history,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'public_bookings', appointment.trackingCode), {
      paidAmount: newPaid,
      balanceDue: newBalance,
      paymentStatus: newPaymentStatus,
      appointmentStatus: nextAptStatus,
      statusNote:
        newBalance === 0
          ? 'Pago completo registrado. ¡Gracias!'
          : 'Pago confirmado. Saldo pendiente actualizado.',
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', generateDocId('ntf')), {
      type: 'pago_registrado' satisfies NotificationType,
      title: 'Pago registrado',
      message: `Se registró un abono de $${cleanAmount.toLocaleString('es-CO')} para ${appointment.clientName}.`,
      appointmentId: appointment.id,
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    if (appointment.clientId) {
      const cRef = doc(db, 'clients', appointment.clientId);
      const cSnap = await getDoc(cRef);
      if (cSnap.exists()) {
        const c = cSnap.data() as ClientProfile;
        await updateDoc(cRef, {
          totalPaid: (c.totalPaid || 0) + cleanAmount,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payments/${payId}`);
  }
}

export async function verifyPaymentRecordAdmin(params: {
  payment: PaymentRecord;
  appointment: Appointment;
  decision: 'confirmado' | 'rechazado';
  verifiedAmount?: number;
  note?: string;
}): Promise<void> {
  const { payment, appointment, decision, verifiedAmount, note } = params;
  const effectiveAmount = Math.max(1, Math.round(verifiedAmount ?? payment.amount));

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'payments', payment.id), {
      verificationStatus: decision,
      amount: effectiveAmount,
      notes: note || payment.notes || '',
      updatedAt: serverTimestamp(),
    });

    if (decision === 'confirmado') {
      const newPaid = Math.min(appointment.servicePrice, appointment.paidAmount + effectiveAmount);
      const newBalance = Math.max(0, appointment.servicePrice - newPaid);
      const newPayStatus: PaymentStatus =
        newBalance === 0
          ? 'pagado_completamente'
          : appointment.depositRequiredAmount > 0 && newPaid >= appointment.depositRequiredAmount
          ? 'anticipo_confirmado'
          : 'pago_parcial';

      const newAptStatus: AppointmentStatus =
        appointment.appointmentStatus === 'pendiente_anticipo' ||
        appointment.appointmentStatus === 'solicitud_recibida' ||
        appointment.appointmentStatus === 'pendiente_aprobacion'
          ? 'confirmada'
          : appointment.appointmentStatus;

      const history = [
        ...(appointment.history || []).slice(-35),
        nowHistory(
          'profesional',
          'Comprobante aprobado',
          `Abono verificado por ${effectiveAmount} COP`
        ),
      ];

      batch.update(doc(db, 'appointments', appointment.id), {
        paidAmount: newPaid,
        balanceDue: newBalance,
        paymentStatus: newPayStatus,
        appointmentStatus: newAptStatus,
        history,
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'public_bookings', appointment.trackingCode), {
        paidAmount: newPaid,
        balanceDue: newBalance,
        paymentStatus: newPayStatus,
        appointmentStatus: newAptStatus,
        statusNote: '¡Tu pago fue verificado y tu cita está confirmada!',
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'busy_slots', appointment.id), {
        status: 'confirmed',
        updatedAt: serverTimestamp(),
      });
    } else {
      const history = [
        ...(appointment.history || []).slice(-35),
        nowHistory('profesional', 'Comprobante rechazado', note || 'Comprobante no válido'),
      ];
      batch.update(doc(db, 'appointments', appointment.id), {
        paymentStatus: 'pago_rechazado',
        history,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'public_bookings', appointment.trackingCode), {
        paymentStatus: 'pago_rechazado',
        statusNote:
          note || 'El comprobante no pudo verificarse. Por favor sube uno nuevo o contáctanos.',
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    if (decision === 'confirmado' && appointment.clientId) {
      const cRef = doc(db, 'clients', appointment.clientId);
      const cSnap = await getDoc(cRef);
      if (cSnap.exists()) {
        const c = cSnap.data() as ClientProfile;
        await updateDoc(cRef, {
          totalPaid: (c.totalPaid || 0) + effectiveAmount,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `payments/${payment.id}`);
  }
}

export async function createAdminTimeBlock(params: {
  date: string;
  startMinutes: number;
  endMinutes: number;
}): Promise<void> {
  const { date, startMinutes, endMinutes } = params;
  const blockId = generateDocId('blk');
  const claims = getClaimMinutesList(startMinutes, endMinutes);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'busy_slots', blockId), {
      appointmentId: blockId,
      date,
      startMinutes,
      endMinutes,
      status: 'blocked',
      updatedAt: serverTimestamp(),
    });
    for (const m of claims) {
      batch.set(doc(db, 'slot_claims', claimDocId(date, m)), {
        date,
        minute: m,
        appointmentId: blockId,
        status: 'blocked',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `busy_slots/${blockId}`);
  }
}

export async function releaseAdminTimeBlock(blockId: string, date: string, startMinutes: number, endMinutes: number): Promise<void> {
  const claims = getClaimMinutesList(startMinutes, endMinutes);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'busy_slots', blockId));
    for (const m of claims) {
      batch.delete(doc(db, 'slot_claims', claimDocId(date, m)));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `busy_slots/${blockId}`);
  }
}

export async function joinWaitlist(params: {
  date: string;
  desiredStartMinutes: number;
  service: ServiceItem;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
}): Promise<string> {
  const { date, desiredStartMinutes, service, clientName, clientPhone, clientEmail } = params;
  const waitlistId = generateDocId('wl');
  const desiredTime = minutesToTime(desiredStartMinutes);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'waitlist', waitlistId), {
      date,
      desiredStartMinutes,
      desiredTime,
      serviceId: service.id,
      serviceName: service.name,
      serviceDurationMinutes: service.durationMinutes,
      clientName: clientName.trim().slice(0, 120),
      clientPhone: clientPhone.trim().slice(0, 30),
      clientEmail: (clientEmail || '').trim().slice(0, 160),
      status: 'en_espera',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', generateDocId('ntf')), {
      type: 'lista_espera' satisfies NotificationType,
      title: 'Nueva clienta en lista de espera',
      message: `${clientName.trim()} solicitó lista de espera para el ${date} a las ${desiredTime}.`,
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return waitlistId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `waitlist/${waitlistId}`);
  }
}

export async function offerWaitlistSlotAdmin(params: {
  entry: WaitlistEntry;
  offerMinutes: number;
}): Promise<string> {
  const { entry, offerMinutes } = params;
  const offerToken = generateSecureCode('WL', 14);
  const expiresAtMs = Date.now() + offerMinutes * 60 * 1000;
  const firstName = entry.clientName.trim().split(/\s+/)[0] || 'Clienta';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'waitlist', entry.id), {
      status: 'ofertado',
      offerToken,
      offerExpiresAtMs: expiresAtMs,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'waitlist_offers', offerToken), {
      offerToken,
      waitlistId: entry.id,
      date: entry.date,
      desiredStartMinutes: entry.desiredStartMinutes,
      desiredTime: entry.desiredTime,
      serviceId: entry.serviceId,
      serviceName: entry.serviceName,
      serviceDurationMinutes: entry.serviceDurationMinutes,
      clientFirstName: firstName.slice(0, 80),
      status: 'ofertado',
      expiresAtMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return offerToken;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `waitlist_offers/${offerToken}`);
  }
}

export async function expireWaitlistEntryAdmin(entry: WaitlistEntry): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'waitlist', entry.id), {
      status: 'expirado',
      updatedAt: serverTimestamp(),
    });
    if (entry.offerToken) {
      batch.update(doc(db, 'waitlist_offers', entry.offerToken), {
        status: 'expirado',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `waitlist/${entry.id}`);
  }
}

export async function respondWaitlistOfferClient(
  offerToken: string,
  decision: 'aceptado' | 'cancelado'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'waitlist_offers', offerToken), {
      status: decision,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `waitlist_offers/${offerToken}`);
  }
}

export async function saveServiceAdmin(
  service: Partial<ServiceItem> & { id?: string }
): Promise<void> {
  const id = service.id || generateDocId('srv');
  try {
    const ref = doc(db, 'services', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: (service.name || '').trim().slice(0, 120),
        description: (service.description || '').trim().slice(0, 800),
        imageUrl: service.imageUrl || '',
        price: Number(service.price) || 0,
        durationMinutes: Number(service.durationMinutes) || 60,
        prepBufferMinutes: Number(service.prepBufferMinutes) || 0,
        active: Boolean(service.active),
        category: (service.category || 'Servicio').slice(0, 60),
        specialty: service.specialty || 'lashista',
        displayOrder: Number(service.displayOrder) || 1,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        name: (service.name || '').trim().slice(0, 120),
        description: (service.description || '').trim().slice(0, 800),
        imageUrl: service.imageUrl || '',
        price: Number(service.price) || 0,
        durationMinutes: Number(service.durationMinutes) || 60,
        prepBufferMinutes: Number(service.prepBufferMinutes) || 0,
        active: service.active ?? true,
        category: (service.category || 'Servicio').slice(0, 60),
        specialty: service.specialty || 'lashista',
        displayOrder: Number(service.displayOrder) || 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `services/${id}`);
  }
}

export async function deleteServiceAdmin(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'services', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `services/${id}`);
  }
}

export async function reorderServicesAdmin(
  updates: Array<{ id: string; displayOrder: number }>
): Promise<void> {
  if (updates.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const item of updates) {
      batch.update(doc(db, 'services', item.id), {
        displayOrder: item.displayOrder,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'services/reorder');
  }
}

export async function batchUpdateServiceTariffsAdmin(
  updates: Array<{
    id: string;
    name: string;
    price: number;
    durationMinutes: number;
    active: boolean;
  }>
): Promise<void> {
  if (updates.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const item of updates) {
      batch.update(doc(db, 'services', item.id), {
        name: item.name.trim().slice(0, 120),
        price: Math.max(0, Math.round(Number(item.price) || 0)),
        durationMinutes: Math.max(5, Math.min(600, Math.round(Number(item.durationMinutes) || 60))),
        active: Boolean(item.active),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'services/batch_tariffs');
  }
}

export async function syncDefaultEffectsCatalogAdmin(replaceExisting = false): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (replaceExisting) {
      const existingSnap = await getDocs(collection(db, 'services'));
      for (const d of existingSnap.docs) {
        if (!DEFAULT_LASH_SERVICES.some((s) => s.id === d.id)) {
          batch.delete(d.ref);
        }
      }
    }
    for (const srv of DEFAULT_LASH_SERVICES) {
      const { id: srvId, ...srvData } = srv;
      batch.set(doc(db, 'services', srvId), {
        ...srvData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'services/sync_catalog');
  }
}

export async function saveBusinessPublicSettings(
  settings: BusinessPublicSettings
): Promise<void> {
  try {
    await setDoc(doc(db, 'business_settings', 'public'), {
      ...settings,
      kind: 'public',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'business_settings/public');
  }
}

export async function saveBusinessPaymentSettings(
  paymentSettings: BusinessPaymentSettings
): Promise<void> {
  try {
    await setDoc(doc(db, 'business_settings', 'payment_methods'), {
      ...paymentSettings,
      kind: 'payment_methods',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'business_settings/payment_methods');
  }
}

export async function saveClientProfileAdmin(
  client: Partial<ClientProfile> & { id?: string }
): Promise<void> {
  const fullName = (client.fullName || '').trim().slice(0, 120);
  const phone = (client.phone || '').trim().slice(0, 30);
  const phoneKey = normalizePhoneKey(phone);
  const id = client.id || phoneKey || generateDocId('cli');

  if (fullName.length < 2) {
    throw new Error('CLIENT_VALIDATION:El nombre completo debe tener al menos 2 caracteres.');
  }
  if (phoneKey.length < 7 || phoneKey.length > 15) {
    throw new Error('CLIENT_VALIDATION:El número de celular debe tener entre 7 y 15 dígitos.');
  }

  try {
    const [refSnap, allClientsSnap, newIdxSnap, legacyIdxSnap] = await Promise.all([
      getDoc(doc(db, 'clients', id)),
      getDocs(collection(db, 'clients')),
      getDoc(doc(db, 'clientIndex', phoneKey)),
      getDoc(doc(db, 'client_phone_index', phoneKey)),
    ]);

    const duplicateClient = allClientsSnap.docs.find((d) => {
      if (d.id === id) return false;
      const data = d.data() as ClientProfile;
      const existingKey = normalizePhoneKey(data.phoneKey || data.phone || '');
      return existingKey === phoneKey;
    });

    if (
      duplicateClient ||
      (newIdxSnap.exists() && typeof newIdxSnap.data().clientId === 'string' && newIdxSnap.data().clientId !== id) ||
      (legacyIdxSnap.exists() && typeof legacyIdxSnap.data().clientId === 'string' && legacyIdxSnap.data().clientId !== id)
    ) {
      throw new Error('CLIENT_DUPLICATE:Ya existe una clienta registrada con ese número de celular.');
    }

    const batch = writeBatch(db);
    if (refSnap.exists()) {
      const prevData = refSnap.data() as ClientProfile;
      const prevPhoneKey = normalizePhoneKey(prevData.phoneKey || prevData.phone || '');
      if (prevPhoneKey && prevPhoneKey !== phoneKey) {
        batch.delete(doc(db, 'clientIndex', prevPhoneKey));
        batch.delete(doc(db, 'client_phone_index', prevPhoneKey));
      }
      batch.update(doc(db, 'clients', id), {
        fullName,
        phone,
        phoneKey,
        email: (client.email || '').trim().slice(0, 160),
        notes: (client.notes || '').trim().slice(0, 1500),
        preferences: (client.preferences || '').trim().slice(0, 1000),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(doc(db, 'clients', id), {
        fullName,
        phone,
        phoneKey,
        email: (client.email || '').trim().slice(0, 160),
        notes: (client.notes || '').trim().slice(0, 1500),
        preferences: (client.preferences || '').trim().slice(0, 1000),
        totalAppointments: 0,
        completedAppointments: 0,
        cancelledAppointments: 0,
        noShowCount: 0,
        totalPaid: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const nameHash = await computeClientNameHash(phoneKey, fullName);
    batch.set(doc(db, 'clientIndex', phoneKey), {
      phoneKey,
      clientId: id,
      nameHash,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'client_phone_index', phoneKey), {
      phoneKey,
      clientId: id,
      nameHash,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('CLIENT_DUPLICATE:') || error.message.startsWith('CLIENT_VALIDATION:'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `clients/${id}`);
  }
}

export async function createWhatsAppVerificationRequest(phone: string): Promise<{
  token: string;
  phoneKey: string;
  expiresAtMs: number;
}> {
  const phoneKey = normalizePhoneKey(phone);
  if (phoneKey.length < 7 || phoneKey.length > 15) {
    throw new Error('INVALID_PHONE');
  }
  const token = generateSecureCode('WV', 14);
  const expiresAtMs = Date.now() + 25 * 60 * 1000;
  const notifId = generateDocId('ntf');

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'whatsapp_verifications', token), {
      token,
      phoneKey,
      status: 'pendiente',
      clientId: '',
      clientName: '',
      pendingProfileName: '',
      verifiedAppointments: [],
      expiresAtMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      type: 'verificacion_whatsapp' satisfies NotificationType,
      title: 'Verificación por WhatsApp solicitada',
      message: `Una clienta solicita acceso a su historial para el celular terminado en •••${phoneKey.slice(-4)}.`,
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return { token, phoneKey, expiresAtMs };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `whatsapp_verifications/${token}`);
  }
}

export async function submitWhatsAppProfileNameUpdate(
  token: string,
  newFullName: string
): Promise<void> {
  const cleanName = newFullName.trim().slice(0, 120);
  if (cleanName.length < 2) {
    throw new Error('El nombre debe tener al menos 2 caracteres.');
  }
  try {
    await updateDoc(doc(db, 'whatsapp_verifications', token), {
      pendingProfileName: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `whatsapp_verifications/${token}`);
  }
}

export async function approveWhatsAppVerificationAdmin(params: {
  verification: WhatsAppVerification;
  clients: ClientProfile[];
  appointments: Appointment[];
}): Promise<{ foundClient: boolean; clientName?: string }> {
  const { verification, clients, appointments } = params;
  const matchedClient = clients.find(
    (c) => normalizePhoneKey(c.phoneKey || c.phone || '') === verification.phoneKey
  );

  const relatedAppointments = appointments
    .filter(
      (a) =>
        (matchedClient && a.clientId === matchedClient.id) ||
        normalizePhoneKey(a.clientPhone) === verification.phoneKey
    )
    .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`))
    .slice(0, 30)
    .map<WhatsAppVerificationAppointmentSummary>((a) => ({
      id: a.id,
      trackingCode: a.trackingCode,
      serviceName: a.serviceName,
      date: a.date,
      startTime: a.startTime,
      endTime: a.endTime,
      appointmentStatus: a.appointmentStatus,
      paymentStatus: a.paymentStatus,
      servicePrice: a.servicePrice,
      paidAmount: a.paidAmount,
      balanceDue: a.balanceDue,
    }));

  try {
    await updateDoc(doc(db, 'whatsapp_verifications', verification.token), {
      status: 'verificado',
      clientId: matchedClient ? matchedClient.id : '',
      clientName: matchedClient ? matchedClient.fullName : '',
      verifiedAppointments: relatedAppointments,
      expiresAtMs: Date.now() + 30 * 60 * 1000,
      updatedAt: serverTimestamp(),
    });
    return { foundClient: Boolean(matchedClient), clientName: matchedClient?.fullName };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `whatsapp_verifications/${verification.token}`
    );
  }
}

export async function syncPublicUpdatesAndExpirations(
  appointments: Appointment[],
  publicBookings: PublicBooking[],
  clients: ClientProfile[] = [],
  whatsappVerifications: WhatsAppVerification[] = []
): Promise<void> {
  const nowMs = Date.now();
  const pubMap = new Map(publicBookings.map((b) => [b.trackingCode, b]));
  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const aptCountByClient = new Map<string, number>();

  for (const apt of appointments) {
    if (apt.clientId) {
      aptCountByClient.set(apt.clientId, (aptCountByClient.get(apt.clientId) || 0) + 1);
    }

    const pub = pubMap.get(apt.trackingCode);

    // Sync client-initiated cancellation or receipt submission back to master appointment
    if (pub) {
      const needsCancelSync =
        pub.appointmentStatus === 'cancelada' && apt.appointmentStatus !== 'cancelada';
      const needsReceiptSync =
        pub.paymentStatus === 'comprobante_enviado' &&
        apt.paymentStatus !== 'comprobante_enviado' &&
        apt.paidAmount === 0;

      if (needsCancelSync || needsReceiptSync) {
        try {
          const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
          const history = [...(apt.history || []).slice(-35)];
          if (needsCancelSync) {
            updates.appointmentStatus = 'cancelada';
            history.push(
              nowHistory('clienta', 'Cancelada desde enlace privado', pub.statusNote || '')
            );
          }
          if (needsReceiptSync) {
            updates.paymentStatus = 'comprobante_enviado';
            history.push(
              nowHistory(
                'clienta',
                'Comprobante enviado',
                `${pub.receiptMethod || 'Transferencia'} ${pub.receiptReference || ''}`
              )
            );
          }
          updates.history = history;
          await updateDoc(doc(db, 'appointments', apt.id), updates);
        } catch (err) {
          console.warn('Sync pub->apt skipped:', err);
        }
      }
    }

    // Auto-expire overdue mandatory deposit holds
    if (
      apt.appointmentStatus === 'pendiente_anticipo' &&
      apt.paidAmount === 0 &&
      apt.paymentStatus === 'anticipo_pendiente' &&
      typeof apt.holdExpiresAtMs === 'number' &&
      apt.holdExpiresAtMs < nowMs
    ) {
      try {
        await updateAppointmentStatusAdmin({
          appointment: apt,
          newStatus: 'vencida',
          note: 'El tiempo límite para realizar el anticipo expiró y el horario fue liberado.',
        });
        await updateDoc(doc(db, 'appointments', apt.id), {
          paymentStatus: 'pago_vencido',
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'public_bookings', apt.trackingCode), {
          paymentStatus: 'pago_vencido',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Auto-expire hold skipped:', err);
      }
    }

    // Link clientId automatically if missing
    if (!apt.clientId) {
      try {
        const cid = await upsertClientProfile({
          fullName: apt.clientName,
          phone: apt.clientPhone,
          email: apt.clientEmail,
        });
        await updateDoc(doc(db, 'appointments', apt.id), {
          clientId: cid,
          updatedAt: serverTimestamp(),
        });
        const cRef = doc(db, 'clients', cid);
        const cSnap = await getDoc(cRef);
        if (cSnap.exists()) {
          const c = cSnap.data() as ClientProfile;
          await updateDoc(cRef, {
            totalAppointments: (c.totalAppointments || 0) + 1,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        console.warn('Auto-link client skipped:', err);
      }
    } else if (apt.clientName === 'Clienta registrada') {
      // Resolve returning client real name without exposing it on the public booking flow
      const matched = clientMap.get(apt.clientId);
      if (matched && matched.fullName && matched.fullName !== 'Clienta registrada') {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'appointments', apt.id), {
            clientName: matched.fullName,
            updatedAt: serverTimestamp(),
          });
          if (pub && pub.clientFirstName === 'Clienta') {
            const realFirst = matched.fullName.trim().split(/\s+/)[0] || 'Clienta';
            batch.update(doc(db, 'public_bookings', apt.trackingCode), {
              clientFirstName: realFirst.slice(0, 80),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (err) {
          console.warn('Resolve returning client name skipped:', err);
        }
      }
    }
  }

  // Keep client totalAppointments synchronized when returning clients book online
  for (const c of clients) {
    const actualCount = aptCountByClient.get(c.id) || 0;
    if (actualCount > (c.totalAppointments || 0)) {
      try {
        await updateDoc(doc(db, 'clients', c.id), {
          totalAppointments: actualCount,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Sync client appointment counter skipped:', err);
      }
    }
  }

  // Apply profile name updates submitted by WhatsApp-verified clients & expire old verification links
  for (const wv of whatsappVerifications) {
    if (
      wv.status === 'verificado' &&
      wv.clientId &&
      wv.pendingProfileName &&
      wv.pendingProfileName.trim().length >= 2
    ) {
      const updatedName = wv.pendingProfileName.trim().slice(0, 120);
      try {
        const nameHash = await computeClientNameHash(wv.phoneKey, updatedName);
        const batch = writeBatch(db);
        batch.update(doc(db, 'clients', wv.clientId), {
          fullName: updatedName,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'clientIndex', wv.phoneKey), {
          phoneKey: wv.phoneKey,
          clientId: wv.clientId,
          nameHash,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'client_phone_index', wv.phoneKey), {
          phoneKey: wv.phoneKey,
          clientId: wv.clientId,
          nameHash,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'whatsapp_verifications', wv.token), {
          clientName: updatedName,
          pendingProfileName: '',
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        console.warn('Apply WhatsApp verified profile name update skipped:', err);
      }
    } else if (wv.status === 'pendiente' && wv.expiresAtMs < nowMs) {
      try {
        await updateDoc(doc(db, 'whatsapp_verifications', wv.token), {
          status: 'expirado',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Expire WhatsApp verification skipped:', err);
      }
    }
  }
}

export async function clearAllBookingsAndTurnsAdmin(options?: {
  clearClients?: boolean;
}): Promise<{ deletedCount: number }> {
  const clearClients = options?.clearClients !== false;
  const collectionsToClear = [
    'appointments',
    'public_bookings',
    'busy_slots',
    'slot_claims',
    'notifications',
    'payments',
    'waitlist',
    'waitlist_offers',
    'whatsapp_verifications',
    ...(clearClients ? ['clients', 'clientIndex', 'client_phone_index'] : []),
  ];

  let deletedCount = 0;

  for (const colName of collectionsToClear) {
    try {
      const snap = await getDocs(collection(db, colName));
      if (snap.empty) continue;

      const refs = snap.docs.map((d) => d.ref);
      for (let i = 0; i < refs.length; i += 400) {
        const chunk = refs.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const ref of chunk) {
          batch.delete(ref);
        }
        await batch.commit();
        deletedCount += chunk.length;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colName);
    }
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem('beauty_agenda_client_bookings');
    }
  } catch {
    // Ignore localStorage access errors
  }

  return { deletedCount };
}

export async function markAllNotificationsRead(notifIds: string[]): Promise<void> {
  if (notifIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of notifIds) {
      batch.update(doc(db, 'notifications', id), { read: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export type TimestampLike = Timestamp | { seconds: number } | undefined;
