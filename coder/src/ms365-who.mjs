// WHOSE SIGN-IN THIS IS (2027-01-01): a private Microsoft account or a work or school one. Each connector asks with its own permissions only, so the one
// thing all of them may ask is who it is (User.Read).
/**
 * Whether it is a private account. Its id at Graph is then the up to 16 letters and digits of an old Microsoft account, or those with zeros before them
 * (00000000-0000-0000-…); a work account's is a long one with dashes. (Seen so everywhere, promised nowhere: anything else counts as a work account, and Microsoft then says itself what it doesn't have.)
 */
export async function isPersonal(g) { const me = await g.get("/me", { $select: "id" }); return /^(?:[0-9a-f]{12,16}|00000000-0000-0000-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(String((me && me.id) || "")); }
