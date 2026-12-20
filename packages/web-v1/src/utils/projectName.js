export function projectSlug(value) {
  const name = value.trim().replace(/ +/g, '-');
  return /^[a-zA-Z0-9_-]+$/.test(name) ? name : '';
}

export const nameHint = 'Use letters, numbers, hyphens or underscores. Spaces become hyphens.';

export function projectNameHint(value) {
  if (!value) return nameHint;
  const name = projectSlug(value);
  if (!name) return 'Invalid project name. ' + nameHint;
  return name === value ? nameHint : 'Will be saved as ' + name;
}
