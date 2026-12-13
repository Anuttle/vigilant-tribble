/**
 * Simulation time. Time is stored as whole minutes since the world began, so
 * it serializes trivially and never drifts.
 *
 * Years are compressed (`daysPerYear`), the way life sims usually do it, so a
 * player can watch characters grow up and have children within a session.
 */
export const MINUTES_PER_HOUR = 60;
export const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

export class SimClock {
  constructor({ startYear, daysPerYear = 28, minutes = 6 * MINUTES_PER_HOUR }) {
    this.startYear = startYear;
    this.daysPerYear = daysPerYear;
    this.minutes = minutes;
  }

  get day() {
    return Math.floor(this.minutes / MINUTES_PER_DAY);
  }

  get minuteOfDay() {
    return this.minutes % MINUTES_PER_DAY;
  }

  /** Fractional hour of the day, e.g. 13.5 for 1:30pm. */
  get hour() {
    return this.minuteOfDay / MINUTES_PER_HOUR;
  }

  /** 0 = Monday ... 6 = Sunday */
  get dayOfWeek() {
    return this.day % 7;
  }

  get year() {
    return this.startYear + Math.floor(this.day / this.daysPerYear);
  }

  get dayOfYear() {
    return this.day % this.daysPerYear;
  }

  get season() {
    return SEASONS[Math.floor((this.dayOfYear / this.daysPerYear) * SEASONS.length)];
  }

  /** Advance time and report which boundaries were crossed. */
  advance(minutes) {
    const before = this.minutes;
    this.minutes += minutes;
    return {
      newHour: Math.floor(before / MINUTES_PER_HOUR) !== Math.floor(this.minutes / MINUTES_PER_HOUR),
      newDay: Math.floor(before / MINUTES_PER_DAY) !== this.day,
    };
  }

  /**
   * Is the current time inside an [start, end) hour window? Windows may wrap
   * midnight, e.g. [22, 6].
   */
  isWithin([start, end]) {
    const h = this.hour;
    return start <= end ? h >= start && h < end : h >= start || h < end;
  }

  /** Minutes until the given hour of day is next reached (0 if now). */
  minutesUntilHour(hour) {
    const target = hour * MINUTES_PER_HOUR;
    return (target - this.minuteOfDay + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  }

  timeLabel() {
    const h = Math.floor(this.hour);
    const m = this.minuteOfDay % MINUTES_PER_HOUR;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  dateLabel() {
    return `${WEEKDAYS[this.dayOfWeek]}, ${this.season} day ${this.dayOfYear + 1}, ${formatYear(this.year)}`;
  }

  toJSON() {
    return { startYear: this.startYear, daysPerYear: this.daysPerYear, minutes: this.minutes };
  }

  static fromJSON(data) {
    return new SimClock(data);
  }
}

/** Years before 1 are shown as BCE (and early years as CE) so ancient eras read naturally. */
export function formatYear(year) {
  if (year <= 0) return `${1 - year} BCE`;
  return year < 1000 ? `${year} CE` : `${year}`;
}
