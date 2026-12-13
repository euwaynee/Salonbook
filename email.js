// Exactly one plain address. Commas, angle brackets, quotes and the like could turn one field into
// several recipients when the mail is sent.
const PART = String.raw`[^\s@,;:<>()\[\]"\\]+`;
const ONE_ADDRESS = new RegExp(`^${PART}@${PART}\\.${PART}$`);
const validEmail = (s) => ONE_ADDRESS.test(String(s));
module.exports = { validEmail };
