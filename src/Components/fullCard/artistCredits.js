// These catalog artist names contain separators that are also used between credits.
const namesWithCreditSeparators = /\bTyler,\s*the Creator\b/gi;
const creditSeparators = /,\s*|\s*&\s*|\s+\band\b\s+|\s*\/\s*/gi;

export const splitArtistCredits = (artistCredit) => {
  const credit = String(artistCredit || "");
  const protectedRanges = Array.from(credit.matchAll(namesWithCreditSeparators), (match) => [
    match.index,
    match.index + match[0].length,
  ]);
  const names = [];
  let start = 0;

  for (const separator of credit.matchAll(creditSeparators)) {
    if (protectedRanges.some(([from, to]) => separator.index >= from && separator.index < to)) {
      continue;
    }
    names.push(credit.slice(start, separator.index).trim());
    start = separator.index + separator[0].length;
  }
  names.push(credit.slice(start).trim());
  return names.filter(Boolean);
};
