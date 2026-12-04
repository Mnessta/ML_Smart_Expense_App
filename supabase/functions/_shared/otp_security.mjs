function constantTimeEqual(left, right) {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  const length = Math.max(leftBytes.length, rightBytes.length);
  let mismatch = leftBytes.length ^ rightBytes.length;

  for (let index = 0; index < length; index += 1) {
    mismatch |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }

  return mismatch === 0;
}

export function isAuthorizedInternalRequest(expectedSecret, incomingSecret) {
  return typeof expectedSecret === 'string' &&
    expectedSecret.length > 0 &&
    typeof incomingSecret === 'string' &&
    constantTimeEqual(expectedSecret, incomingSecret);
}
