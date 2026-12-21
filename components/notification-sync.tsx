'use client';
import { useRouter } from 'next/navigation';
import CommunitySync from './community-sync';

// The notification center is server rendered. Chat has its own incremental store.
export default function NotificationSync({ userId, label }: { userId: string; label: string }) {
  const router = useRouter();
  return <CommunitySync userId={userId} label={label} onNotifications={() => router.refresh()} />;
}
