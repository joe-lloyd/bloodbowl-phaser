export const firebaseAuth: { listener: ((user: unknown) => void) | null } = {
  listener: null,
};

const unsubscribe = () => undefined;

function onAuthStateChanged(_auth: unknown, listener: (user: unknown) => void) {
  firebaseAuth.listener = listener;
  return unsubscribe;
}

export const firebaseAuthFake = { onAuthStateChanged };
