'use client';

import { DocumentList, type ListedDocument } from '@/components/DocumentList';

/** The client portal's document list — same component every party uses. */
export function ClientDocumentsList({ documents }: { documents: ListedDocument[] }) {
  return (
    <div className="mt-6 rounded-2xl border border-ink-200/80 bg-white px-5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <DocumentList documents={documents} />
    </div>
  );
}
