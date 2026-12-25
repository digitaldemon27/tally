import Identity from '../schema/identitySchema.js';

// A read alone doesn't conflict with a simultaneous parent deletion. Write the
// version in the same transaction as the child so MongoDB serializes both.
export function withOwnedIdentity(identityId, userId, write) {
  return Identity.db.transaction(async session => {
    const parent = await Identity.updateOne(
      {_id: identityId, userId}, {$inc: {__v: 1}}, {session}
    );
    if (!parent.matchedCount) return null;
    return write(session);
  });
}
