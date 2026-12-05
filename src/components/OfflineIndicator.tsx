import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#1F1B1A] border border-[#9D5C63] px-3.5 py-2 text-xs font-medium text-[#FAF8F6] shadow-lg">
      <WifiOff className="w-3.5 h-3.5 text-[#D9A7AD] shrink-0" />
      <span>Sin conexión — usando datos guardados</span>
    </div>
  );
}
