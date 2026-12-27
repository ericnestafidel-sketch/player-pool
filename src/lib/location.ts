/** Display-only. Stored county values stay unchanged. */
export function formatLocation(county: string, state: string): string {
  const name = county.trim().replace(/\s+(county|co\.?)$/i, "");
  if (/\b(parish|borough|census area|city and borough|municipality|city)\b/i.test(name)) {
    return `${name}, ${state}`;
  }
  return `${name} Co., ${state}`;
}
