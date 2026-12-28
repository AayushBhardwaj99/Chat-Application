export const normalizeCode = text => text.trim().replace(/[a-z]/g, letter => letter.toUpperCase());
export const validCode = code => /^VY(?:-[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{4}){3}$/.test(code);
