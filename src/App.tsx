import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInAnonymously, signOut, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  DEFAULT_LASH_SERVICES,
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PUBLIC_SETTINGS,
} from './services/defaultData';
import type {
  BusinessPaymentSettings,
  BusinessPublicSettings,
  BusySlot,
  ServiceItem,
} from './types/beautyAgenda';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AdminLoginView } from './components/admin/AdminLoginView';
import { AdminShell } from './components/admin/AdminShell';
import { PublicBookingPage } from './components/public/PublicBookingPage';
import { WelcomeScreen } from './components/public/WelcomeScreen';

type AppMode = 'welcome' | 'public' | 'admin';

function isAdminRouteActive(): boolean {
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return hash === '#admin' || hash.startsWith('#admin/') || params.get('admin') === '1';
}

function MainApp() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const initialTrackingCode = params.get('reserva') || '';
  const initialOfferToken = params.get('oferta') || '';
  const initialVerificationToken = params.get('verificacion') || '';
  const initialAdminRoute = useMemo(() => isAdminRouteActive(), []);

  const hasClientDeepLink = Boolean(
    initialTrackingCode || initialOfferToken || initialVerificationToken
  );

  const [mode, setMode] = useState<AppMode>(
    initialAdminRoute ? 'admin' : hasClientDeepLink ? 'public' : 'welcome'
  );
  const [openTrackingOnPublic, setOpenTrackingOnPublic] = useState(
    Boolean(initialTrackingCode || initialVerificationToken)
  );

  // Firebase Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [authError, setAuthError] = useState('');
  const [publicAuthError, setPublicAuthError] = useState('');

  // Shared real-time public data
  const [publicSettings, setPublicSettings] =
    useState<BusinessPublicSettings>(DEFAULT_PUBLIC_SETTINGS);
  const [paymentSettings, setPaymentSettings] =
    useState<BusinessPaymentSettings>(DEFAULT_PAYMENT_SETTINGS);
  const [services, setServices] = useState<ServiceItem[]>(
    DEFAULT_LASH_SERVICES.map((s) => ({ ...s }))
  );
  const [servicesSeededInDb, setServicesSeededInDb] = useState(false);
  const [busySlots, setBusySlots] = useState<BusySlot[]>([]);

  const navigateToMode = useCallback((nextMode: AppMode) => {
    setMode(nextMode);
    if (nextMode === 'admin') {
      if (window.location.hash.toLowerCase() !== '#admin') {
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}#admin`
        );
      }
    } else {
      setAuthError('');
      if (window.location.hash.toLowerCase().startsWith('#admin')) {
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}`
        );
      }
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      if (isAdminRouteActive()) {
        setMode('admin');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const evaluateAdminSession = useCallback(
    (currentUser: User | null, unsubRef: { current: (() => void) | null }) => {
      if (unsubRef.current) {
        unsubRef.current();
        unsubRef.current = null;
      }

      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser || currentUser.isAnonymous) {
        setIsAuthorizedAdmin(false);
        return;
      }

      unsubRef.current = onSnapshot(
        doc(db, 'admins', currentUser.uid),
        (snap) => {
          if (snap.exists()) {
            setIsAuthorizedAdmin(true);
            setAuthError('');
          } else {
            setIsAuthorizedAdmin(false);
            setAuthError('Tu cuenta no tiene permisos de administración.');
            void signOut(auth);
          }
        },
        () => {
          setIsAuthorizedAdmin(false);
          setAuthError('Tu cuenta no tiene permisos de administración.');
          void signOut(auth);
        }
      );
    },
    []
  );

  useEffect(() => {
    const unsubRef: { current: (() => void) | null } = { current: null };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      evaluateAdminSession(currentUser, unsubRef);
    });

    return () => {
      if (unsubRef.current) unsubRef.current();
      unsubAuth();
    };
  }, [evaluateAdminSession]);

  // Silent anonymous authentication on public/welcome routes
  useEffect(() => {
    if (!authReady || mode === 'admin' || user) return;

    let cancelled = false;
    const ensureAnonymousClientSession = async () => {
      setPublicAuthError('');
      try {
        await signInAnonymously(auth);
      } catch {
        if (cancelled) return;
        try {
          await signInAnonymously(auth);
        } catch {
          if (!cancelled) {
            setPublicAuthError('No pudimos conectar. Recarga la página.');
          }
        }
      }
    };

    void ensureAnonymousClientSession();

    return () => {
      cancelled = true;
    };
  }, [authReady, mode, user]);

  const handleRefreshAuth = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    await current.reload();
    await current.getIdToken(true);
    const unsubRef: { current: (() => void) | null } = { current: null };
    evaluateAdminSession(auth.currentUser, unsubRef);
  }, [evaluateAdminSession]);

  // Real-time listeners for shared public data
  useEffect(() => {
    const unsubPubSettings = onSnapshot(
      doc(db, 'business_settings', 'public'),
      (snap) => {
        if (snap.exists()) {
          setPublicSettings(snap.data() as BusinessPublicSettings);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'business_settings/public')
    );

    const unsubPaySettings = onSnapshot(
      doc(db, 'business_settings', 'payment_methods'),
      (snap) => {
        if (snap.exists()) {
          setPaymentSettings(snap.data() as BusinessPaymentSettings);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'business_settings/payment_methods')
    );

    const servicesQuery = isAuthorizedAdmin
      ? collection(db, 'services')
      : query(collection(db, 'services'), where('active', '==', true));

    const unsubServices = onSnapshot(
      servicesQuery,
      (snap) => {
        if (!snap.empty) {
          setServicesSeededInDb(true);
          setServices(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ServiceItem, 'id'>),
            }))
          );
        } else {
          setServicesSeededInDb(false);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'services')
    );

    const busyQuery = isAuthorizedAdmin
      ? collection(db, 'busy_slots')
      : query(
          collection(db, 'busy_slots'),
          where('status', 'in', ['hold', 'confirmed', 'blocked'])
        );

    const unsubBusy = onSnapshot(
      busyQuery,
      (snap) => {
        setBusySlots(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<BusySlot, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'busy_slots')
    );

    return () => {
      unsubPubSettings();
      unsubPaySettings();
      unsubServices();
      unsubBusy();
    };
  }, [isAuthorizedAdmin]);

  if (mode === 'welcome') {
    return (
      <WelcomeScreen
        settings={publicSettings}
        publicAuthError={publicAuthError}
        onSelectClient={() => {
          setOpenTrackingOnPublic(false);
          navigateToMode('public');
        }}
        onSelectClientTracking={() => {
          setOpenTrackingOnPublic(true);
          navigateToMode('public');
        }}
        onSelectProfessional={() => navigateToMode('admin')}
      />
    );
  }

  if (mode === 'admin') {
    if (!authReady) {
      return (
        <div className="min-h-screen bg-[#FAF8F6] flex items-center justify-center text-sm text-[#6E6560]">
          Verificando sesión...
        </div>
      );
    }

    if (!user || user.isAnonymous || !isAuthorizedAdmin) {
      return (
        <AdminLoginView
          businessName={publicSettings.businessName}
          whatsappNumber={publicSettings.whatsappNumber}
          authError={authError}
          onClearAuthError={() => setAuthError('')}
          onBackToWelcome={() => navigateToMode('welcome')}
          onBackToPublic={() => {
            setOpenTrackingOnPublic(false);
            navigateToMode('public');
          }}
        />
      );
    }

    return (
      <AdminShell
        settings={publicSettings}
        paymentSettings={paymentSettings}
        services={services}
        busySlots={busySlots}
        onRefreshAuth={handleRefreshAuth}
        onBackToWelcome={() => navigateToMode('welcome')}
        onSwitchToPublic={() => {
          setOpenTrackingOnPublic(false);
          navigateToMode('public');
        }}
      />
    );
  }

  return (
    <PublicBookingPage
      settings={publicSettings}
      paymentSettings={paymentSettings}
      services={services}
      busySlots={busySlots}
      servicesSeededInDb={servicesSeededInDb}
      publicAuthError={publicAuthError}
      initialTrackingCode={initialTrackingCode}
      initialOfferToken={initialOfferToken}
      initialVerificationToken={initialVerificationToken}
      initialShowTracking={openTrackingOnPublic}
      onBackToWelcome={() => navigateToMode('welcome')}
      onOpenAdminLogin={() => navigateToMode('admin')}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
