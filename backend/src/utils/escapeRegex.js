// Escapes user input so it can be used safely inside a RegExp / $regex query.
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = escapeRegex;
