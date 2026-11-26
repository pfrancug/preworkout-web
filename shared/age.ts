/** Birth date (ISO yyyy-mm-dd) helpers shared by the server and the web app. */

export const MIN_AGE = 10;
export const MAX_AGE = 100;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Today as yyyy-mm-dd (UTC unless a date is given). */
export const isoToday = (now: Date = new Date()): string =>
  now.toISOString().slice(0, 10);

/** Whole years between a birth date and `today`, or null when the date is not a real yyyy-mm-dd. */
export const ageFromBirthDate = (
  birthDate: string,
  today: string = isoToday(),
): number | null => {
  const m = ISO_DATE.exec(birthDate);
  if (!m) {
    return null;
  }
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (
    probe.getUTCFullYear() !== y ||
    probe.getUTCMonth() !== mo - 1 ||
    probe.getUTCDate() !== d
  ) {
    return null;
  }
  const [ty, tmo, td] = today.split('-').map(Number);
  let age = ty - y;
  if (tmo < mo || (tmo === mo && td < d)) {
    age -= 1;
  }

  return age;
};

/** Null when the birth date is acceptable (real, not in the future, age 10–100), else an error. */
export const birthDateError = (
  birthDate: unknown,
  today: string = isoToday(),
): string | null => {
  if (typeof birthDate !== 'string') {
    return 'Invalid birthDate';
  }
  if (birthDate > today) {
    return 'birthDate cannot be in the future';
  }
  const age = ageFromBirthDate(birthDate, today);
  if (age === null) {
    return 'Invalid birthDate';
  }
  if (age < MIN_AGE || age > MAX_AGE) {
    return `Age must be between ${MIN_AGE} and ${MAX_AGE}`;
  }

  return null;
};

/** A legacy free-text age when it is a whole number of 10–100, else null. */
export const saneLegacyAge = (
  age: string | null | undefined,
): number | null => {
  const text = (age ?? '').trim();
  if (!/^\d{1,3}$/.test(text)) {
    return null;
  }
  const value = Number(text);

  return value >= MIN_AGE && value <= MAX_AGE ? value : null;
};

/** Age shown to clients: from the birth date when valid, else the sane legacy age, else ''. */
export const resolveAge = (
  birthDate: string | null | undefined,
  legacyAge: string | null | undefined,
  today: string = isoToday(),
): string => {
  if (birthDate && birthDateError(birthDate, today) === null) {
    return String(ageFromBirthDate(birthDate, today));
  }
  const legacy = saneLegacyAge(legacyAge);

  return legacy === null ? '' : String(legacy);
};
