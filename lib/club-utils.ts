export function isPresidentialAwardScheme(name: string | null | undefined): boolean {
  return /presidential\s+award|president(?:['’])?s?\s+award|\bpas?\b/i.test(name || '');
}
