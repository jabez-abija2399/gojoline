import { hashSecret, newSecret, SECRET_TOKEN, secretHashOf } from "@/lib/cloud/secret-token";

/**
 * The secret in an order's tracking link (lib/cloud/secret-token.ts): only its SHA-256 is stored,
 * labelled "gojo-order".
 */
export const TOKEN = SECRET_TOKEN;
const LABEL = "gojo-order";

export const newOrderToken = () => newSecret(LABEL);
export const hashOrderToken = (token: string) => hashSecret(LABEL, token);
export const tokenHashOf = (raw: unknown) => secretHashOf(LABEL, raw);
