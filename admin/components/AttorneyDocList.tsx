'use client';

/**
 * Kept as a thin alias: every read-only document list now uses DocumentList
 * (Open + Download, server-checked access). See components/DocumentList.tsx.
 */
import { DocumentList, type ListedDocument } from './DocumentList';

export type AttorneyDoc = ListedDocument;

export function AttorneyDocList({ documents }: { documents: AttorneyDoc[] }) {
  return <DocumentList documents={documents} />;
}
