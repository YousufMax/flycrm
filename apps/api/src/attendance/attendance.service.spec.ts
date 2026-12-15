import { evaluateAttendance } from './attendance.service';

describe('evaluateAttendance', () => {
  const defaultPolicy = {
    officeStartTime: '10:00',
    officeEndTime: '20:00',
    breakMinutes: 60,
    weeklyHoliday: 'FRIDAY',
    graceMinutes: 10,
  };

  it('marks on-time check-in and full shift with overtime correctly', () => {
    // Thursday 2026-12-03 10:05 UTC to 21:00 UTC (1h overtime)
    const checkIn = new Date('2026-12-03T10:05:00Z');
    const checkOut = new Date('2026-12-03T21:00:00Z');
    const res = evaluateAttendance(checkIn, checkOut, defaultPolicy);

    expect(res.status).toBe('PRESENT');
    expect(res.lateMinutes).toBe(0); // within 10-min grace
    expect(res.overtimeMinutes).toBe(60);
    expect(res.workedMinutes).toBe(595); // 10h55m - 60m break
  });

  it('marks late check-in beyond grace period as LATE', () => {
    const checkIn = new Date('2026-12-03T10:30:00Z');
    const checkOut = new Date('2026-12-03T20:00:00Z');
    const res = evaluateAttendance(checkIn, checkOut, defaultPolicy);

    expect(res.status).toBe('LATE');
    expect(res.lateMinutes).toBe(30);
  });

  it('treats Friday as weekly HOLIDAY and counts worked time as overtime', () => {
    // 2026-12-04 is Friday
    const checkIn = new Date('2026-12-04T11:00:00Z');
    const checkOut = new Date('2026-12-04T16:00:00Z');
    const res = evaluateAttendance(checkIn, checkOut, defaultPolicy);

    expect(res.status).toBe('HOLIDAY');
    expect(res.lateMinutes).toBe(0);
    expect(res.overtimeMinutes).toBe(240); // 5h - 1h break = 4h
  });

  it('evaluates Asia/Dhaka (+06:00) check-in & check-out against branch local hours', () => {
    // Thursday 2026-12-03 10:05 Asia/Dhaka (04:05 UTC) to 20:00 Asia/Dhaka (14:00 UTC)
    const checkIn = new Date('2026-12-03T04:05:00Z');
    const checkOut = new Date('2026-12-03T14:00:00Z');
    const res = evaluateAttendance(checkIn, checkOut, defaultPolicy, false, 360);

    expect(res.status).toBe('PRESENT');
    expect(res.lateMinutes).toBe(0);
    expect(res.earlyLeaveMinutes).toBe(0);
    expect(res.workedMinutes).toBe(535); // 9h55m - 60m break
  });
});
