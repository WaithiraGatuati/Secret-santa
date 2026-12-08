const key = (code) => `santa_admin_${code}`
export const getToken = (code) => localStorage.getItem(key(code))
export const saveToken = (code, token) => localStorage.setItem(key(code), token)

export const parseNames = (text) =>
  [...new Set(text.split(/[\n,]/).map((s) => s.trim()).filter(Boolean))]

export function daysUntil(dateStr) {
  const target = new Date(dateStr + 'T00:00:00')
  const today = new Date(); today.setHours(0, 0, 0, 0)
  return Math.round((target - today) / 86400000)
}

// Calendar reminder: all-day event with alerts 7 days and 1 day before.
export function downloadIcs(family, dateStr) {
  const d = dateStr.replaceAll('-', '')
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Family Secret Santa//EN',
    'BEGIN:VEVENT',
    `UID:santa-${d}-${Date.now()}@family-secret-santa`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
    `DTSTART;VALUE=DATE:${d}`,
    `SUMMARY:Secret Santa gift exchange - ${family}`,
    'DESCRIPTION:Time to hand over your Secret Santa gift!',
    'BEGIN:VALARM', 'TRIGGER:-P7D', 'ACTION:DISPLAY', 'DESCRIPTION:Buy your Secret Santa gift', 'END:VALARM',
    'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Secret Santa is tomorrow - gift wrapped?', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }))
  a.download = 'secret-santa.ics'
  a.click()
}