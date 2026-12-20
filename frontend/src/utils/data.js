export function asList(value, keys = []) {
  if (Array.isArray(value)) return value;
  for (const key of keys) {
    if (Array.isArray(value?.[key])) return value[key];
  }
  return [];
}

export function asRecord(value, keys = []) {
  if (!value || Array.isArray(value)) return {};
  for (const key of keys) {
    if (
      value?.[key] &&
      typeof value[key] === "object" &&
      !Array.isArray(value[key])
    )
      return value[key];
  }
  return value;
}

export function humanize(value) {
  return String(value ?? "")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function displayDate(value, options = { dateStyle: "medium" }) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat(undefined, options).format(date);
}

export function money(value, currency) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Price unavailable";
  const options = { maximumFractionDigits: 2 };
  if (typeof currency === "string" && /^[A-Z]{3}$/.test(currency)) {
    options.style = "currency";
    options.currency = currency;
  }
  return new Intl.NumberFormat(undefined, options).format(amount);
}

export function errorMessage(error) {
  return error?.message || "Something went wrong. Please try again.";
}

export function collectionData(result, keys) {
  return asList(result?.data, keys);
}

export function getId(record) {
  return (
    record?._id ?? record?.id ?? record?.serviceId ?? record?.bookingId ?? ""
  );
}
