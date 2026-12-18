/** File text for a staff download. The page itself does not print this. */
export function downloadJsonText(data: unknown): string {
  return `${JSON.stringify(data, null, 2)}\n`;
}
