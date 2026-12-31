// Preserve already encoded URLs. Handle an unescaped slash or question mark
// in a pasted Supabase password without logging the connection string.
export function databaseUrl(raw: string) {
  if (URL.canParse(raw)) return raw;
  const parts =
    /^(postgres(?:ql)?:\/\/[^:/@]+:)(.+)(@[\w.-]+\.pooler\.supabase\.com:\d+\/postgres(?:\?.*)?)$/.exec(
      raw,
    );
  if (!parts) throw new Error("Invalid database configuration");
  return (
    parts[1] +
    encodeURIComponent(parts[2]).replace(/%25([0-9a-f]{2})/gi, "%$1") +
    parts[3]
  );
}
