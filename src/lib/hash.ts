export async function sha256Hex24(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input.trim());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const arr = Array.from(new Uint8Array(digest)).slice(0, 12);
  return arr.map((b) => b.toString(16).padStart(2, '0')).join('');
}
