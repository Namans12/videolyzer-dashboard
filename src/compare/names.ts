const VIDEO_EXT = /\.(mkv|mp4|m4v|mov|avi|ts|m2ts|webm|wmv)$/i;
/** Source and format tags that can follow a hyphen ("WEB-DL", "DD-EX", "BD-Rip"); they are never a release group. */
const KNOWN_TAG = /^(dl|web|webdl|hd|hdr|hdr10|dv|uhd|sd|dvd|bd|br|cam|ts|tc|hdtv|remux|bluray|ex|ma|plus|bit|x26[45]|h26[45]|hevc|avc|aac|ac3|eac3|dts|dd|ddp|atmos|truehd|\d{3,4}p|\d+k|\d+bit)$|rip$/i;
const tokensOf = (name: string): string[] => name.split(/[\s._-]+/).filter(Boolean);

/** The short, distinguishing part of each version name, in the same order. Words every version shares are dropped
 *  ("Spider-Man Brand New Day 2160p ..."), a file keeps its type in brackets ("BYNDR (MKV)"), and a name falls back to
 *  the whole name when nothing tells it apart or it is already short. */
export function shortNames(names: string[]): string[] {
  if (names.length < 2) return [...names];
  const parsed = names.map((full) => {
    const ext = VIDEO_EXT.exec(full)?.[1]?.toUpperCase() ?? null;
    const base = ext === null ? full : full.replace(VIDEO_EXT, "");
    return { full, ext, base, tokens: tokensOf(base) };
  });
  const withExt = (label: string, ext: string | null) => (ext !== null ? `${label} (${ext})` : label);
  // a release group is the clearest short name: "...H.265-BYNDR", "[H.265-KiT]", "[Ben The Men]"
  const groupOf = (base: string): string | null => {
    // the second half of a hyphenated title word ("Spider-Man") has too little before it to be a group
    const trailing = /-([A-Za-z0-9]+)\s*$/.exec(base);
    if (trailing && !KNOWN_TAG.test(trailing[1]) && tokensOf(base.slice(0, trailing.index)).length >= 3) return trailing[1];
    const bracketed = [...base.matchAll(/-([A-Za-z0-9]+)\]/g)].filter((m) => !KNOWN_TAG.test(m[1]));
    if (bracketed.length > 0) return bracketed[bracketed.length - 1][1];
    const last = /\[([^[\]]+)\]\s*$/.exec(base);
    if (last && /[\sa-z]/.test(last[1])) return last[1].trim();
    return null;
  };
  const groups = parsed.map((p) => groupOf(p.base));
  const groupShorts = parsed.map((p, i) => (groups[i] === null ? null : withExt(groups[i] as string, p.ext)));
  const common = new Set(parsed[0].tokens.map((t) => t.toLowerCase()));
  for (const p of parsed.slice(1)) {
    const have = new Set(p.tokens.map((t) => t.toLowerCase()));
    for (const t of [...common]) if (!have.has(t)) common.delete(t);
  }
  const shorts = parsed.map((p, i) => {
    const g = groupShorts[i];
    if (g !== null && groupShorts.filter((x) => x === g).length === 1) return g;
    if (p.tokens.length < 4) return p.full;
    const rest = p.tokens.filter((t) => !common.has(t.toLowerCase())).slice(0, 6);
    if (rest.length === 0) return p.full;
    return withExt(rest.join(" "), p.ext);
  });
  // two versions that would read the same keep their full names
  return shorts.map((s, i) => (shorts.filter((x) => x === s).length > 1 ? names[i] : s));
}
