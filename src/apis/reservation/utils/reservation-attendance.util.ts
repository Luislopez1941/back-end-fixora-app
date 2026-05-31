export type AttendanceActor = 'client' | 'provider';
export type AttendanceAction =
  | 'arrived'
  | 'delayed'
  | 'not_attending'
  | 'checked_in'
  | 'en_route'
  | 'complete_service'
  | 'mark_payment_sent';

export interface AttendanceEntry {
  action: AttendanceAction;
  at: string;
  delay_minutes?: number;
  note?: string;
}

export interface AttendanceSnapshot {
  client?: AttendanceEntry;
  provider?: AttendanceEntry;
}

export interface ServiceWindowInfo {
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  opens_at: string | null;
}

export const APPOINTMENT_WORKFLOW_STATUSES = [
  'in_progress',
  'finished_work',
  'completed_work',
] as const;

export type AppointmentWorkflowStatus = (typeof APPOINTMENT_WORKFLOW_STATUSES)[number];

const WINDOW_BEFORE_MINUTES = 30;
const WINDOW_AFTER_MINUTES = 60;

const ATTENDANCE_WINDOW_ACTIONS = new Set<AttendanceAction>([
  'arrived',
  'delayed',
  'not_attending',
  'checked_in',
  'en_route',
]);

function parseTimeParts(time: string) {
  const [hourRaw, minuteRaw] = time.trim().split(':');
  const hour = Number(hourRaw);
  const minute = Number(minuteRaw);
  if (Number.isNaN(hour) || Number.isNaN(minute)) {
    return null;
  }
  return { hour, minute };
}

function buildDateTime(baseDate: Date, time: string) {
  const parts = parseTimeParts(time);
  if (!parts) return null;
  const dt = new Date(baseDate);
  dt.setHours(parts.hour, parts.minute, 0, 0);
  return dt;
}

export function parseAttendanceSnapshot(raw: unknown): AttendanceSnapshot {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  return raw as AttendanceSnapshot;
}

export function getServiceWindow(
  dateValue: Date | string,
  startTime: string,
  endTime: string,
  now = new Date(),
): ServiceWindowInfo {
  const baseDate = new Date(dateValue);
  const startAt = buildDateTime(baseDate, startTime);
  const endAt = buildDateTime(baseDate, endTime);

  if (!startAt || !endAt) {
    return {
      is_active: false,
      starts_at: null,
      ends_at: null,
      opens_at: null,
    };
  }

  const opensAt = new Date(startAt.getTime() - WINDOW_BEFORE_MINUTES * 60_000);
  const closesAt = new Date(endAt.getTime() + WINDOW_AFTER_MINUTES * 60_000);
  const isActive = now >= opensAt && now <= closesAt;

  return {
    is_active: isActive,
    starts_at: startAt.toISOString(),
    ends_at: endAt.toISOString(),
    opens_at: opensAt.toISOString(),
  };
}

export function isAppointmentInWorkflow(status: string) {
  return APPOINTMENT_WORKFLOW_STATUSES.includes(
    status as AppointmentWorkflowStatus,
  );
}

export function canReportAttendance(
  status: string,
  serviceWindow: ServiceWindowInfo,
) {
  return (
    serviceWindow.is_active &&
    ['pending', 'confirmed', 'in_progress'].includes(status)
  );
}

export function isWorkflowAction(action: AttendanceAction) {
  return !ATTENDANCE_WINDOW_ACTIONS.has(action);
}
