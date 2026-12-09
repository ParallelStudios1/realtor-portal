import { GuestTopBar } from '@/components/GuestTopBar';

export default function ParticipantLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-ink-50">
      <GuestTopBar home="/participant" homeLabel="Your deals" />
      {children}
    </div>
  );
}
