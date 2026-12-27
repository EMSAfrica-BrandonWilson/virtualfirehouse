export function getSupabaseSecretKey(): string {
  const rawKeys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (!rawKeys) return '';

  try {
    const keys: unknown = JSON.parse(rawKeys);
    if (keys && typeof keys === 'object' && 'default' in keys && typeof keys.default === 'string') {
      return keys.default;
    }
  } catch {
    return '';
  }

  return '';
}
