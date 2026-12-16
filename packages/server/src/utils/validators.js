export function validateEmail(email) {
    if (typeof email !== 'string' || email.length > 254 || /\s/.test(email)) return false;
    const at = email.indexOf('@');
    if (at < 1 || at !== email.lastIndexOf('@')) return false;
    const domain = email.slice(at + 1);
    return domain.includes('.') && domain.split('.').every(label => label.length > 0);
}

export const validatePassword = (password) => typeof password === 'string' && password.length >= 6;

export default { validateEmail, validatePassword };
