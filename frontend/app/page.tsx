import { Studio } from '@/components/studio';
import { getSystemStatus } from '@/lib/api';
export const dynamic = 'force-dynamic';
export default async function HomePage() {
  return <Studio system={await getSystemStatus()} />;
}
