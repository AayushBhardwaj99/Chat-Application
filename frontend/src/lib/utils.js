const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

export function formatMessageTime(date) {
  const time = new Date(date);
  return Number.isNaN(time.getTime()) ? "Invalid Date" : clock.format(time);
}