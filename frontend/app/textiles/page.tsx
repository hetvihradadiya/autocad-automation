import Link from 'next/link';
import { TextileStudio } from '@/components/textile-studio';
export default function TextilesPage() {
  return (
    <>
      <div className="bg-slate-900 px-6 py-3 text-white">
        <Link href="/inspiration">Explore textile inspiration →</Link>
      </div>
      <TextileStudio />
    </>
  );
}
