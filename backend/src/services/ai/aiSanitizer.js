// Text hygiene for everything that ends up inside a model prompt.

// C0/C1 control chars (except \t \n), zero-width and bidi-override characters.
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// 8+ characters of digits with common separators: phone numbers, CNIC, card numbers.
const LONG_NUMBER = /\+?\d[\d\s\-().]{6,}\d/g;

// Removes invisible characters, angle brackets (so text can never forge the prompt's
// <tag> delimiters) and collapses whitespace.
const cleanText = (value, maxChars) => {
  let text = String(value === undefined || value === null ? '' : value)
    .normalize('NFC')
    .replace(INVISIBLE, ' ')
    .replace(/[<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (maxChars && text.length > maxChars) text = `${text.slice(0, maxChars - 1).trimEnd()}…`;
  return text;
};

// Data minimisation: e-mail addresses and long digit sequences are never sent to the provider.
const redactPersonalData = (text) =>
  String(text).replace(EMAIL, '[email removed]').replace(LONG_NUMBER, '[number removed]');

// Text that goes to the model from the customer.
const prepareUserText = (value, maxChars) => redactPersonalData(cleanText(value, maxChars));

// Text written by the model (or by providers inside service records) that goes back out.
const stripMarkup = (value) => cleanText(String(value).replace(/<[^>]*>/g, ' '));

module.exports = { cleanText, redactPersonalData, prepareUserText, stripMarkup };
