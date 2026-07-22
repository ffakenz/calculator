export type Option<A> = { readonly some: true; readonly value: A } | { readonly some: false }

export const some = <A>(value: A): Option<A> => ({ some: true, value })

export const none: Option<never> = { some: false }
