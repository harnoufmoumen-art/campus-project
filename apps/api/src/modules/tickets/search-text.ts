import { normalizeArabic } from '@campus/i18n';

/**
 * Normalized, multilingual search document for a ticket: title + description +
 * every language of the category/location names. Stored in Ticket.searchText
 * (trigram-indexed) and matched against normalizeArabic(query).
 */
export function buildSearchText(title: string, description: string | undefined | null, names: unknown[]): string {
  const parts: string[] = [title, description ?? ''];
  for (const n of names) {
    if (typeof n === 'string') parts.push(n);
    else if (n && typeof n === 'object') parts.push(...Object.values(n as Record<string, string>).filter((v) => typeof v === 'string'));
  }
  return normalizeArabic(parts.join(' ')).slice(0, 20_000);
}
