/** Normalizes a value into a stable dedupe key fragment. */
function normalize(value) {
  return (value || '').toString().trim().toLowerCase();
}

/** Email-first dedupe key; falls back to name+company when no email. */
function computeDedupeKey({ email, firstName, lastName, companyName }) {
  const normEmail = normalize(email);
  if (normEmail) return `email:${normEmail}`;
  const name = `${normalize(firstName)}_${normalize(lastName)}`;
  const company = normalize(companyName);
  if (name.trim('_') === '_') return null;
  return `name:${name}|company:${company}`;
}

function computeCompanyDedupeKey({ name, domain }) {
  const normDomain = normalize(domain);
  if (normDomain) return `domain:${normDomain}`;
  const normName = normalize(name);
  return normName ? `name:${normName}` : null;
}

module.exports = { computeDedupeKey, computeCompanyDedupeKey, normalize };
